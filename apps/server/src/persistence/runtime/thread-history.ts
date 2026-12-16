import { runExecutionResultSchema, toExecutionMentionRef, validatePromptFragmentsConsistency, type Attempt, type ExecutionAdoptionRecord, type ExecutionMentionRef, type HistoryRound, type PromptFragment, type ThreadChange, type ThreadInput } from "@workloom/contracts";
import { and, desc, eq, getColumns, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { ThreadHistory } from "../../shared/ports/thread-history.ts";
import { withReadTx, type SqliteDb } from "../sqlite.ts";
import { historyTasks } from "./history-tasks.ts";
import { timelineProjection } from "./thread-events.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { toThreadInput } from "./input-row.ts";
import { attempts, runs, threadEvents as events, threadInputs as inputs, threads } from "./schema.ts";

type HistoryEntry = HistoryRound["first"];

function outcome(input: ThreadInput, first: boolean, attempt?: Attempt): HistoryEntry["delivery"] {
  // Cancelling the parked input stops retries, not a possibly delivered steer.
  if (input.lastPreflightError?.code === "Runtime:OutcomeUnknown") return "unknown";
  if (input.status === "cancelled") return input.deliveryMode === "steer" ? "rejected" : "withdrawn";
  if (input.status === "queued") return input.targetRunId ? "unknown" : "queued";
  if (!first) return input.deliveryMode === "steer" ? "delivered" : "unknown";
  if (!attempt) return "notSent";
  if (attempt.dispatch.kind !== "possiblyDelivered") return attempt.dispatch.kind;
  return attempt.native.kind === "unobserved" ? "unknown" : "delivered";
}

function readRounds(db: SqliteDb, threadId: string, ids: string[], view: "page" | "expand") {
  if (!ids.length) return [];
  const runRows = db.select({ id: runs.id, inputId: runs.inputId, status: runs.status, resultJson: runs.resultJson }).from(runs)
    .where(and(eq(runs.threadId, threadId), inArray(runs.inputId, ids))).all();
  const runIds = runRows.map(run => run.id);
  const prompt = view === "page" ? sql<string>`substr(${inputs.prompt}, 1, 160)` : inputs.prompt;
  const rows = db.select({ ...getColumns(inputs), prompt }).from(inputs).where(and(eq(inputs.threadId, threadId),
    or(inArray(inputs.id, ids), inArray(inputs.targetRunId, runIds)))).orderBy(sql`rowid`).all().map(toThreadInput);
  const tasks = historyTasks(db, threadId, rows, runIds);
  const byId = new Map(rows.map(input => [input.id, input]));
  const attemptRows = db.select().from(attempts).where(inArray(attempts.runId, runIds))
    .orderBy(sql`rowid`).all().map(rowToAttempt);

  // Input events carry state, not prompt text. Only the confirmed steer transition
  // denotes delivery; a first input is marked dispatched before provider startup.
  const eventInput = sql<string>`json_extract(${events.payloadJson}, '$.input.id')`;
  const anchors = db.select({
    id: eventInput,
    accepted: sql<number>`min(${events.seq})`.mapWith(Number),
    steered: sql<number | null>`min(case when json_extract(${events.payloadJson}, '$.input.status') = 'dispatched'
      and json_extract(${events.payloadJson}, '$.input.deliveryMode') = 'steer' then ${events.seq} end)`.mapWith(Number),
  }).from(events).where(and(eq(events.threadId, threadId), eq(events.eventType, "inputUpdated"),
    inArray(eventInput, [...byId.keys()]))).groupBy(eventInput).all();
  const anchor = new Map(anchors.map(row => [row.id, row]));
  const dispatched = db.select({ id: events.attemptId, seq: sql<number>`min(${events.seq})`.mapWith(Number) }).from(events)
    .where(and(eq(events.threadId, threadId), eq(events.eventType, "attemptUpdated"), inArray(events.runId, runIds)))
    .groupBy(events.attemptId).all();
  const dispatchSeq = new Map(dispatched.map(row => [row.id, row.seq]));
  const mentionsByInput = new Map<string, ExecutionMentionRef[]>();
  const fragmentsByInput = new Map<string, readonly PromptFragment[]>();
  for (const row of db.select({ payloadJson: events.payloadJson }).from(events)
    .where(and(eq(events.threadId, threadId), eq(events.eventType, "systemMarkerRecorded")))
    .orderBy(events.seq).all()) {
    const parsed = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "systemMarkerRecorded" }>;
    if (parsed.marker.markerKind === "execution_mentions_attached" && byId.has(parsed.marker.inputId)) {
      mentionsByInput.set(parsed.marker.inputId, parsed.marker.mentions.map(toExecutionMentionRef));
    } else if (parsed.marker.markerKind === "prompt_fragments_recorded" && byId.has(parsed.marker.inputId)) {
      fragmentsByInput.set(parsed.marker.inputId, parsed.marker.fragments);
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
      const delivery = outcome(input, first, active);
      const seq = anchor.get(input.id);
      const mentions = mentionsByInput.get(input.id);
      const rawFragments = fragmentsByInput.get(input.id);
      const promptFragments = view === "expand" && rawFragments?.length && validatePromptFragmentsConsistency({
        prompt: input.prompt,
        promptFragments: rawFragments,
        references: input.references ?? [],
        executionMentions: mentions ?? [],
        checkReferences: true,
        checkExecutionMentions: true,
      }) === null
        ? rawFragments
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
      if (!instruction) return { ...fields, sourceKind: "user" };
      linked.add(instruction.delegationId);
      return { ...fields, ...instruction };
    }
    const first = byId.get(id)!;
    const extra = run ? rows.filter(row => row.targetRunId === run.id && row.id !== id) : [];
    const firstEntry = entry(first);
    const supplements = extra.map(entry);
    const resultAccess: HistoryRound["resultAccess"] = history.some(a => a.native.kind !== "unobserved")
      ? "native_lookup" : "unavailable";
    let adoption: ExecutionAdoptionRecord | undefined;
    if (run?.resultJson) {
      try {
        adoption = runExecutionResultSchema.safeParse(JSON.parse(run.resultJson)).data?.adoption;
      } catch {
        // Ignore malformed legacy resultJson.
      }
    }
    return {
      tasks: [...linked].flatMap(key => tasks.byId.get(key) ?? []), resultAccess,
      threadId, run: run ? { id: run.id, status: run.status } : null,
      attempts: history.map(({ id, instanceId, providerThreadId, native, dispatch }) =>
        ({ id, instanceId, providerThreadId, native, dispatch })),
      ...(adoption && { adoption }),
      first: firstEntry, supplements, inputs: [first, ...extra],
    };
  });
}

export function createThreadHistory(db: SqliteDb): ThreadHistory {
  const ordinal = sql<number>`${inputs}.rowid`;
  const locate = (threadId: string, id: string) => db.select({ ordinal, id: inputs.id, target: inputs.targetRunId })
    .from(inputs).where(and(eq(inputs.threadId, threadId), eq(inputs.id, id))).get();
  return {
    page: (threadId, limit, beforeInputId) => withReadTx(db.$client, () => {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new RangeError("Invalid history page size");
      if (!db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()) return null;
      const cursor = beforeInputId === undefined ? undefined : locate(threadId, beforeInputId);
      if (beforeInputId !== undefined && !cursor) return null;
      const keys = db.select({ id: inputs.id }).from(inputs)
        .leftJoin(runs, and(eq(runs.threadId, threadId), eq(runs.id, inputs.targetRunId)))
        .where(and(eq(inputs.threadId, threadId), or(isNull(inputs.targetRunId), eq(runs.inputId, inputs.id)),
          cursor && lt(ordinal, cursor.ordinal))).orderBy(desc(ordinal)).limit(limit + 1).all();
      const ids = keys.slice(0, limit).map(key => key.id);
      const rounds = readRounds(db, threadId, ids, "page").map(({ inputs: _, ...round }) => round);
      return { rounds, nextBeforeInputId: keys.length > limit ? ids.at(-1)! : null };
    }),
    expand: (threadId, inputId) => withReadTx(db.$client, () => {
      const input = locate(threadId, inputId);
      if (!input) return null;
      const root = input.target === null ? input : db.select({ id: runs.inputId }).from(runs)
        .where(and(eq(runs.threadId, threadId), eq(runs.id, input.target))).get();
      if (!root || !locate(threadId, root.id)) return null;
      const round = readRounds(db, threadId, [root.id], "expand")[0]!;
      const cwd = round.run && db.select({ cwd: sql<string>`json_extract(${runs.firstContextJson}, '$.policy.cwd')` })
        .from(runs).where(and(eq(runs.threadId, threadId), eq(runs.id, round.run.id))).get()?.cwd;
      const timeline = round.run && timelineProjection(db, threadId, round.run.id)[round.run.id];
      const assistantMessageIds = timeline ? [...timeline.values()]
        .filter(item => item.kind === "assistant_message").map(item => item.refId) : [];
      return { ...round, assistantMessageIds, cwd: cwd ?? undefined };
    }),
  };
}
