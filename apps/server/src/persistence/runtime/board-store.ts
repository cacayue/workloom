import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq, lte, max } from "drizzle-orm";
import type { BoardBlock, BoardRead, BoardView, BoardWrite } from "@workloom/contracts";
import { BoardError, type WorkingBoardStore } from "../../shared/ports/working-board.ts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { authorizeBoard, boardScope, locate, mayReadSource, visible, type BoardScope } from "./board-access.ts";
import { boardRevisions as ledger } from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";

// Read only the latest body of each block, including for the caller's previous cursor.
function heads(db: SqliteDb, rootId: string, through?: number) {
  const latest = db.select({ cursor: max(ledger.cursor).as("latest_cursor") }).from(ledger)
    .where(and(eq(ledger.rootId, rootId), through === undefined ? undefined : lte(ledger.cursor, through)))
    .groupBy(ledger.blockId).as("latest");
  const rows = db.select({ cursor: ledger.cursor, block: ledger.block }).from(ledger)
    .innerJoin(latest, eq(latest.cursor, ledger.cursor)).where(eq(ledger.rootId, rootId)).orderBy(ledger.cursor).all();
  const map = new Map(rows.map(row => [row.block.blockId, row]));
  for (const { block, cursor } of rows) {
    const older = block.supersedes && map.get(block.supersedes.blockId);
    if (older) {
      older.block = { ...older.block, superseded: true };
      older.cursor = Math.max(older.cursor, cursor);
    }
  }
  return map;
}
type Heads = ReturnType<typeof heads>;

function project(scope: BoardScope, block: BoardBlock, all: Heads): BoardBlock {
  const { sources, memberThreadIds, supersedes, ...rest } = block;
  const target = supersedes && all.get(supersedes.blockId);
  return {
    ...rest,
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
  const all = heads(db, scope.rootId);
  const blocks: BoardBlock[] = [];
  const removedBlockIds: string[] = [];
  let cursor = 0;
  for (const row of all.values()) {
    cursor = Math.max(row.cursor, cursor);
    if (!visible(scope, row.block) || row.cursor <= (query.after ?? 0)) continue;
    if (!query.blockId || query.blockId === row.block.blockId) blocks.push(project(scope, row.block, all));
  }
  if (query.blockId && !blocks.length) throw new BoardError("not_found");
  if (query.after) {
    if (query.after > cursor) throw new BoardError("invalid_arguments");
    for (const [id, old] of heads(db, scope.rootId, query.after)) {
      if (visible(scope, old.block) && !visible(scope, all.get(id)!.block)) removedBlockIds.push(id);
    }
  }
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

function decisionSeq(block: Pick<BoardBlock, "kind" | "sources">) {
  return block.kind === "decision" ? Math.max(...block.sources.map(s => s.acceptedSeq)) : 0;
}

function checkDecision(all: Heads, block: BoardBlock, previous?: BoardBlock, target?: BoardBlock) {
  if ((previous?.kind === "decision" || target?.kind === "decision") && block.kind !== "decision")
    throw new BoardError("stale_decision");
  if (block.kind !== "decision") return;
  const seq = decisionSeq(block);
  // Receipt order is not decision order. A late finding can still be recorded as a counterexample.
  for (const row of all.values()) if (decisionSeq(row.block) > seq) throw new BoardError("stale_decision");
  if (target?.kind === "decision" && decisionSeq(target) >= seq) throw new BoardError("stale_decision");
}

export function createBoardStore(db: SqliteDb): WorkingBoardStore {
  return {
    view: threadId => withReadTx(db.$client, () => {
      const scope = boardScope(db, threadId);
      return scope && view(db, scope, {});
    }),
    read: (caller, query) => withReadTx(db.$client, () => {
      const scope = authorizeBoard(db, caller);
      const result = { ...view(db, scope, query), currentInput: { threadId: scope.viewer, inputId: scope.inputId } };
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
        checkDecision(all, block, previous, target);
      }
      const cursor = (tx.select({ cursor: max(ledger.cursor) }).from(ledger).where(eq(ledger.rootId, rootId)).get()?.cursor ?? 0) + 1;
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
