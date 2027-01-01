import { createGitRefVerificationStore } from "./git-ref-verification-store.ts";
import { executionCursor, readExecutionOutcomes } from "./execution-outcome-store.ts";
import { usageReport } from "./usage-report.ts";
import { attemptTrace } from "./attempt-trace.ts";
import { createHistoryImports } from "./import-store.ts";
import { createConversationStore } from "./conversation-store.ts";
import { createThreadHistory } from "./thread-history.ts";
import { visibleInput } from "./visible-input.ts";
import { referenceSource, hasReference, authorizedReferenceCutoff } from "./thread-reference.ts";
import { toThreadInput } from "./input-row.ts";
import { appendThreadEvent, planProjection, requestDecisionProjection, timelineProjection } from "./thread-events.ts";
import { requestReviewProjection } from "./request-answer-store.ts";
import { projectDelegations } from "../../shared/delegation-projection.ts";
import { enrichDelegationRecords } from "./delegation-store.ts";
import {
  type ACTIVE_RUN_STATUSES,
  type FirstExecutionContext,
  delegationPermissions,
  formatPromptFragmentsText,
  serializePromptFragments,
  threadChangeSchema,
  type Run,
  type ThreadChange,
  type ThreadSummary,
} from "@workloom/contracts";
import type { DatabaseSync, StatementSync } from "node:sqlite";
import { and, or, desc, eq, getColumns, gt, inArray, isNull, max, min, sql } from "drizzle-orm";
import type { ThreadReadStore } from "../../shared/ports/runtime-stores.ts";
import { type WriteTxDb, type SqliteDb, withReadTx } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { forkIntents, conversationMessages, conversationTools, conversationDeletions, attempts, delegations, delegationHistory, runs, threadClocks, continuityFacts, threadInputs, threadEvents, threadProviderBindings as bindings, threads } from "./schema.ts";

function requireRunField(value: string | null, runId: string, status: Run["status"], field: string): string {
  if (value === null) throw new Error(`Corrupt run row ${runId} (${status}): missing ${field}`);
  return value;
}

function decodeChange(payload: string): ThreadChange {
  const change = threadChangeSchema.parse(JSON.parse(payload));
  if (change.kind === "delegationUpdated")
    return { ...change, delegation: { ...change.delegation, ...delegationPermissions(change.delegation) } };
  if (change.kind === "threadUpdated" && change.thread.readOnly)
    return { ...change, thread: { ...change.thread, ...delegationPermissions(change.thread) } };
  return change;
}

export function projectRunContext(context: FirstExecutionContext): FirstExecutionContext {
  const { cwd, runtimeMode, interactionMode, maxRuntimeMode } = context.policy;
  return { ...context, policy: { cwd, runtimeMode, interactionMode, ...(maxRuntimeMode !== undefined && { maxRuntimeMode }) } };
}

export function toRun(row: typeof runs.$inferSelect): Run {
  const { id, threadId, createdAt, status, startedAt, finishedAt } = row;
  const base = { inputId: row.inputId, id, threadId, createdAt, firstContext: projectRunContext(row.firstContextJson),
    ...(row.continuationRuntimeMode === "approval-required" && { continuationRuntimeMode: row.continuationRuntimeMode }),
    ...(row.continuationRuntimeMode === "blocked" && { continuationBlocked: true as const }) };
  const start = startedAt === null ? {} : { startedAt };
  switch (status) {
    case "queued": return { ...base, status };
    case "running": return { ...base, status, startedAt: requireRunField(startedAt, id, status, "started_at") };
    case "succeeded": return {
      ...base, status,
      startedAt: requireRunField(startedAt, id, status, "started_at"),
      finishedAt: requireRunField(finishedAt, id, status, "finished_at"),
      result: row.resultJson === null ? null : JSON.parse(row.resultJson),
    };
    case "cancelled": return { ...base, status, ...start, finishedAt: requireRunField(finishedAt, id, status, "finished_at") };
    case "failed": return {
      ...base, status, ...start,
      finishedAt: requireRunField(finishedAt, id, status, "finished_at"),
      error: {
        message: requireRunField(row.errorMessage, id, status, "error_message"),
        ...(row.errorCode === null ? {} : { code: row.errorCode }),
        ...(row.errorParamsJson !== null && { params: row.errorParamsJson }),
      },
    };
  }
}

function readAttempts(db: SqliteDb, threadId: string, ids?: string[]) {
  return db.select({ attempt: attempts }).from(runs).innerJoin(attempts, eq(attempts.runId, runs.id))
    .where(and(eq(runs.threadId, threadId), isNull(runs.rewoundAt), ids && inArray(runs.id, ids)))
    .orderBy(sql`${attempts}.rowid`).all().map(({ attempt }) => rowToAttempt(attempt));
}

export function readActiveRun(db: SqliteDb, threadId: string): ThreadSummary["activeRun"] {
  const hit = getReadStoreStmts(db.$client).activeRunByThread.get(threadId) as RawActiveRunRow | undefined;
  return hit ? { runId: hit.id, status: hit.status as typeof ACTIVE_RUN_STATUSES[number],
    ...(hit.original_resume === 1 && { originalResume: true }) } : null;
}

type ThreadRow = typeof threads.$inferSelect;
type RawThreadRow = {
  id: string;
  project_id: string | null;
  worktree_id: string | null;
  parent_thread_id: string | null;
  collaboration_enabled: number;
  read_only: number;
  title: string;
  queue_state: ThreadRow["queueState"];
  queue_pause_reason: ThreadRow["queuePauseReason"];
  archived_at: string | null;
  settled_at: string | null;
  created_at: string;
  updated_at: string;
};
type RawActiveRunRow = { id: string; status: string; original_resume: number | null };
type RawRunSummaryRow = {
  id: string;
  status: Run["status"];
  finished_at: string | null;
  error_code: string | null;
  error_message: string | null;
  first_context_json: string | null;
};
type RawBindingRow = { instance_id: string };
type RawDelegationModeRow = { runtimeMode: ThreadSummary["runtimeMode"] };

const THREAD_COLUMNS =
  "id, project_id, worktree_id, parent_thread_id, collaboration_enabled, read_only, title, queue_state, queue_pause_reason, archived_at, settled_at, created_at, updated_at";

const readStoreStmts = new WeakMap<DatabaseSync, {
  activeRunByThread: StatementSync;
  runsDescByThread: StatementSync;
  latestBindingByThread: StatementSync;
  childDelegationMode: StatementSync;
  listQueries: Map<string, StatementSync>;
}>();

function getReadStoreStmts(client: DatabaseSync) {
  let cached = readStoreStmts.get(client);
  if (cached) return cached;
  cached = {
    activeRunByThread: client.prepare(
      `SELECT r.id, r.status, json_extract(i.continuation_json, '$.originalResume') AS original_resume
       FROM runs r JOIN thread_inputs i ON i.id = r.input_id WHERE r.thread_id = ? AND r.status IN ('queued', 'running')`,
    ),
    runsDescByThread: client.prepare(
      `SELECT id, status, finished_at, error_code, error_message, first_context_json FROM runs WHERE thread_id = ? AND rewound_at IS NULL ORDER BY created_at DESC, id DESC`,
    ),
    latestBindingByThread: client.prepare(
      `SELECT instance_id FROM thread_provider_bindings WHERE thread_id = ? ORDER BY updated_at DESC, instance_id DESC LIMIT 1`,
    ),
    childDelegationMode: client.prepare(
      `SELECT runtime_mode AS runtimeMode FROM delegations WHERE child_thread_id = ? AND parent_thread_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`,
    ),
    listQueries: new Map(),
  };
  readStoreStmts.set(client, cached);
  return cached;
}

function getListStmt(client: DatabaseSync, includeArchived: boolean, settled: boolean | undefined, hasAfter: boolean) {
  const stmts = getReadStoreStmts(client);
  const key = `${includeArchived ? 1 : 0}:${settled === undefined ? "a" : settled ? 1 : 0}:${hasAfter ? 1 : 0}`;
  let stmt = stmts.listQueries.get(key);
  if (stmt) return stmt;
  const clauses = [
    "NOT EXISTS (SELECT 1 FROM conversation_deletions WHERE thread_id = threads.id)",
    "parent_thread_id IS NULL",
    "read_only = 0",
  ];
  if (!includeArchived) clauses.push("archived_at IS NULL");
  if (settled === true) clauses.push("settled_at IS NOT NULL");
  else if (settled === false) clauses.push("settled_at IS NULL");
  if (hasAfter) clauses.push("(updated_at, id) < (?, ?)");
  stmt = client.prepare(
    `SELECT ${THREAD_COLUMNS} FROM threads WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC, id DESC LIMIT ?`,
  );
  stmts.listQueries.set(key, stmt);
  return stmt;
}

function mapThreadRow(raw: RawThreadRow): ThreadRow {
  return {
    id: raw.id,
    projectId: raw.project_id,
    worktreeId: raw.worktree_id,
    parentThreadId: raw.parent_thread_id,
    collaborationEnabled: raw.collaboration_enabled === 1,
    readOnly: raw.read_only === 1,
    title: raw.title,
    queueState: raw.queue_state,
    queuePauseReason: raw.queue_pause_reason,
    archivedAt: raw.archived_at,
    settledAt: raw.settled_at,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

function extractContextAndLocation(
  rawCtx: string | null,
  projectId: string | null,
  worktreeId: string | null,
  currentCtx: { instanceId: string; model: string | null } | undefined,
  currentLoc: { branch: string | null; path: string | null } | undefined,
) {
  let latestCtx = currentCtx;
  let matchedLocation = currentLoc;
  if (rawCtx !== null && (!latestCtx || !matchedLocation)) {
    const parsed: unknown = JSON.parse(rawCtx);
    if (isJsonRecord(parsed)) {
      if (!latestCtx) {
        const selection = parsed.selection;
        if (isJsonRecord(selection) && selection.instanceId != null) {
          latestCtx = {
            instanceId: selection.instanceId as string,
            model: selection.model == null ? null : (selection.model as string),
          };
        }
      }
      if (!matchedLocation) {
        const ctxProjectId = parsed.projectId ?? null;
        const ctxWorktreeId = parsed.worktreeId ?? null;
        if (ctxProjectId === projectId && ctxWorktreeId === worktreeId) {
          const checkout = isJsonRecord(parsed.checkout) ? parsed.checkout : undefined;
          const policy = isJsonRecord(parsed.policy) ? parsed.policy : undefined;
          matchedLocation = {
            branch: checkout?.branch == null ? null : (checkout.branch as string),
            path: (checkout?.root ?? policy?.cwd ?? null) as string | null,
          };
        }
      }
    }
  }
  return { latestCtx, matchedLocation };
}

function buildSummary(
  row: ThreadRow,
  activeRun: ThreadSummary["activeRun"],
  latestRun: RawRunSummaryRow | undefined,
  latestCtx: { instanceId: string; model: string | null } | undefined,
  matchedLocation: { branch: string | null; path: string | null } | undefined,
  stmts: ReturnType<typeof getReadStoreStmts>,
): ThreadSummary {
  const latestProvider = latestCtx?.instanceId
    ?? (stmts.latestBindingByThread.get(row.id) as RawBindingRow | undefined)?.instance_id
    ?? null;
  return {
    ...summary(row, latestProvider, activeRun),
    sidebarMeta: {
      completedAt: latestRun && (latestRun.status === "failed" || latestRun.status === "succeeded") ? latestRun.finished_at : null,
      failure: latestRun?.status === "failed"
        ? {
            message: requireRunField(latestRun.error_message, latestRun.id, latestRun.status, "error_message"),
            ...(latestRun.error_code === null ? {} : { code: latestRun.error_code }),
          }
        : null,
      model: latestCtx?.model ?? null,
      branch: matchedLocation?.branch ?? null,
      path: matchedLocation?.path ?? null,
    },
  };
}

export function threadSummary(db: SqliteDb, row: ThreadRow): ThreadSummary {
  const stmts = getReadStoreStmts(db.$client);
  const thread = projectOneSummary(stmts, row, readActiveRun(db, row.id));
  if (!row.readOnly || !row.parentThreadId) return thread;
  const child = stmts.childDelegationMode.get(row.id, row.parentThreadId) as RawDelegationModeRow | undefined;
  return { ...thread, canFollowUp: !!child, runtimeMode: child?.runtimeMode ?? "read-only" };
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function projectOneSummary(stmts: ReturnType<typeof getReadStoreStmts>, row: ThreadRow, activeRun: ThreadSummary["activeRun"]) {
  let latestRun: RawRunSummaryRow | undefined;
  let latestCtx: { instanceId: string; model: string | null } | undefined;
  let matchedLocation: { branch: string | null; path: string | null } | undefined;

  for (const run of stmts.runsDescByThread.iterate(row.id) as unknown as Iterable<RawRunSummaryRow>) {
    if (!latestRun) latestRun = run;
    ({ latestCtx, matchedLocation } = extractContextAndLocation(
      run.first_context_json,
      row.projectId,
      row.worktreeId,
      latestCtx,
      matchedLocation,
    ));
    if (latestCtx && matchedLocation) break;
  }

  return buildSummary(row, activeRun, latestRun, latestCtx, matchedLocation, stmts);
}

function projectSummaries(db: SqliteDb, page: ThreadRow[]) {
  const stmts = getReadStoreStmts(db.$client);
  return page.map(row => projectOneSummary(stmts, row, readActiveRun(db, row.id)));
}

function summary(row: typeof threads.$inferSelect, latestProvider: string | null, activeRun: ThreadSummary["activeRun"]): ThreadSummary {
  return {
    ...row,
    readOnly: row.readOnly,
    parentThreadId: row.parentThreadId,
    ...(row.projectId === null ? { projectId: null, worktreeId: null } : { projectId: row.projectId }),
    latestProvider,
    activeRun,
  };
}

const RETIRED_MARKER_KINDS = new Set([
  "execution_mentions_attached",
  "prompt_fragments_recorded",
  "main_preset_applied",
  "delegation_adoption",
  "delegation_adoption_settled",
]);

export function publishThreadState(db: WriteTxDb, threadId: string, at: string) {
  const row = db.select().from(threads).where(eq(threads.id, threadId)).get()!;
  appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, row) }, at);
}

export function createThreadReadStore(db: SqliteDb): ThreadReadStore {
  const records = createConversationStore(db);
  const read = <T>(fn: () => T & (T extends PromiseLike<unknown> ? never : unknown)) =>
    db.$client.isTransaction ? fn() : withReadTx(db.$client, fn);
  const visible = sql`NOT EXISTS (SELECT 1 FROM ${conversationDeletions} WHERE ${conversationDeletions.threadId} = ${threads.id})`;
  return {
    records,
    withSnapshotRead: read,
    gitRefVerification: createGitRefVerificationStore(db),
    imports: createHistoryImports(db),
    executionOutcomes: (threadId, runId) => withReadTx(db.$client, () => {
      if (records.blocked(threadId) || !db.select({ id: runs.id }).from(runs)
        .where(and(eq(runs.threadId, threadId), eq(runs.id, runId), isNull(runs.rewoundAt))).get()) return null;
      return readExecutionOutcomes(db, threadId, executionCursor(db, threadId), runId);
    }),
    history: createThreadHistory(db),
    trace: query => withReadTx(db.$client, () => attemptTrace(db, records, query)),
    activeRun: threadId => withReadTx(db.$client, () =>
      db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()
        ? readActiveRun(db, threadId) : undefined),
    runCheckout: (threadId, runId) => db.select({ context: runs.firstContextJson }).from(runs)
      .where(and(eq(runs.threadId, threadId), eq(runs.id, runId))).get()?.context.checkout,
    // Assistant timeline entries contain IDs only; never open native sessions for a preview.
    referencePreview: id => records.blocked(id) ? null : db.select({ text: sql<string>`substr(${threadInputs.prompt}, 1, 160)` })
      .from(threadInputs).where(and(eq(threadInputs.threadId, id), visibleInput, eq(threadInputs.sourceKind, "user"),
        eq(threadInputs.status, "dispatched"), isNull(threadInputs.delegationId)))
      .orderBy(desc(sql`rowid`)).limit(1).get()?.text ?? null,
    referenceSource: id => records.blocked(id) ? null : referenceSource(db, id),
    hasReference: (...args) => !records.blocked(args[2]) && hasReference(db, ...args),
    authorizedReferenceCutoff: (...args) => {
      if (records.blocked(args[1])) return null;
      const cut = authorizedReferenceCutoff(db, ...args);
      if (!cut) return null;
      const event = db.select({ grantedAt: threadEvents.createdAt }).from(threadEvents)
        .where(eq(sql`${threadEvents}.rowid`, cut.maxEventRowId)).get();
      return event ? { maxEventRowId: cut.maxEventRowId, grantedAt: event.grantedAt } : null;
    },
    threadIds: () => db.select({ id: threads.id }).from(threads).where(visible).all().map(row => row.id),
    list: ({ settled, includeArchived, limit, after }) => limit <= 0 ? [] : withReadTx(db.$client, () => {
      const stmt = getListStmt(db.$client, Boolean(includeArchived), settled, after !== undefined);
      const rawRows = (after
        ? stmt.all(after.updatedAt, after.threadId, limit)
        : stmt.all(limit)) as unknown as RawThreadRow[];
      if (!rawRows.length) return [];
      return projectSummaries(db, rawRows.map(mapThreadRow));
    }),
    snapshot: (threadId, window) => read(() => {
      if (records.blocked(threadId)) return null;
      const row = db.select().from(threads).where(eq(threads.id, threadId)).get();
      if (!row) return null;
      const outline = window && db.select({
        runId: runs.id, createdAt: runs.createdAt,
        status: sql<"running" | "completed">`case when ${runs.finishedAt} is null then 'running' else 'completed' end`,
        prompt: threadInputs.prompt,
        sourceKind: threadInputs.sourceKind,
        promptFragmentsJson: threadInputs.promptFragmentsJson,
        answerSnippet: sql<string>`coalesce((select substr(ltrim(m.body), 1, 90) from ${conversationMessages} m
          join ${attempts} a on a.id = m.attempt_id where a.run_id = ${runs.id} and m.kind = 'answer'
          and m.integrity = 'confirmed' order by m.order_seq desc limit 1), '')`,
        steps: sql<number>`(select count(*) from ${conversationTools} t join ${attempts} a on a.id = t.attempt_id
          where a.run_id = ${runs.id})`.mapWith(Number),
      }).from(runs).leftJoin(threadInputs, eq(threadInputs.id, runs.inputId))
        .where(and(eq(runs.threadId, threadId), isNull(runs.rewoundAt))).orderBy(runs.createdAt, sql`${runs}.rowid`).all()
        .map(({ prompt, sourceKind, promptFragmentsJson, ...item }) => {
          const raw = prompt ?? "";
          const exact = sourceKind === "user" && promptFragmentsJson?.length && serializePromptFragments(promptFragmentsJson) === raw
            ? formatPromptFragmentsText(promptFragmentsJson)
            : raw;
          return { ...item, promptSummary: [...exact.trimStart()].slice(0, 50).join("") };
        });
      const limit = Math.min(window?.limit ?? 100, 100);
      const offset = outline ? Math.min(outline.length, window?.offset ?? Math.max(0, outline.length - limit)) : 0;
      const ids = outline?.slice(offset, offset + limit).map(item => item.runId);
      const threadRuns = db.select().from(runs).where(and(eq(runs.threadId, threadId), isNull(runs.rewoundAt), ids && inArray(runs.id, ids)))
        .orderBy(runs.createdAt, sql`${runs}.rowid`).all().map(toRun);
      const visibleIds = ids ?? threadRuns.map(run => run.id);
      const evidence = readAttempts(db, threadId, visibleIds);
      const timelineByRun = Object.fromEntries(Object.entries(timelineProjection(db, threadId, visibleIds)).map(([id, items]) => [id, [...items.values()]]));
      const plansByAttempt = planProjection(db, threadId, visibleIds);
      const pendingForks = db.select({ runId: forkIntents.runId, targetId: forkIntents.targetId,
        failed: sql<boolean>`${forkIntents.failure} is not null`.mapWith(Boolean) })
        // Keep every unresolved target, but only offer retry for the latest rejection of a run.
        .from(forkIntents).where(and(eq(forkIntents.sourceId, threadId), isNull(forkIntents.recordedAt),
          sql`(${forkIntents.failure} is null or not exists (
            select 1 from ${forkIntents} newer
            where newer.source_id = ${forkIntents}.source_id and newer.run_id = ${forkIntents}.run_id
              and newer.rowid > ${forkIntents}.rowid
          ))`))
        .orderBy(sql`rowid`).all();
      const requestDecisions = requestDecisionProjection(db, threadId, visibleIds);
      const requestReviews = requestReviewProjection(db, threadId, visibleIds);
      const systemMarkers = db.select().from(threadEvents).where(and(eq(threadEvents.threadId, threadId), eq(threadEvents.eventType, "systemMarkerRecorded")))
        .orderBy(threadEvents.seq).all()
        .map(row => ({ seq: row.seq, marker: (JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "systemMarkerRecorded" }>).marker }))
        .filter(({ marker }) => !RETIRED_MARKER_KINDS.has(marker.markerKind));
      const visible = new Set(systemMarkers.map(entry => entry.seq));
      for (const fact of db.select().from(continuityFacts).where(and(
        eq(continuityFacts.threadId, threadId), inArray(continuityFacts.version, [0, 1]),
      )).all()) {
        if (visible.has(fact.seq)) continue;
        const { marker } = JSON.parse(fact.basisJson);
        systemMarkers.push({ seq: fact.seq, marker });
      }
      const rewound = new Set(db.select({ id: runs.id }).from(runs)
        .where(and(eq(runs.threadId, threadId), sql`${runs.rewoundAt} is not null`)).all().map(run => run.id));
      for (let i = systemMarkers.length - 1; i >= 0; i--) {
        const marker = systemMarkers[i]!.marker;
        if ("runId" in marker && marker.runId && rewound.has(marker.runId)) systemMarkers.splice(i, 1);
      }
      systemMarkers.sort((a, b) => a.seq - b.seq);
      const inputs = db.select().from(threadInputs).where(and(eq(threadInputs.threadId, threadId), visibleInput,
        ids && or(eq(threadInputs.status, "queued"), inArray(threadInputs.id, threadRuns.map(run => run.inputId)),
          inArray(threadInputs.targetRunId, ids),
          // Cancelled notices never acquire a target run. A batch can belong to several parent turns.
          and(eq(threadInputs.sourceKind, "delegation_result"), eq(threadInputs.status, "cancelled"),
            inArray(threadInputs.id, db.select({ id: delegationHistory.inputId }).from(delegationHistory)
              .innerJoin(delegations, eq(delegations.id, delegationHistory.delegationId))
              .where(and(eq(delegations.parentThreadId, threadId), inArray(delegations.parentRunId, ids),
                eq(delegationHistory.reason, "cancelled"))))))))
        .orderBy(threadInputs.position, threadInputs.createdAt, threadInputs.id).all().map(toThreadInput);
      const rawDelegationSummary = !row.readOnly && row.parentThreadId === null
        ? projectDelegations(
          enrichDelegationRecords(
            db,
            db.select({ ...getColumns(delegations), resultBody: sql<null>`NULL` }).from(delegations)
              .where(eq(delegations.parentThreadId, threadId)).orderBy(desc(delegations.createdAt), desc(delegations.id))
              .all(),
          ),
          { runs: threadRuns, inputs, systemMarkers },
          new Date().toISOString(),
          true,
        )
        : undefined;
      const childReceipts = new Map<string, {
        decisions: ReturnType<typeof requestDecisionProjection>;
        reviews: ReturnType<typeof requestReviewProjection>;
      }>();
      if (rawDelegationSummary) {
        for (const childId of new Set(rawDelegationSummary.items.map(item => item.childThreadId))) {
          if (!records.blocked(childId)) childReceipts.set(childId, {
            decisions: requestDecisionProjection(db, childId), reviews: requestReviewProjection(db, childId),
          });
        }
      }
      const delegationSummary = rawDelegationSummary
        ? {
          ...rawDelegationSummary,
          items: rawDelegationSummary.items.map(item => {
            const receipts = childReceipts.get(item.childThreadId);
            if (!receipts) return item;
            const matches = (record: { runId: string; attemptId: string }) => item.boundAttemptId
              ? record.attemptId === item.boundAttemptId
              : record.runId === item.boundRunId;
            const decisions = receipts.decisions.filter(matches);
            const reviews = receipts.reviews.filter(matches);
            return { ...item, ...(decisions.length && { requestDecisions: decisions }), ...(reviews.length && { requestReviews: reviews }) };
          }),
        }
        : undefined;
      const throughSeq = executionCursor(db, threadId);
      return {
        inputs,
        systemMarkers,
        executionOutcomes: readExecutionOutcomes(db, threadId, throughSeq),
        ...(Object.keys(timelineByRun).length && { timelineByRun }),
        ...(Object.keys(plansByAttempt).length && { plansByAttempt }),
        ...(pendingForks.length && { pendingForks }),
        ...(requestDecisions.length && { requestDecisions }),
        ...(requestReviews.length && { requestReviews }),
        thread: threadSummary(db, row), attempts: evidence,
        bindings: db.select({ instanceId: bindings.instanceId, providerThreadId: bindings.providerThreadId })
          .from(bindings).where(eq(bindings.threadId, threadId)).orderBy(bindings.instanceId).all(),
        runs: threadRuns,
        ...(outline && { outline, totalRuns: outline.length, runsOffset: offset, deferredProcess: [] }),
        ...(delegationSummary && { delegations: delegationSummary }),
        throughSeq,
      };
    }),
    changes: ({ threadId, afterSeq, limit }) => withReadTx(db.$client, () => {
      if (records.blocked(threadId)) return { resyncRequired: true };
      const scope = eq(threadEvents.threadId, threadId);
      const { lo, hi } = db.select({ lo: min(threadEvents.seq), hi: max(threadEvents.seq) }).from(threadEvents).where(scope).get() ?? { lo: null, hi: null };
      if (hi === null) {
        const clock = db.select({ seq: threadClocks.highWater }).from(threadClocks).where(eq(threadClocks.threadId, threadId)).get();
        if (afterSeq !== (clock?.seq ?? 0)) return { resyncRequired: true };
        return { resyncRequired: false, events: [], nextAfterSeq: afterSeq };
      }
      if (afterSeq < (lo === null ? 0 : lo - 1) || afterSeq > (hi ?? 0)) return { resyncRequired: true };
      const events = db.select().from(threadEvents).where(and(scope, gt(threadEvents.seq, afterSeq)))
        .orderBy(threadEvents.seq).limit(Math.max(0, limit)).all().map(row => ({
          threadId, seq: row.seq, at: row.createdAt, change: decodeChange(row.payloadJson),
        }));
      return { resyncRequired: false, events, nextAfterSeq: events.at(-1)?.seq ?? afterSeq };
    }),
    usageSummary: input => withReadTx(db.$client, () => usageReport(db, input)),
  };
}
