import { usageReport } from "./usage-report.ts";
import { attemptTrace } from "./attempt-trace.ts";
import { createHistoryImports } from "./import-store.ts";
import { createConversationStore } from "./conversation-store.ts";
import { createThreadHistory } from "./thread-history.ts";
import { referenceSource, hasReference, authorizedReferenceCutoff } from "./thread-reference.ts";
import { toThreadInput } from "./input-row.ts";
import { appendThreadEvent, planProjection, requestDecisionProjection, timelineProjection } from "./thread-events.ts";
import { requestReviewProjection } from "./request-answer-store.ts";
import { projectDelegations } from "../../shared/delegation-projection.ts";
import { enrichDelegationRecords } from "./delegation-store.ts";
import {
  ACTIVE_RUN_STATUSES,
  delegationPermissions, threadChangeSchema,
  type Run,
  type ThreadChange,
  type ThreadSummary,
} from "@workloom/contracts";
import { and, or, desc, eq, getColumns, gt, inArray, isNotNull, isNull, max, min, sql } from "drizzle-orm";
import type { ThreadReadStore } from "../../shared/ports/runtime-stores.ts";
import { type WriteTxDb, type SqliteDb, withReadTx } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { forkIntents, conversationMessages, conversationTools, conversationDeletions, attempts, delegations, runs, threadClocks, continuityFacts, threadInputs, threadEvents, threadProviderBindings as bindings, threads } from "./schema.ts";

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

export function toRun(row: typeof runs.$inferSelect): Run {
  const { id, threadId, createdAt, status, startedAt, finishedAt } = row;
  const base = { inputId: row.inputId, id, threadId, createdAt, firstContext: row.firstContextJson };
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
      },
    };
  }
}

function readAttempts(db: SqliteDb, threadId: string, ids?: string[]) {
  return db.select({ attempt: attempts }).from(runs).innerJoin(attempts, eq(attempts.runId, runs.id))
    .where(and(eq(runs.threadId, threadId), ids && inArray(runs.id, ids)))
    .orderBy(sql`${attempts}.rowid`).all().map(({ attempt }) => rowToAttempt(attempt));
}

export function readActiveRun(db: SqliteDb, threadId: string): ThreadSummary["activeRun"] {
  const active = db.select({ id: runs.id, status: runs.status }).from(runs)
    .where(and(eq(runs.threadId, threadId), inArray(runs.status, [...ACTIVE_RUN_STATUSES]))).get();
  return active ? { runId: active.id, status: active.status as typeof ACTIVE_RUN_STATUSES[number] } : null;
}

export function threadSummary(db: SqliteDb, row: typeof threads.$inferSelect): ThreadSummary {
  const thread = projectSummaries(db, [row])[0]!;
  if (!row.readOnly || !row.parentThreadId) return thread;
  const child = db.select({ runtimeMode: delegations.runtimeMode }).from(delegations)
    .where(and(eq(delegations.childThreadId, row.id), eq(delegations.parentThreadId, row.parentThreadId)))
    .orderBy(desc(delegations.createdAt), desc(delegations.id)).get();
  return { ...thread, canFollowUp: !!child, runtimeMode: child?.runtimeMode ?? "read-only" };
}

function projectSummaries(db: SqliteDb, page: (typeof threads.$inferSelect)[]) {
  const ids = page.map(row => row.id);
  const pageIds = sql`(select value from json_each(${JSON.stringify(ids)}))`;
  const active = new Map(db.select({ threadId: runs.threadId, runId: runs.id, status: runs.status }).from(runs)
    .where(and(inArray(runs.threadId, pageIds), inArray(runs.status, [...ACTIVE_RUN_STATUSES]))).all()
    .map(row => [row.threadId, { runId: row.runId, status: row.status as typeof ACTIVE_RUN_STATUSES[number] }]));
  const rank = sql<number>`row_number() over (partition by ${runs.threadId} order by ${runs.createdAt} desc, ${runs.id} desc)`.as("rank");
  const latest = db.select({ threadId: runs.threadId, instanceId: sql<string>`json_extract(${runs.firstContextJson}, '$.selection.instanceId')`.as("instance_id"),
    model: sql<string>`json_extract(${runs.firstContextJson}, '$.selection.model')`.as("model"), rank })
    .from(runs).where(and(inArray(runs.threadId, pageIds), sql`json_extract(${runs.firstContextJson}, '$.selection.instanceId') is not null`)).as("latest");
  const contexts = new Map(db.select().from(latest)
    .where(eq(latest.rank, 1)).all().map(row => [row.threadId, row]));
  const providers = new Map([...contexts].map(([id, ctx]) => [id, ctx.instanceId]));
  const missing = ids.filter(id => !providers.has(id));
  if (missing.length) for (const row of db.select().from(bindings).where(inArray(bindings.threadId, sql`(select value from json_each(${JSON.stringify(missing)}))`))
    .orderBy(desc(bindings.updatedAt), desc(bindings.instanceId)).all()) {
    if (!providers.has(row.threadId)) providers.set(row.threadId, row.instanceId);
  }
  const last = db.select({ threadId: runs.threadId, status: runs.status, id: runs.id, finishedAt: runs.finishedAt,
    errorCode: runs.errorCode, errorMessage: runs.errorMessage, rank }).from(runs).where(inArray(runs.threadId, pageIds)).as("last");
  const latestRuns = new Map(db.select().from(last).where(eq(last.rank, 1)).all().map(run => [run.threadId, run]));
  const ctx = runs.firstContextJson;
  const matched = db.select({ threadId: runs.threadId, rank,
    branch: sql<string | null>`json_extract(${ctx}, '$.checkout.branch')`.as("branch"),
    path: sql<string | null>`coalesce(json_extract(${ctx}, '$.checkout.root'), json_extract(${ctx}, '$.policy.cwd'))`.as("path"),
  }).from(runs).innerJoin(threads, eq(threads.id, runs.threadId)).where(and(inArray(runs.threadId, pageIds), isNotNull(ctx),
    sql`json_extract(${ctx}, '$.projectId') IS ${threads.projectId} AND json_extract(${ctx}, '$.worktreeId') IS ${threads.worktreeId}`)).as("matched");
  const locations = new Map(db.select().from(matched).where(eq(matched.rank, 1)).all().map(row => [row.threadId, row]));
  return page.map(row => {
    const run = latestRuns.get(row.id), location = locations.get(row.id);
    return { ...summary(row, providers.get(row.id) ?? null, active.get(row.id) ?? null), sidebarMeta: {
      completedAt: run?.status === "failed" || run?.status === "succeeded" ? run.finishedAt : null,
      failure: run?.status === "failed" ? { message: requireRunField(run.errorMessage, run.id, run.status, "error_message"),
        ...(run.errorCode === null ? {} : { code: run.errorCode }) } : null,
      model: contexts.get(row.id)?.model ?? null, branch: location?.branch ?? null, path: location?.path ?? null,
    } };
  });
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
  const visible = sql`NOT EXISTS (SELECT 1 FROM ${conversationDeletions} WHERE ${conversationDeletions.threadId} = ${threads.id})`;
  return {
    records,
    imports: createHistoryImports(db),
    history: createThreadHistory(db),
    trace: query => withReadTx(db.$client, () => attemptTrace(db, records, query)),
    activeRun: threadId => withReadTx(db.$client, () =>
      db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()
        ? readActiveRun(db, threadId) : undefined),
    activeDelegationWriterRoots: parentThreadId => db.selectDistinct({
      root: sql<string | null>`coalesce(json_extract(${runs.firstContextJson}, '$.checkout.root'),
        json_extract(${delegations.adoptionSettledJson}, '$.cwd'),
        json_extract(${delegations.adoptionSnapshotJson}, '$.cwd'))`,
    }).from(delegations).innerJoin(runs, eq(runs.id, delegations.boundRunId))
      .where(and(eq(delegations.parentThreadId, parentThreadId),
        inArray(delegations.status, ["starting", "running", "blocked"]),
        sql`json_extract(${runs.firstContextJson}, '$.policy.runtimeMode') <> 'read-only'`))
      .all().map(row => row.root).filter(root => root !== null),
    runCheckout: (threadId, runId) => db.select({ context: runs.firstContextJson }).from(runs)
      .where(and(eq(runs.threadId, threadId), eq(runs.id, runId))).get()?.context.checkout,
    // Assistant timeline entries contain IDs only; never open native sessions for a preview.
    referencePreview: id => records.blocked(id) ? null : db.select({ text: sql<string>`substr(${threadInputs.prompt}, 1, 160)` })
      .from(threadInputs).where(and(eq(threadInputs.threadId, id), eq(threadInputs.sourceKind, "user"),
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
      const page = db.select().from(threads)
        .where(and(
          visible,
          includeArchived ? undefined : isNull(threads.archivedAt),
          isNull(threads.parentThreadId),
          eq(threads.readOnly, false),
          settled === undefined ? undefined : settled ? isNotNull(threads.settledAt) : isNull(threads.settledAt),
          after && sql`(${threads.updatedAt}, ${threads.id}) < (${after.updatedAt}, ${after.threadId})`,
        ))
        .orderBy(desc(threads.updatedAt), desc(threads.id)).limit(limit).all();
      if (!page.length) return [];
      return projectSummaries(db, page);
    }),
    snapshot: (threadId, window) => withReadTx(db.$client, () => {
      if (records.blocked(threadId)) return null;
      const row = db.select().from(threads).where(eq(threads.id, threadId)).get();
      if (!row) return null;
      const outline = window && db.select({
        runId: runs.id, createdAt: runs.createdAt,
        status: sql<"running" | "completed">`case when ${runs.finishedAt} is null then 'running' else 'completed' end`,
        promptSummary: sql<string>`coalesce(substr(ltrim(${threadInputs.prompt}), 1, 50), '')`,
        answerSnippet: sql<string>`coalesce((select substr(ltrim(m.body), 1, 90) from ${conversationMessages} m
          join ${attempts} a on a.id = m.attempt_id where a.run_id = ${runs.id} and m.kind = 'answer'
          and m.integrity = 'confirmed' order by m.order_seq desc limit 1), '')`,
        steps: sql<number>`(select count(*) from ${conversationTools} t join ${attempts} a on a.id = t.attempt_id
          where a.run_id = ${runs.id})`.mapWith(Number),
      }).from(runs).leftJoin(threadInputs, eq(threadInputs.id, runs.inputId))
        .where(eq(runs.threadId, threadId)).orderBy(runs.createdAt, sql`${runs}.rowid`).all();
      const limit = Math.min(window?.limit ?? 100, 100);
      const offset = outline ? Math.min(outline.length, window?.offset ?? Math.max(0, outline.length - limit)) : 0;
      const ids = outline?.slice(offset, offset + limit).map(item => item.runId);
      const threadRuns = db.select().from(runs).where(and(eq(runs.threadId, threadId), ids && inArray(runs.id, ids)))
        .orderBy(runs.createdAt, sql`${runs}.rowid`).all().map(toRun);
      const evidence = readAttempts(db, threadId, ids);
      const timelineByRun = Object.fromEntries(Object.entries(timelineProjection(db, threadId, ids)).map(([id, items]) => [id, [...items.values()]]));
      const plansByAttempt = planProjection(db, threadId, ids);
      const pendingForks = db.select({ runId: forkIntents.runId, targetId: forkIntents.targetId,
        failed: sql<boolean>`${forkIntents.failure} is not null`.mapWith(Boolean) })
        .from(forkIntents).where(and(eq(forkIntents.sourceId, threadId), isNull(forkIntents.recordedAt)))
        .orderBy(sql`rowid`).all();
      const requestDecisions = requestDecisionProjection(db, threadId, ids);
      const requestReviews = requestReviewProjection(db, threadId, ids);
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
      systemMarkers.sort((a, b) => a.seq - b.seq);
      const inputs = db.select().from(threadInputs).where(and(eq(threadInputs.threadId, threadId),
        ids && or(eq(threadInputs.status, "queued"), inArray(threadInputs.id, threadRuns.map(run => run.inputId)),
          inArray(threadInputs.targetRunId, ids))))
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
      return {
        inputs,
        systemMarkers,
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
        throughSeq: db.select().from(threadClocks).where(eq(threadClocks.threadId, threadId)).get()?.highWater ?? 0,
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
