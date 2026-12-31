import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, lte, max } from "drizzle-orm";
import type { BoardBlock, BoardRead, BoardView, BoardWrite, ProposalResponseBody, ProposalResponseRecord, ProposalRevisionDelivery } from "@workloom/contracts";
import { BoardError, type ProposalTargetCheck, type WorkingBoardStore } from "../../shared/ports/working-board.ts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { authorizeBoard, boardScope, latestUserInput, locate, mayReadSource, visible, type BoardScope } from "./board-access.ts";
import { boardRevisions as ledger } from "./schema.ts";
import { boardCursor } from "./board-cursor.ts";
import { appendThreadEvent, proposalResponseProjection } from "./thread-events.ts";

// Read only the latest body of each block, including for the caller's previous cursor.
function heads(db: SqliteDb, rootId: string, through?: number) {
  const latest = db.select({ cursor: max(ledger.cursor).as("latest_cursor") }).from(ledger)
    .where(and(eq(ledger.rootId, rootId), through === undefined ? undefined : lte(ledger.cursor, through)))
    .groupBy(ledger.blockId).as("latest");
  const rows = db.select({ block: ledger.block }).from(ledger)
    .innerJoin(latest, eq(latest.cursor, ledger.cursor)).where(eq(ledger.rootId, rootId)).orderBy(ledger.cursor).all();
  const map = new Map(rows.map(row => [row.block.blockId, row]));
  for (const { block } of rows) {
    const older = block.supersedes && map.get(block.supersedes.blockId);
    if (older) older.block = { ...older.block, superseded: true };
  }
  return map;
}
type Heads = ReturnType<typeof heads>;

function project(scope: BoardScope, block: BoardBlock, all: Heads): BoardBlock {
  const { sources, memberThreadIds, supersedes, ...rest } = block;
  const target = supersedes && all.get(supersedes.blockId);
  return {
    ...rest,
    ...(scope.viewer === scope.rootId && !mayReadSource(scope, block.authorThreadId) && { authorHidden: true as const }),
    ...(memberThreadIds && scope.rootId === scope.viewer && { memberThreadIds: memberThreadIds.filter(id => scope.members.has(id)) }),
    ...(target && visible(scope, target.block) && { supersedes }),
    sources: sources.filter(s => mayReadSource(scope, s.threadId)),
  };
}


function view(db: SqliteDb, scope: BoardScope, query: BoardRead): BoardView {
  const { cursor, access } = boardCursor(db, scope.rootId);
  if (query.after !== undefined && query.after > cursor) throw new BoardError("invalid_arguments");
  const refreshMembers = scope.viewer === scope.rootId && query.after !== undefined && query.after < access;
  const all = heads(db, scope.rootId);
  const before = query.after ? heads(db, scope.rootId, query.after) : undefined;
  const blocks: BoardBlock[] = [];
  const removedBlockIds: string[] = [];
  for (const { block } of all.values()) {
    if (query.blockId && query.blockId !== block.blockId) continue;
    const old = before?.get(block.blockId)?.block;
    const wasVisible = old && visible(scope, old);
    if (!visible(scope, block)) {
      if (wasVisible) removedBlockIds.push(block.blockId);
      continue;
    }
    // Either end of a supersession can change the other end's projection without a new revision.
    const projected = project(scope, block, all);
    // Today's scope cannot reconstruct the parent's cached attribution, audience or citations.
    const refresh = refreshMembers && (block.authorThreadId !== scope.rootId || block.memberThreadIds !== undefined ||
      block.sources.some(source => source.threadId !== scope.rootId));
    if (!refresh && before && wasVisible && isDeepStrictEqual(projected, project(scope, old, before))) continue;
    blocks.push(projected);
  }
  if (query.blockId && !blocks.length) throw new BoardError("not_found");
  return { blocks, cursor, removedBlockIds };
}

function requireBlock(scope: BoardScope, all: Heads, id: string) {
  const block = all.get(id)?.block;
  if (!block || !visible(scope, block)) throw new BoardError("not_found");
  return block;
}

function audience(scope: BoardScope, input: BoardWrite, previous?: BoardBlock) {
  const child = scope.viewer !== scope.rootId;
  if (previous && (previous.kind === "decision" || previous.superseded || previous.supersedes ||
    (child && (previous.ownerThreadId !== scope.viewer || previous.authorThreadId !== scope.viewer))))
    throw new BoardError("caller_not_authorized");
  const visibility = input.visibility ?? previous?.visibility ?? (child ? "members" : "parent");
  const members = input.memberThreadIds ?? previous?.memberThreadIds ?? (child ? [scope.viewer] : []);
  if (child && (visibility === "parent" || (previous && visibility !== previous.visibility) ||
    (visibility === "members" && members.some(id => id !== scope.viewer)))) throw new BoardError("caller_not_authorized");
  if (visibility !== "members") return { visibility };
  if (!members.length || members.some(id => !scope.members.has(id))) throw new BoardError("caller_not_authorized");
  return { visibility, memberThreadIds: members };
}

function buildProposalHistory(db: SqliteDb, scope: BoardScope, all: Heads): Record<string, BoardBlock[]> {
  const history: Record<string, BoardBlock[]> = {};
  const proposalHeads = [...all.values()].filter(({ block }) => block.kind === "proposal" && visible(scope, block));
  if (!proposalHeads.length) return history;
  for (const { block: head } of proposalHeads) {
    const rows = db.select({ block: ledger.block }).from(ledger)
      .where(and(eq(ledger.rootId, scope.rootId), eq(ledger.blockId, head.blockId)))
      .orderBy(asc(ledger.revision)).all();
    const revisions: BoardBlock[] = [];
    for (const row of rows) {
      if (row.block.kind !== "proposal" || !visible(scope, row.block)) continue;
      const isHead = row.block.revision === head.revision;
      const projected = project(scope, { ...row.block, superseded: isHead ? head.superseded : true }, all);
      revisions.push(projected);
    }
    if (revisions.length > 0) history[head.blockId] = revisions;
  }
  return history;
}

function checkProposalTarget(
  db: SqliteDb,
  threadId: string,
  blockId: string,
  input: ProposalResponseBody,
): (ProposalTargetCheck & { scope: BoardScope }) {
  const scope = boardScope(db, threadId);
  if (!scope || scope.viewer !== scope.rootId) throw new BoardError("caller_not_authorized");
  const existing = proposalResponseProjection(db, scope.rootId);
  const replay = existing.find(item => item.blockId === blockId && item.requestKey === input.requestKey);
  if (replay) {
    if (replay.revision !== input.revision || replay.action !== input.action || replay.note !== input.note ||
        !isDeepStrictEqual(replay.nextAction, input.nextAction)) {
      throw new BoardError("request_key_conflict");
    }
    return { kind: "replay", record: replay, scope };
  }
  const all = heads(db, scope.rootId);
  const current = requireBlock(scope, all, blockId);
  if (current.kind !== "proposal") throw new BoardError("invalid_arguments");
  if (current.superseded || current.revision !== input.revision) throw new BoardError("revision_conflict");
  const decisions = existing.filter(item => item.blockId === blockId && item.revision === input.revision);
  const execution = decisions.find(item => item.action === "execution_requested");
  if (decisions.some(item => item.action === "revision_requested" && item.delivery)) {
    throw new BoardError("revision_conflict");
  }
  if (input.action === "execution_requested" &&
      (!current.nextAction || !isDeepStrictEqual(current.nextAction, input.nextAction))) {
    throw new BoardError("invalid_arguments");
  }
  if (execution && input.action === "execution_requested") return { kind: "replay", record: execution, scope };
  if (execution || (input.action !== "execution_requested" && decisions.some(item => item.action === "confirmed"))) {
    throw new BoardError("already_confirmed");
  }
  return { kind: "ready", block: current, scope };
}

export function createBoardStore(db: SqliteDb): WorkingBoardStore {
  return {
    view: threadId => withReadTx(db.$client, () => {
      const scope = boardScope(db, threadId);
      if (!scope) return null;
      const base = view(db, scope, {});
      const all = heads(db, scope.rootId);
      const proposalHistory = buildProposalHistory(db, scope, all);
      const hasHistory = Object.keys(proposalHistory).length > 0;
      const visibleProposals = new Set(Object.keys(proposalHistory));
      const proposalResponses = scope.viewer === scope.rootId
        ? proposalResponseProjection(db, scope.rootId).filter(item => visibleProposals.has(item.blockId))
        : [];
      return {
        ...base,
        ...(hasHistory && { proposalHistory }),
        ...(proposalResponses.length > 0 && { proposalResponses }),
      };
    }),
    read: (caller, query) => withReadTx(db.$client, () => {
      const scope = authorizeBoard(db, caller);
      const latest = scope.viewer === scope.rootId && latestUserInput(db, scope.rootId);
      const result = { ...view(db, scope, query), currentInput: { threadId: scope.viewer, inputId: scope.inputId },
        ...(latest && { latestUserInput: latest }) };
      if (query.blockId || query.after !== undefined) return result;
      return { ...result, blocks: result.blocks.map(({ markdown: _body, ...entry }) => entry) };
    }),
    write: (caller, input, at) => withWriteTx(db, tx => {
      const scope = authorizeBoard(tx, caller);
      const { viewer, rootId, runId } = scope;
      const all = heads(tx, rootId);
      const replay = tx.select().from(ledger).where(and(eq(ledger.rootId, rootId),
        eq(ledger.authorThreadId, viewer), eq(ledger.requestKey, input.requestKey))).get();
      if (replay) {
        requireBlock(scope, all, replay.blockId);
        if (!isDeepStrictEqual(replay.request, input)) throw new BoardError("request_key_conflict");
        return { status: "written", blockId: replay.blockId, revision: replay.revision, cursor: replay.cursor };
      }

      const previous = input.blockId ? requireBlock(scope, all, input.blockId) : undefined;
      const access = audience(scope, input, previous);
      if (previous && previous.revision !== input.baseRevision)
        return { status: "conflict", current: project(scope, previous, all) };
      const sources = previous && !input.sources
        ? previous.sources.filter(source => mayReadSource(scope, source.threadId))
        : locate(tx, scope, input.sources);
      if (input.nextAction) {
        const latest = latestUserInput(tx, rootId);
        if (viewer !== rootId || !latest || !input.sources?.some(source =>
          source.threadId === rootId && source.inputId === latest.inputId)) {
          throw new BoardError("invalid_arguments");
        }
      }
      const block: BoardBlock = {
        ...(input.nextAction && { nextAction: input.nextAction }),
        blockId: input.blockId ?? randomUUID(), revision: (previous?.revision ?? 0) + 1,
        kind: input.kind, markdown: input.markdown, title: input.title, ...access,
        ownerThreadId: previous?.ownerThreadId ?? viewer, authorThreadId: viewer, authorRunId: runId,
        updatedAt: at, sources, superseded: false
      };
      const cursor = boardCursor(tx, rootId).cursor + 1;
      const { blockId, revision } = block;
      tx.insert(ledger).values({ rootId, cursor, blockId, revision, authorThreadId: viewer,
        requestKey: input.requestKey, request: input, block }).run();

      // Invalidation only: neither the durable event nor a replay contains Markdown or locators.
      appendThreadEvent(tx, rootId, { kind: "boardChanged" }, at);
      for (const member of scope.members) {
        const recipient = { ...scope, viewer: member };
        if ([block, previous].some(b => b && visible(recipient, b)))
          appendThreadEvent(tx, member, { kind: "boardChanged" }, at);
      }
      return { status: "written", blockId, revision, cursor };
    }),
    proposalTarget: (threadId, blockId, input) => withReadTx(db.$client, () => {
      const checked = checkProposalTarget(db, threadId, blockId, input);
      return checked.kind === "replay"
        ? { kind: "replay", record: checked.record }
        : { kind: "ready", block: checked.block };
    }),
    respondProposal: (threadId, blockId, input, at, delivery?: ProposalRevisionDelivery) => withWriteTx(db, tx => {
      const checked = checkProposalTarget(tx, threadId, blockId, input);
      if (checked.kind === "replay") return checked.record;
      const record: ProposalResponseRecord = {
        blockId,
        revision: input.revision,
        action: input.action,
        ...(input.nextAction && { nextAction: input.nextAction }),
        requestKey: input.requestKey,
        ...(input.note !== undefined ? { note: input.note } : {}),
        decidedAt: at,
        ...(input.action !== "confirmed" && delivery ? { delivery } : {}),
      };
      appendThreadEvent(tx, checked.scope.rootId, { kind: "proposalResponded", response: record }, at);
      appendThreadEvent(tx, checked.scope.rootId, { kind: "boardChanged" }, at);
      return record;
    }),
  };
}
