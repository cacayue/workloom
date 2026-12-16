import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq, lte, max, sql } from "drizzle-orm";
import type { BoardBlock, BoardRead, BoardView, BoardWrite } from "@workloom/contracts";
import { BoardError, type WorkingBoardStore } from "../../shared/ports/working-board.ts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { authorizeBoard, boardScope, latestUserInput, locate, mayReadSource, visible, type BoardScope } from "./board-access.ts";
import { boardRevisions as ledger } from "./schema.ts";
import { boardCursor } from "./board-cursor.ts";
import { appendThreadEvent } from "./thread-events.ts";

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

function checkpoints(db: SqliteDb, scope: BoardScope) {
  const latest = new Map<string, BoardBlock["sources"][number]>();
  const entries = db.select({ positions: ledger.checkedThrough }).from(ledger)
    .where(and(eq(ledger.rootId, scope.rootId), eq(ledger.authorThreadId, scope.viewer))).all();
  for (const { positions } of entries) for (const source of positions) {
    if (mayReadSource(scope, source.threadId) && source.acceptedSeq > (latest.get(source.threadId)?.acceptedSeq ?? 0))
      latest.set(source.threadId, source);
  }
  return [...latest.values()];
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
  return { blocks, cursor, removedBlockIds, checkedThrough: checkpoints(db, scope) };
}

function requireBlock(scope: BoardScope, all: Heads, id: string) {
  const block = all.get(id)?.block;
  if (!block || !visible(scope, block)) throw new BoardError("not_found");
  return block;
}

function audience(scope: BoardScope, input: BoardWrite, previous?: BoardBlock) {
  const child = scope.viewer !== scope.rootId;
  if (child && (input.kind === "decision" || input.supersedes ||
    (previous && (previous.ownerThreadId !== scope.viewer || previous.kind === "decision" || previous.authorThreadId !== scope.viewer))))
    throw new BoardError("caller_not_authorized");
  const visibility = input.visibility ?? previous?.visibility ?? (child ? "members" : "parent");
  const members = input.memberThreadIds ?? previous?.memberThreadIds ?? (child ? [scope.viewer] : []);
  if (child && (visibility === "parent" || (previous && visibility !== previous.visibility) ||
    (visibility === "members" && members.some(id => id !== scope.viewer)))) throw new BoardError("caller_not_authorized");
  if (visibility !== "members") return { visibility };
  if (!members.length || members.some(id => !scope.members.has(id))) throw new BoardError("caller_not_authorized");
  return { visibility, memberThreadIds: members };
}

// Look through revisions too: an in-place correction no longer cites the displaced basis at its head.
function recordedDecision(db: SqliteDb, basis: BoardBlock["sources"][number]) {
  return db.select({ id: ledger.blockId }).from(ledger).where(and(
    eq(ledger.rootId, basis.threadId), sql`json_extract(${ledger.block}, '$.kind') = 'decision'`,
    sql`exists (select 1 from json_each(${ledger.block}, '$.sources') where json_extract(value, '$.inputId') = ${basis.inputId})`,
  )).limit(1).get();
}

function checkDecision(db: SqliteDb, block: BoardBlock, checked: BoardBlock["sources"],
  previous?: BoardBlock, target?: BoardBlock) {
  if (block.kind !== "decision") {
    if (previous?.kind === "decision" || target?.kind === "decision") throw new BoardError("stale_decision");
    return;
  }
  // A checkpoint attests review, not assent. Multiple sources cannot identify which one decided the issue.
  const [basis] = block.sources;
  if (!basis || block.sources.length !== 1) throw new BoardError("stale_decision");
  const latest = latestUserInput(db, basis.threadId);
  const review = checked.filter(source => source.threadId === basis.threadId);
  if (!latest || review.length > 1 || (review[0] && review[0].inputId !== latest.inputId))
    throw new BoardError("stale_decision");

  if (previous?.kind === "decision" && previous.sources.some(s => s.acceptedSeq > basis.acceptedSeq))
    throw new BoardError("stale_decision");
  if (target?.kind === "decision" && target.sources.some(s => s.acceptedSeq >= basis.acceptedSeq))
    throw new BoardError("stale_decision");
  if (basis.inputId === latest.inputId) return;

  // After another user input, review must be explicit on this request. An already recorded
  // basis belongs to its original block; a new key cannot fork or revive it.
  if (!review.length) throw new BoardError("stale_decision");
  if (previous?.kind === "decision" && previous.sources.some(s => s.inputId === basis.inputId)) return;
  if (recordedDecision(db, basis)) throw new BoardError("stale_decision");
}

export function createBoardStore(db: SqliteDb): WorkingBoardStore {
  return {
    view: threadId => withReadTx(db.$client, () => {
      const scope = boardScope(db, threadId);
      return scope && view(db, scope, {});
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
      const target = input.supersedes && requireBlock(scope, all, input.supersedes.blockId);
      if (target && (target.blockId === input.blockId || previous?.supersedes)) throw new BoardError("invalid_arguments");
      if (target && (target.revision !== input.supersedes?.revision || target.superseded))
        return { status: "conflict", current: project(scope, target, all) };
      const sources = previous && !input.sources
        ? previous.sources.filter(source => mayReadSource(scope, source.threadId))
        : locate(tx, scope, input.sources, input.kind === "decision");
      const checkedThrough = locate(tx, scope, input.checkedThrough);
      const supersedes = input.supersedes ?? previous?.supersedes;
      const block: BoardBlock = {
        blockId: input.blockId ?? randomUUID(), revision: (previous?.revision ?? 0) + 1,
        kind: input.kind, markdown: input.markdown, title: input.title, ...access,
        ownerThreadId: previous?.ownerThreadId ?? viewer, authorThreadId: viewer, authorRunId: runId,
        updatedAt: at, sources, superseded: false, ...(supersedes && { supersedes }),
      };
      // Revoking visibility must remain possible even after the decision was replaced.
      const accessOnly = previous && viewer === rootId && input.visibility && !target &&
        previous.kind === block.kind && previous.title === block.title && previous.markdown === block.markdown &&
        isDeepStrictEqual(previous.sources, sources);
      if (!accessOnly) {
        if (previous?.superseded) return { status: "conflict", current: project(scope, previous, all) };
        checkDecision(tx, block, checkedThrough, previous, target);
      }
      const cursor = boardCursor(tx, rootId).cursor + 1;
      const { blockId, revision } = block;
      tx.insert(ledger).values({ rootId, cursor, blockId, revision, authorThreadId: viewer,
        requestKey: input.requestKey, request: input, block, checkedThrough }).run();

      // Invalidation only: neither the durable event nor a replay contains Markdown or locators.
      appendThreadEvent(tx, rootId, { kind: "boardChanged" }, at);
      for (const member of scope.members) {
        const recipient = { ...scope, viewer: member };
        if ([block, previous, target].some(b => b && visible(recipient, b)))
          appendThreadEvent(tx, member, { kind: "boardChanged" }, at);
      }
      return { status: "written", blockId, revision, cursor };
    }),
  };
}
