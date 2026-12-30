import { ReadOutcomes } from "../../shared/read-outcomes.ts";
import { orderedImportTools } from "../../shared/ordered-import-tools.ts";
import { executionWrite, journalTool } from "./execution-outcome-store.ts";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { HistoryImportCommand, ThreadHistoryEntry, ThreadProviderBinding } from "@workloom/contracts";
import type { ProviderThreadSnapshot } from "@workloom/provider-core";
import { stripHostContextBlocks } from "../../shared/host-context-blocks.ts";
import type { HistoryImports, ImportJob } from "../../shared/ports/history-import.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { withReadTx, withWriteTx, type SqliteDb, type WriteTxDb } from "../sqlite.ts";
import { publishThreadState, threadSummary } from "./thread-read-store.ts";
import { projects, attempts, conversationDeletions, conversationImportBlocks as blocks, conversationImports as jobs,
  conversationMessages as messages, conversationTools as tools, externalMessages, runs, threadEvents, threads, threadProviderBindings as bindings } from "./schema.ts";
import { recordReadOutcome, writeMessage, writeTool } from "./conversation-store.ts";
import { appendThreadEvent } from "./thread-events.ts";

function key({ instanceId, providerThreadId }: ThreadProviderBinding) {
  return createHash("sha256").update(JSON.stringify([instanceId, providerThreadId])).digest("hex");
}

// Keep only the minimum permanent refusal keys after the source bindings themselves are erased.
export function blockDeletedImports(tx: WriteTxDb, threadId: string): string[] {
  const ids = new Set([
    ...tx.select({ instanceId: bindings.instanceId, providerThreadId: bindings.providerThreadId })
      .from(bindings).where(eq(bindings.threadId, threadId)).all(),
    ...tx.select({ instanceId: attempts.instanceId, providerThreadId: attempts.providerThreadId })
      .from(attempts).innerJoin(runs, eq(runs.id, attempts.runId)).where(eq(runs.threadId, threadId)).all(),
    ...tx.select().from(jobs).where(eq(jobs.threadId, threadId)).all(),
  ].map(key));
  for (const id of ids) tx.insert(blocks).values({ key: id }).onConflictDoNothing().run();
  return [...ids];
}

function requireThread(db: SqliteDb, threadId: string, binding: ThreadProviderBinding) {
  const thread = db.select({ projectId: threads.projectId }).from(threads).where(eq(threads.id, threadId)).get();
  if (!thread || db.select().from(conversationDeletions).where(eq(conversationDeletions.threadId, threadId)).get() ||
      db.select().from(blocks).where(eq(blocks.key, key(binding))).get()) throw new RuntimeError("Thread:NotFound");
  return thread;
}

function owners(db: SqliteDb, job: ImportJob) {
  const { instanceId, providerThreadId, threadId, projectId } = job;
  const binding = db.select().from(bindings).where(and(eq(bindings.instanceId, instanceId),
    eq(bindings.providerThreadId, providerThreadId))).all();
  const rows = db.select({ attemptId: attempts.id, threadId: runs.threadId, turn: attempts.providerTurnId,
    context: runs.firstContextJson, startedAt: attempts.dispatchedAt, finishedAt: attempts.nativeTerminalObservedAt,
    outcome: attempts.nativeOutcome }).from(attempts).innerJoin(runs, eq(runs.id, attempts.runId))
    .where(and(eq(attempts.instanceId, instanceId), eq(attempts.providerThreadId, providerThreadId)))
    .orderBy(attempts.dispatchedAt, attempts.id).all();
  if (job.external) {
    if (rows.length || binding.length || db.select().from(jobs).where(and(eq(jobs.instanceId, instanceId),
      eq(jobs.providerThreadId, providerThreadId), ne(jobs.threadId, threadId), ne(jobs.state, "rolled_back"))).get())
      throw new RuntimeError("Thread:NotFound");
    return [];
  }
  if (!binding.length || binding.some(b => b.threadId !== threadId) || !rows.length ||
      rows.some(r => r.threadId !== threadId || r.context.projectId !== projectId || !r.outcome || !r.turn) ||
      new Set(rows.map(r => r.context.policy.cwd)).size !== 1 || new Set(rows.map(r => r.turn)).size !== rows.length)
    throw new RuntimeError("Thread:NotFound");
  return rows;
}

function importManaged(tx: WriteTxDb, job: ImportJob, snapshot: ProviderThreadSnapshot) {
  const attempts = owners(tx, job);
  let imported = 0, conflicts = 0;
  let issue: string | null = null;
  for (const row of attempts) {
    const { turn, attemptId, startedAt } = row;
    if (!turn) continue;
    const items = snapshot.messages.filter(m => m.providerTurnId === turn && m.role === "assistant" && m.text);
    if (!items.length) issue = "missing_turn";
    const prior = tx.select().from(messages).where(eq(messages.attemptId, attemptId)).all();
    for (const item of items) {
      const id = JSON.stringify([attemptId, turn, item.messageId]);
      const old = prior.find(m => m.id === id);
      const weak = item.weakId === true;
      const complete = item.complete === true;
      if (!complete) issue = "partial_history";
      // Positional IDs are not stable across an interleaved tool, edit or supplement.
      const ambiguous = weak && !old && prior.some(m => m.integrity !== "conflict");
      const result = writeMessage(tx, {
        id, threadId: job.threadId, attemptId, turn, nativeId: item.messageId,
        integrity: ambiguous ? "conflict" : complete ? "confirmed" : "partial",
        version: item.revision ?? old?.version ?? 1, kind: item.stage ?? "unknown",
        source: weak ? "weak-import" : "import", body: item.text,
        startedAt, updatedAt: row.finishedAt ?? snapshot.capturedAt,
      }, undefined, job.id);
      if (result === "conflict" || ambiguous) conflicts++;
      else if (result === "accepted") imported++;
    }
  }
  const knownOrder = orderedImportTools.get(snapshot);
  const byTurn = new Map(attempts.map(row => [row.turn, row.attemptId]));
  const seq = appendThreadEvent(tx, job.threadId, { kind: "historyChanged" }, snapshot.capturedAt);
  executionWrite(tx, () => {
    const accepted = snapshot.toolCalls.flatMap(call => {
      const attemptId = byTurn.get(call.providerTurnId);
      if (!attemptId) return [];
      const owner = writeTool(tx, job.threadId, attemptId, call, job.id);
      if (!owner) return [];
      const order = knownOrder?.get(call);
      journalTool(tx, attemptId, call.toolCallId, seq, order === undefined ? 1 : 2);
      return order === undefined ? [] : [{ call, attemptId, runId: owner.runId, order }];
    });
    const trackers = new Map<string, ReadOutcomes>();
    for (const { call, attemptId, runId, order } of accepted.sort((a,b) => a.order - b.order)) {
      let reads = trackers.get(attemptId);
      if (!reads) trackers.set(attemptId, reads = new ReadOutcomes());
      recordReadOutcome(tx, reads, { threadId: job.threadId, runId, attemptId,
        providerTurnId: call.providerTurnId, importBatch: job.id }, call, snapshot.capturedAt, seq, order)?.();
    }
  });
  return { imported, conflicts, issue: conflicts ? "identity_conflict" : issue };
}

function importExternal(tx: WriteTxDb, job: ImportJob, snapshot: ProviderThreadSnapshot) {
  owners(tx, job);
  let imported = 0, conflicts = 0, partial = false;
  for (const item of snapshot.messages) {
    const body = item.role === "user" ? stripHostContextBlocks(item.text) : item.text;
    if (!body) continue;
    if (item.role === "assistant" && !item.complete) partial = true;
    const id = JSON.stringify([job.instanceId, job.providerThreadId, item.providerTurnId, item.messageId]);
    const old = tx.select({ body: externalMessages.body }).from(externalMessages)
      .innerJoin(jobs, eq(jobs.id, externalMessages.batch)).where(and(eq(jobs.threadId, job.threadId), eq(externalMessages.id, id))).get();
    if (old) {
      if (old.body !== body) conflicts++;
      continue;
    }
    tx.insert(externalMessages).values({ id, batch: job.id, turn: item.providerTurnId, body, role: item.role,
      stage: item.stage ?? "unknown", complete: item.role === "user" || item.complete === true, capturedAt: snapshot.capturedAt }).run();
    imported++;
  }
  return { imported, conflicts, issue: conflicts ? "identity_conflict" : !snapshot.messages.length ? "missing_turn" : partial ? "partial_history" : null };
}

function readImports(db: SqliteDb, threadId: string, includeExternal: boolean) {
  const result: ThreadHistoryEntry[] = [];
  const batches = [];
  const rows = db.select().from(jobs).where(eq(jobs.threadId, threadId)).orderBy(sql`rowid`).all();
  for (const job of rows) {
    if (requireThread(db, threadId, job).projectId !== job.projectId) continue;
    const { threadId: _thread, projectId: _project, ...batch } = job;
    batches.push(batch);
    if (!includeExternal || !job.external || job.state !== "completed") continue;
    const values = db.select().from(externalMessages).where(eq(externalMessages.batch, job.id)).orderBy(sql`rowid`).all();
    if (!values.length) continue;
    const { instanceId, providerThreadId } = job;
    result.push({ binding: { instanceId, providerThreadId }, status: "available", value: {
      threadId, providerThreadId, capturedAt: values[0]!.capturedAt, title: null, latestTurn: null, toolCalls: [], pendingRequests: [],
      messages: values.map(({ turn, id, role, stage, complete, body }) => ({
        source: "external", importBatch: job.id, providerTurnId: turn, messageId: id, role, stage, complete, text: body, revision: 1,
      })),
    } });
  }
  return { entries: result, batches };
}

function rollback(tx: WriteTxDb, job: ImportJob) {
  const removed = tx.delete(messages).where(and(eq(messages.importBatch, job.id), eq(messages.version, messages.importedVersion),
    inArray(messages.source, ["import", "weak-import"]))).returning({ id: messages.id, integrity: messages.integrity }).all();
  // Each confirmed insertion appended one anchor. Preserve any earlier anchor and the SSE sequence.
  const ids = removed.filter(row => row.integrity === "confirmed").map(row => row.id);
  if (ids.length) {
    const ref = sql<string>`json_extract(${threadEvents.payloadJson}, '$.item.refId')`;
    const anchors = tx.select({ seq: sql<number>`max(${threadEvents.seq})` }).from(threadEvents)
      .where(and(eq(threadEvents.threadId, job.threadId), eq(threadEvents.eventType, "timelineItemRecorded"),
        eq(sql`json_extract(${threadEvents.payloadJson}, '$.item.kind')`, "assistant_message"),
        sql`${ref} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`)).groupBy(ref).all();
    tx.update(threadEvents).set({ eventType: "historyChanged", payloadJson: JSON.stringify({ kind: "historyChanged" }) })
      .where(and(eq(threadEvents.threadId, job.threadId), inArray(threadEvents.seq, anchors.map(row => row.seq)))).run();
  }
  tx.delete(tools).where(eq(tools.importBatch, job.id)).run();
  tx.delete(externalMessages).where(eq(externalMessages.batch, job.id)).run();
  const at = new Date().toISOString();
  appendThreadEvent(tx, job.threadId, { kind: "historyChanged" }, at);
  // Only an untouched standalone import belongs to this rollback. Never archive a legacy target.
  if (job.external && job.threadId.startsWith("import-") &&
      !tx.select({ id: runs.id }).from(runs).where(eq(runs.threadId, job.threadId)).get() &&
      !tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.threadId, job.threadId), ne(jobs.id, job.id))).get()) {
    const archived = tx.update(threads).set({ archivedAt: at, updatedAt: at })
      .where(and(eq(threads.id, job.threadId), eq(threads.createdAt, threads.updatedAt), sql`${threads.archivedAt} IS NULL`))
      .returning({ id: threads.id }).get();
    if (archived) publishThreadState(tx, archived.id, at);
  }
}

function lookupBatch(db: SqliteDb, threadId: string, command: HistoryImportCommand) {
  const { instanceId, providerThreadId, batchId } = command;
  const { projectId } = requireThread(db, threadId, command);
  const current = db.select().from(jobs).where(and(eq(jobs.threadId, threadId), eq(jobs.instanceId, instanceId),
    eq(jobs.providerThreadId, providerThreadId), batchId ? eq(jobs.id, batchId) : undefined)).orderBy(desc(sql`rowid`)).get();
  if (batchId && !current || current && current.projectId !== projectId) throw new RuntimeError("Thread:NotFound");
  return { projectId, current };
}

export function createHistoryImports(db: SqliteDb): HistoryImports {
  return {
    projectBatches: projectId => db.select({ job: jobs, title: threads.title }).from(jobs)
      .innerJoin(threads, eq(threads.id, jobs.threadId))
      .where(and(eq(jobs.projectId, projectId), eq(threads.projectId, projectId), ne(jobs.state, "rolled_back")))
      .orderBy(desc(sql`${jobs}.rowid`)).all().map(({ job, title }) => ({ ...job, title })),
    disposition: binding => {
      if (db.select().from(blocks).where(eq(blocks.key, key(binding))).get()) return "hidden";
      for (const table of [bindings, attempts, jobs]) {
        if (db.select({ id: table.instanceId }).from(table).where(and(eq(table.instanceId, binding.instanceId),
          eq(table.providerThreadId, binding.providerThreadId), table === jobs ? ne(jobs.state, "rolled_back") : undefined)).get())
          return "imported";
      }
      return "available";
    },
    saveExternal: (projectId, cwd, binding, title, snapshot) => withWriteTx(db, tx => {
      const project = tx.select().from(projects).where(eq(projects.id, projectId)).get();
      if (project?.workspaceRoot !== cwd || project.status !== "active" || snapshot.providerThreadId !== binding.providerThreadId)
        throw new RuntimeError("Thread:NotFound");
      const at = new Date().toISOString();
      const row = tx.insert(threads).values({ id: snapshot.threadId, title, projectId, createdAt: at, updatedAt: at }).returning().get();
      requireThread(tx, row.id, binding);
      const job = tx.insert(jobs).values({ id: randomUUID(), threadId: row.id, projectId, instanceId: binding.instanceId,
        providerThreadId: binding.providerThreadId, external: true, state: "completed" }).returning().get();
      const counts = importExternal(tx, job, snapshot);
      if (!counts.imported) throw new RuntimeError("Thread:NotFound");
      tx.update(jobs).set(counts).where(eq(jobs.id, job.id)).run();
      const thread = threadSummary(tx, row);
      appendThreadEvent(tx, row.id, { kind: "threadUpdated", thread }, at);
      return thread;
    }),
    history: (threadId, includeExternal) => db.$client.isTransaction ? readImports(db, threadId, includeExternal)
      : withReadTx(db.$client, () => readImports(db, threadId, includeExternal)),
    pending: () => db.select().from(jobs).where(inArray(jobs.state, ["pending", "reading"])).orderBy(sql`rowid`).all(),
    command: (threadId, command) => command.action === "status" ? withReadTx(db.$client, () => {
      const { current } = lookupBatch(db, threadId, command);
      if (!current) throw new RuntimeError("Thread:NotFound");
      return current;
    }) : withWriteTx(db, tx => {
      const { action, instanceId, providerThreadId, batchId } = command;
      const { projectId, current } = lookupBatch(tx, threadId, command);
      if (action === "start" || action === "external") {
        if (current && (batchId || ["reading", "pending", "paused"].includes(current.state))) return current;
        const job = tx.insert(jobs).values({ id: randomUUID(), threadId, instanceId, providerThreadId, projectId,
          external: action === "external", state: "pending" }).returning().get();
        owners(tx, job);
        return job;
      }
      if (!current) throw new RuntimeError("Thread:NotFound");
      if (current.state === "rolled_back") return current;
      if (action === "rollback") rollback(tx, current);
      if (action === "pause" && !["pending", "reading"].includes(current.state)) return current;
      if (action === "resume" && !["failed", "paused"].includes(current.state)) return current;
      return tx.update(jobs).set({ state: action === "rollback" ? "rolled_back" : action === "pause" ? "paused" : "pending",
        issue: null }).where(eq(jobs.id, current.id)).returning().get()!;
    }),
    claim: job => withWriteTx(db, tx => {
      if (requireThread(tx, job.threadId, job).projectId !== job.projectId) throw new RuntimeError("Thread:NotFound");
      const entry = tx.update(jobs).set({ state: "reading" }).where(and(eq(jobs.id, job.id),
        inArray(jobs.state, ["pending", "reading"]))).returning().get();
      if (!entry) return null;
      const cwd = owners(tx, entry)[0]?.context.policy.cwd;
      return cwd ? { cwd } : {};
    }),
    fail: (job, issue) => withWriteTx(db, tx => {
      tx.update(jobs).set({ state: "failed", issue }).where(and(eq(jobs.id, job.id), inArray(jobs.state, ["pending", "reading"]))).run();
    }),
    commit: (job, snapshot) => withWriteTx(db, tx => {
      if (requireThread(tx, job.threadId, job).projectId !== job.projectId ||
          snapshot.threadId !== job.threadId || snapshot.providerThreadId !== job.providerThreadId)
        throw new RuntimeError("Thread:NotFound");
      if (!tx.select().from(jobs).where(and(eq(jobs.id, job.id), eq(jobs.state, "reading"))).get()) return;
      const counts = job.external ? importExternal(tx, job, snapshot) : importManaged(tx, job, snapshot);
      tx.update(jobs).set({ state: "completed", ...counts }).where(eq(jobs.id, job.id)).run();
      if (job.external) appendThreadEvent(tx, job.threadId, { kind: "historyChanged" }, snapshot.capturedAt);
    }),
  };
}
