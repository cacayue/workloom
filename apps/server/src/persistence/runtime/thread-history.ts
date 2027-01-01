import { visibleInput } from "./visible-input.ts";
import { runExecutionResultSchema, toExecutionMentionRef, type Attempt, type ExecutionAdoptionRecord, type HistoryRound, type ThreadInput } from "@workloom/contracts";
import { and, desc, eq, getColumns, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { LedgerSourceKind, ThreadContinuityLedger, ThreadHistory, ThreadHistoryReadOptions } from "../../shared/ports/thread-history.ts";
import { withReadTx, type SqliteDb } from "../sqlite.ts";
import { createConversationStore, messageCutoff } from "./conversation-store.ts";
import { historyTasks } from "./history-tasks.ts";
import { timelineProjection } from "./thread-events.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { toThreadInput } from "./input-row.ts";
import { attempts, conversationMessages, runs, continuityAnchors, continuityFacts, threadInputs as inputs, threads } from "./schema.ts";

type HistoryEntry = HistoryRound["first"];

function outcome(input: ThreadInput, first: boolean, attempt?: Attempt, notSent?: boolean): HistoryEntry["delivery"] {
  // Cancelling the parked input stops retries, not a possibly delivered steer.
  if (input.lastPreflightError?.code === "Runtime:OutcomeUnknown") return "unknown";
  if (input.status === "cancelled") return input.deliveryMode === "steer" ? "rejected" : "withdrawn";
  if (input.status === "queued") return input.targetRunId ? "unknown" : "queued";
  if (!first) return input.deliveryMode === "steer" ? "delivered" : "unknown";
  if (!attempt) return notSent ? "notSent" : "unknown";
  if (attempt.dispatch.kind !== "possiblyDelivered") return attempt.dispatch.kind;
  return attempt.native.kind === "unobserved" ? "unknown" : "delivered";
}

function inputReadFilter(threadId: string, options?: ThreadHistoryReadOptions) {
  const cutoff = options?.maxEventRowId !== undefined
    ? sql`${inputs.id} in (
        select json_extract(te.payload_json, '$.input.id') from thread_events te
        where te.thread_id = ${threadId}
          and te.event_type = 'inputUpdated'
          and te.rowid <= ${options.maxEventRowId}
      )`
    : undefined;
  const excludeDelegation = options?.excludeDelegationResults
    ? ne(inputs.sourceKind, "delegation_result")
    : undefined;
  return and(visibleInput, cutoff, excludeDelegation);
}

function readAnchors(db: SqliteDb, threadId: string) {
  const anchorById = new Map<string, { accepted: number | null; latest: number | null; steered: number | null }>();
  const attemptDispatchSeq = new Map<string, number>();
  for (const row of db.select().from(continuityAnchors).where(and(
    eq(continuityAnchors.threadId, threadId), inArray(continuityAnchors.version, [0, 1]),
  )).all()) {
    if (row.kind === "inputUpdated") anchorById.set(row.subjectId, {
      accepted: row.firstSeq, latest: row.lastSeq || null, steered: row.steerSeq,
    });
    if (row.kind === "attemptUpdated" && row.firstSeq !== null) attemptDispatchSeq.set(row.subjectId, row.firstSeq);
  }
  return { anchorById, attemptDispatchSeq };
}

function readRounds(db: SqliteDb, threadId: string, ids: string[], view: "page" | "expand", options?: ThreadHistoryReadOptions) {
  if (!ids.length) return [];
  const runRows = db.select({
    id: runs.id,
    inputId: runs.inputId,
    status: runs.status,
    errorParams: runs.errorParamsJson,
    resultJson: runs.resultJson,
    firstContextJson: runs.firstContextJson,
  }).from(runs)
    .where(and(eq(runs.threadId, threadId), inArray(runs.inputId, ids))).all();
  const runIds = runRows.map(run => run.id);
  const prompt = view === "page" ? sql<string>`substr(${inputs.prompt}, 1, 160)` : inputs.prompt;
  const rows = db.select({ ...getColumns(inputs), prompt }).from(inputs).where(and(
    eq(inputs.threadId, threadId),
    or(inArray(inputs.id, ids), inArray(inputs.targetRunId, runIds)),
    inputReadFilter(threadId, options),
  )).orderBy(sql`rowid`).all().map(toThreadInput);
  const tasks = historyTasks(db, threadId, rows, runIds);
  const byId = new Map(rows.map(input => [input.id, input]));
  const attemptRows = db.select().from(attempts).where(inArray(attempts.runId, runIds))
    .orderBy(sql`rowid`).all().map(rowToAttempt);

  const messages = db.select({ messageId: conversationMessages.id, attempt: conversationMessages.attemptId, kind: conversationMessages.kind,
    integrity: conversationMessages.integrity }).from(conversationMessages).where(and(
    inArray(conversationMessages.attemptId, attemptRows.map(a => a.id)),
    ne(conversationMessages.integrity, "conflict"), messageCutoff(threadId, options?.maxEventRowId),
  )).all();
  const { anchorById: anchor, attemptDispatchSeq: dispatchSeq } = readAnchors(db, threadId);
  const continuityByRun = new Map<string, NonNullable<HistoryRound["continuity"]>>();
  if (runIds.length) {
    const handoffRows = db.select({ payloadJson: continuityFacts.basisJson }).from(continuityFacts)
      .where(and(
        eq(continuityFacts.threadId, threadId),
        inArray(continuityFacts.version, [0, 1]),
        sql`json_extract(${continuityFacts.basisJson}, '$.marker.markerKind') = 'context_handoff'`,
        inArray(sql<string>`json_extract(${continuityFacts.basisJson}, '$.marker.runId')`, runIds),
      )).orderBy(continuityFacts.seq).all();
    for (const row of handoffRows) {
      try {
        const { marker, basis } = JSON.parse(row.payloadJson);
        if (marker?.markerKind === "context_handoff" && typeof marker.runId === "string" && marker.materialMode && typeof marker.sessionReused === "boolean") {
          continuityByRun.set(marker.runId, {
            ...(!options?.excludeDelegationResults && options?.maxEventRowId === undefined && basis && { basis }),
            ...(marker.attemptId && { attemptId: marker.attemptId }),
            materialMode: marker.materialMode,
            sessionReused: marker.sessionReused,
            ...(marker.previousRunId && { previousRunId: marker.previousRunId }),
            ...(marker.previousInstanceId && { previousInstanceId: marker.previousInstanceId }),
            ...(marker.previousProviderThreadId && { previousProviderThreadId: marker.previousProviderThreadId }),
            ...(marker.coveredThroughInputId !== undefined && { coveredThroughInputId: marker.coveredThroughInputId }),
            ...(marker.gapSummary && { gapSummary: marker.gapSummary }),
          });
        }
      } catch {
        // Ignore malformed legacy handoff markers.
      }
    }
  }
  return ids.map(id => {
    const run = runRows.find(row => row.inputId === id);
    const history = run ? attemptRows.filter(a => a.runId === run.id) : [];
    const active = history.find(a => a.native.kind !== "unobserved") ?? history.at(-1);
    const linked = new Set<string>();
    for (const task of tasks.byId.values()) {
      if (run && (task.parentRunId === run.id || task.boundRunId === run.id)) linked.add(task.delegationId);
    }
    function entry(input: ThreadInput): HistoryEntry {
      const first = input.id === id;
      const delivery = outcome(input, first, active, run?.errorParams?.dispatch === "notSent");
      const seq = anchor.get(input.id);
      const mentions = input.executionMentions?.length
        ? input.executionMentions.map(toExecutionMentionRef)
        : undefined;
      const promptFragments = view === "expand" && input.promptFragments?.length
        ? input.promptFragments
        : undefined;
      const fields = {
        inputId: input.id, task: input.prompt.match(/^.{0,160}/su)![0],
        attachments: input.attachments, ...(input.references && { references: input.references }),
        ...(promptFragments && { promptFragments }),
        ...(mentions?.length && { executionMentions: mentions }),
        acceptedSeq: seq?.accepted ?? null,
        delivery, deliverySeq: delivery !== "delivered" ? null
          : first ? dispatchSeq.get(active!.id) ?? null : seq?.steered ?? null,
      };
      if (input.sourceKind === "delegation_result") {
        for (const result of input.delegationResults) linked.add(result.delegationId);
        return { ...fields, sourceKind: input.sourceKind, delegationResults: input.delegationResults };
      }
      if (input.sourceKind === "continuation")
        return { ...fields, sourceKind: input.sourceKind, continuation: input.continuation };
      const instruction = tasks.instruction.get(input.id);
      if (!instruction) return { ...fields, sourceKind: "user", ...(input.retryOfInputId && { retryOfInputId: input.retryOfInputId }) };
      linked.add(instruction.delegationId);
      return { ...fields, ...instruction };
    }
    const first = byId.get(id)!;
    const extra = run ? rows.filter(row => row.targetRunId === run.id && row.id !== id) : [];
    const firstEntry = entry(first);
    const supplements = extra.map(entry);
    const evidence = messages.filter(m => history.some(a => a.id === m.attempt));
    const resultAccess: HistoryRound["resultAccess"] = !evidence.length ? "unavailable"
      : evidence.some(m => m.integrity !== "confirmed") || !evidence.some(m => m.kind === "answer")
        ? "partial_history" : "available";
    let adoption: ExecutionAdoptionRecord | undefined;
    if (run?.resultJson) {
      try {
        adoption = runExecutionResultSchema.safeParse(JSON.parse(run.resultJson)).data?.adoption;
      } catch {
        // Ignore malformed legacy resultJson.
      }
    }
    const continuity = run ? continuityByRun.get(run.id) : undefined;
    return {
      tasks: [...linked].flatMap(key => tasks.byId.get(key) ?? []), resultAccess,
      threadId, run: run ? {
        id: run.id,
        status: run.status,
        selection: run.firstContextJson.selection,
        policy: {
          runtimeMode: run.firstContextJson.policy.runtimeMode,
          interactionMode: run.firstContextJson.policy.interactionMode,
        },
      } : null,
      attempts: history.map(({ id, instanceId, providerThreadId, native, dispatch }) =>
        ({ id, instanceId, providerThreadId, native, dispatch })),
      ...(adoption && { adoption }),
      ...(continuity && { continuity }),
      visible: view === "expand" && options?.maxEventRowId !== undefined ? new Set(evidence.map(m => m.messageId)) : undefined,
      first: firstEntry, supplements, inputs: [first, ...extra],
    };
  });
}

export function createThreadHistory(db: SqliteDb): ThreadHistory {
  const { blocked } = createConversationStore(db);
  const ordinal = sql<number>`${inputs}.rowid`;
  const locate = (threadId: string, id: string, options?: ThreadHistoryReadOptions) => db.select({ ordinal, id: inputs.id, target: inputs.targetRunId })
    .from(inputs).where(and(eq(inputs.threadId, threadId), eq(inputs.id, id), inputReadFilter(threadId, options))).get();
  return {
    page: (threadId, limit, beforeInputId, options) => withReadTx(db.$client, () => {
      if (blocked(threadId)) return null;
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new RangeError("Invalid history page size");
      if (!db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()) return null;
      const cursor = beforeInputId === undefined ? undefined : locate(threadId, beforeInputId, options);
      if (beforeInputId !== undefined && !cursor) return null;
      const keys = db.select({ id: inputs.id }).from(inputs)
        .leftJoin(runs, and(eq(runs.threadId, threadId), eq(runs.id, inputs.targetRunId)))
        .where(and(eq(inputs.threadId, threadId), or(isNull(inputs.targetRunId), eq(runs.inputId, inputs.id)),
          inputReadFilter(threadId, options),
          cursor && lt(ordinal, cursor.ordinal))).orderBy(desc(ordinal)).limit(limit + 1).all();
      const ids = keys.slice(0, limit).map(key => key.id);
      const rounds = readRounds(db, threadId, ids, "page", options).map(entry => {
        const { inputs: _inputs, visible: _visible, ...round } = entry;
        return round;
      });
      return { rounds, nextBeforeInputId: keys.length > limit ? ids.at(-1)! : null };
    }),
    expand: (threadId, inputId, options) => withReadTx(db.$client, () => {
      if (blocked(threadId)) return null;
      const input = locate(threadId, inputId, options);
      if (!input) return null;
      const root = input.target === null ? input : db.select({ id: runs.inputId }).from(runs)
        .where(and(eq(runs.threadId, threadId), eq(runs.id, input.target))).get();
      if (!root || !locate(threadId, root.id, options)) return null;
      const { visible, ...round } = readRounds(db, threadId, [root.id], "expand", options)[0]!;
      const cwd = round.run && db.select({ cwd: sql<string>`json_extract(${runs.firstContextJson}, '$.policy.cwd')` })
        .from(runs).where(and(eq(runs.threadId, threadId), eq(runs.id, round.run.id))).get()?.cwd;
      const timeline = round.run && timelineProjection(db, threadId, round.run.id)[round.run.id];
      const assistantMessageIds = timeline ? [...timeline.values()]
        .filter(item => item.kind === "assistant_message").map(item => item.refId)
        .filter(id => !visible || visible.has(id)) : [];
      return { ...round, assistantMessageIds, cwd: cwd ?? undefined };
    }),
    authorizedInputIdsThrough: (threadId, options) => withReadTx(db.$client, () => {
      if (blocked(threadId)) return null;
      if (!db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()) return null;
      const allAuthorized = db.select({ id: inputs.id }).from(inputs)
        .where(and(eq(inputs.threadId, threadId), inputReadFilter(threadId, options)))
        .orderBy(desc(ordinal)).all();
      const rootRows = db.select({ id: inputs.id }).from(inputs)
        .leftJoin(runs, and(eq(runs.threadId, threadId), eq(runs.id, inputs.targetRunId)))
        .where(and(
          eq(inputs.threadId, threadId),
          or(isNull(inputs.targetRunId), eq(runs.inputId, inputs.id)),
          inputReadFilter(threadId, options),
        ))
        .orderBy(desc(ordinal)).all();
      return {
        count: rootRows.length,
        latestInputId: rootRows[0]?.id ?? null,
        allowedInputIds: new Set(allAuthorized.map(row => row.id)),
      };
    }),
    continuityLedger: (threadId): ThreadContinuityLedger | null => withReadTx(db.$client, () => {
      if (blocked(threadId)) return null;
      if (!db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()) return null;
      const rawInputs = db.select({ rowid: ordinal, row: getColumns(inputs) })
        .from(inputs)
        .where(and(eq(inputs.threadId, threadId), visibleInput))
        .orderBy(ordinal)
        .all();
      const inputModels = rawInputs.map(entry => toThreadInput(entry.row));
      const runRows = db.select({ id: runs.id }).from(runs).where(and(eq(runs.threadId, threadId), sql`${runs.rewoundAt} is null`)).all();
      const runIds = runRows.map(run => run.id);
      const tasks = inputModels.length ? historyTasks(db, threadId, inputModels, runIds) : { instruction: new Map(), byId: new Map() };

      const { anchorById, attemptDispatchSeq } = readAnchors(db, threadId);
      const ledgerInputs = rawInputs.map((entry, idx) => {
        const inputModel = inputModels[idx]!;
        const anchor = anchorById.get(inputModel.id);
        let sourceKind: LedgerSourceKind = inputModel.sourceKind;
        let delegationId: string | undefined;
        if (inputModel.sourceKind === "user") {
          const instruction = tasks.instruction.get(inputModel.id);
          if (instruction) {
            sourceKind = instruction.sourceKind;
            delegationId = instruction.delegationId;
          }
        }
        return {
          input: inputModel,
          ledgerOrdinal: Number(entry.rowid),
          sourceKind,
          ...(delegationId && { delegationId }),
          acceptedSeq: anchor?.accepted ?? null,
          lastEventSeq: anchor?.latest ?? null,
          steerDeliverySeq: anchor?.steered ?? null,
        };
      });

      // A confirmed dispatch covers only the excerpts actually retained after budgeting.
      const briefedByAttempt = new Map<string, Set<string>>();
      const choices = db.select({ json: continuityFacts.basisJson }).from(continuityFacts).where(and(
        eq(continuityFacts.threadId, threadId), eq(continuityFacts.version, 1),
        sql`json_extract(${continuityFacts.basisJson}, '$.basis.version') = 1`,
      )).all();
      for (const row of choices) {
        const { marker, basis } = JSON.parse(row.json);
        briefedByAttempt.set(marker.attemptId, new Set(basis.inputs.map((item: HistoryEntry) => item.inputId)));
      }
      return { inputs: ledgerInputs, attemptDispatchSeq, briefedByAttempt };
    }),
  };
}
