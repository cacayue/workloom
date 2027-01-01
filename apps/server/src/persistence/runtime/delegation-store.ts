import { memberFollowUpCeiling, runtimeCeiling } from "../../shared/runtime-mode-limits.ts";
import type { DatabaseSync, StatementSync } from "node:sqlite";
import { steerExecution } from "./steer-execution.ts";
import { endNotification, enqueueNotification, recordResultAction, readDelegationHistory } from "./delegation-history.ts";
import { DELEGATION_ACTIVE_STATUSES, type ActiveDelegationCounts, type DelegationFilters, type DelegationRecord, type AdmitDelegationInput, type AdmitDelegationResult } from "../../shared/ports/delegations.ts";
import { matchesDelegation, toDelegationSummary } from "../../shared/delegation-projection.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, or, isNotNull, isNull, max, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { isRuntimeModeAbove, deriveThreadTitle, type DelegationDeliverable, type DelegationResultDispositionRecord, type DelegationResultMeta, type ExecutionAdoptionRecord, type InterruptDelegationResult, type MemberDirectoryQuery, type RecordDelegationDispositionBody, type RequestedPolicy, type Run, type RuntimeMode } from "@workloom/contracts";
import { type WriteTxDb, type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { claimRecovery, settleRecovery } from "./recovery-receipts.ts";
import { recoveryKeyId } from "../../shared/recovery-command.ts";
import {
  buildRunAdoptionAndReceipt,
  isAttemptRowConfirmed,
  readDelegationAdoptions,
  readDelegationAdoptionSnapshot,
} from "./adoption-record.ts";
import { extractSkillMentions, skillMentionText } from "./skill-receipt.ts";
import {
  isMemberCancelled,
  readMemberAccessDirectory,
  readMemberCanFollowUpTx,
  readMemberDetailProjection,
  readMemberDirectoryProjection,
} from "./member-projection.ts";
import {
  attempts,
  delegationAuditEvents,
  conversationDeletions,
  delegations,
  runs,
  threadInputs,
  worktreeSlots,
  threads,
} from "./schema.ts";
import { isCurrentPresetVersion } from "./execution-presets-store.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { projectRunContext, readActiveRun, toRun, threadSummary } from "./thread-read-store.ts";
import { continuationContext, managedChild, normalizeThreadBinding, readMemberFollowUpAuthority, readWorkspaceBinding } from "./workspace-store.ts";

const DEFAULT_DELEGATION_MAX_ACTIVE_SLOTS = 3;

const activeStatusesSql = DELEGATION_ACTIVE_STATUSES.map(status => `'${status}'`).join(", ");
const activeCountsStmts = new WeakMap<DatabaseSync, {
  single: StatementSync;
  batch: StatementSync;
}>();

function getActiveCountsStmts(client: DatabaseSync) {
  let cached = activeCountsStmts.get(client);
  if (cached) return cached;
  const visibleFilter = `NOT EXISTS (SELECT 1 FROM conversation_deletions d WHERE d.thread_id IN (delegations.parent_thread_id, delegations.child_thread_id))`;
  cached = {
    single: client.prepare(
      `SELECT parent_thread_id AS parentThreadId, child_thread_id AS childThreadId, status, bound_attempt_id AS boundAttemptId
       FROM delegations
       WHERE parent_thread_id = ? AND status IN (${activeStatusesSql}) AND ${visibleFilter}`,
    ),
    batch: client.prepare(
      `SELECT parent_thread_id AS parentThreadId, child_thread_id AS childThreadId, status, bound_attempt_id AS boundAttemptId
       FROM delegations
       WHERE parent_thread_id IN (SELECT value FROM json_each(?)) AND status IN (${activeStatusesSql}) AND ${visibleFilter}`,
    ),
  };
  activeCountsStmts.set(client, cached);
  return cached;
}

type RawActiveDelegationCountRow = {
  parentThreadId: string;
  childThreadId: string;
  status: string;
  boundAttemptId: string | null;
};

export type DelegationAdmissionErrorCode =
  | "scope_not_enforceable"
  | "parent_thread_not_found"
  | "parent_run_not_found"
  | "caller_not_authorized"
  | "slot_or_depth_limit"
  | "request_key_conflict";

export class DelegationAdmissionError extends Error {
  readonly code: DelegationAdmissionErrorCode;

  constructor(code: DelegationAdmissionErrorCode, message?: string) {
    super(message ?? code);
    this.name = "DelegationAdmissionError";
    this.code = code;
  }
}

function toDelegationRecord(row: typeof delegations.$inferSelect): DelegationRecord {
  return {
    id: row.id,
    runtimeMode: row.runtimeMode,
    parentThreadId: row.parentThreadId,
    parentRunId: row.parentRunId,
    shortHandle: row.shortHandle,
    requestKey: row.requestKey,
    payloadHash: row.payloadHash,
    depth: row.depth,
    ...(row.role && { role: row.role }),
    ...(row.title && { title: row.title }),
    requestedTarget: JSON.parse(row.requestedTargetJson) as DelegationRecord["requestedTarget"],
    actualTarget: row.actualTargetJson === null ? null : (JSON.parse(row.actualTargetJson) as DelegationRecord["requestedTarget"]),
    childThreadId: row.childThreadId,
    followUpInputId: row.followUpInputId,
    boundRunId: row.boundRunId,
    boundAttemptId: row.boundAttemptId,
    status: row.status,
    resultBody: row.resultBody,
    readByRunId: row.readByRunId,
    resultRefJson: row.resultRefJson,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    cancelRequestedAt: row.cancelRequestedAt,
    cleanupState: row.cleanupState,
    notifiedInputId: row.notifiedInputId,
    readAt: row.readAt,
    consumedByRunId: row.consumedByRunId,
    consumedAt: row.consumedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    settledAt: row.settledAt,
  };
}

type Row = typeof delegations.$inferSelect;
function toRecord(row: typeof delegations.$inferSelect): DelegationRecord {
  return toDelegationRecord(row);
}

function buildRegisteredDeliverables(
  row: Row,
  events: readonly { readonly payloadJson: string; readonly attemptId: string | null; readonly createdAt: string }[],
  boundRunId: string,
): DelegationDeliverable[] {
  let turnId: string | undefined;
  if (row.resultRefJson) {
    try {
      const ref = JSON.parse(row.resultRefJson) as Partial<DelegationResultMeta> & { turnId?: unknown };
      if (ref.delegationId === row.id && ref.boundRunId === boundRunId && ref.boundAttemptId === row.boundAttemptId && typeof ref.turnId === "string" && ref.turnId) {
        turnId = ref.turnId;
      }
    } catch {
      // Ignore malformed legacy ref payloads.
    }
  }
  const items: DelegationDeliverable[] = [];
  for (const event of events) {
    try {
      const parsed = JSON.parse(event.payloadJson) as {
        items?: readonly { kind?: unknown; ref?: unknown }[];
        registeredAt?: unknown;
      };
      const registeredAt = typeof parsed.registeredAt === "string" ? parsed.registeredAt : event.createdAt;
      for (const entry of parsed.items ?? []) {
        if ((entry.kind !== "file" && entry.kind !== "pr_link") || typeof entry.ref !== "string" || !entry.ref) continue;
        items.push({
          kind: entry.kind,
          ref: entry.ref,
          source: "registered",
          delegationId: row.id,
          childThreadId: row.childThreadId,
          boundRunId,
          boundAttemptId: event.attemptId ?? row.boundAttemptId,
          ...(turnId ? { turnId } : {}),
          registeredAt,
        });
      }
    } catch {
      // Ignore malformed audit entries.
    }
  }
  return items;
}

function readLatestDispositions(db: SqliteDb, delegationIds: readonly string[]): Map<string, DelegationResultDispositionRecord> {
  const result = new Map<string, DelegationResultDispositionRecord>();
  if (!delegationIds.length) return result;
  const rows = db.select({
    delegationId: delegationAuditEvents.delegationId,
    payloadJson: delegationAuditEvents.payloadJson,
  }).from(delegationAuditEvents)
    .where(and(
      inArray(delegationAuditEvents.delegationId, [...delegationIds]),
      eq(delegationAuditEvents.eventKind, "result_disposition"),
    ))
    .orderBy(delegationAuditEvents.createdAt, sql`${delegationAuditEvents}.rowid`)
    .all();
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.payloadJson) as DelegationResultDispositionRecord;
      if (parsed && typeof parsed.disposition === "string" && typeof parsed.recordedAt === "string") {
        result.set(row.delegationId, parsed);
      }
    } catch {
      // Ignore malformed audit entries.
    }
  }
  return result;
}

const MAX_TASK_SUMMARY_CHARS = 160;

function summarizeTaskPrompt(prompt: string | null | undefined): string | undefined {
  if (!prompt) return undefined;
  const normalized = prompt.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  if (normalized.length <= MAX_TASK_SUMMARY_CHARS) return normalized;
  return normalized.slice(0, MAX_TASK_SUMMARY_CHARS - 1).trimEnd() + "…";
}

function readDelegationTaskSummaries(db: SqliteDb, rows: readonly Row[]): Map<string, string> {
  const result = new Map<string, string>();
  if (!rows.length) return result;
  const runIds = [...new Set(rows.flatMap(row => (!row.followUpInputId && row.boundRunId ? [row.boundRunId] : [])))];
  const runInputById = runIds.length
    ? new Map(
      db.select({ id: runs.id, inputId: runs.inputId }).from(runs)
        .where(inArray(runs.id, runIds)).all()
        .map(item => [item.id, item.inputId] as const),
    )
    : new Map<string, string>();
  const inputIdByDelegation = new Map<string, string>();
  for (const row of rows) {
    const inputId = row.followUpInputId ?? (row.boundRunId ? runInputById.get(row.boundRunId) : undefined);
    if (inputId) inputIdByDelegation.set(row.id, inputId);
  }
  const inputIds = [...new Set(inputIdByDelegation.values())];
  if (!inputIds.length) return result;
  const promptByInputId = new Map(
    db.select({ id: threadInputs.id, prompt: threadInputs.prompt }).from(threadInputs)
      .where(inArray(threadInputs.id, inputIds)).all()
      .map(item => [item.id, item.prompt] as const),
  );
  for (const [delegationId, inputId] of inputIdByDelegation) {
    const summary = summarizeTaskPrompt(promptByInputId.get(inputId));
    if (summary) result.set(delegationId, summary);
  }
  return result;
}

export function enrichDelegationRecords(db: SqliteDb, rows: readonly Row[]): DelegationRecord[] {
  if (!rows.length) return [];
  const delegationIds = rows.map(row => row.id);
  const adoptions = readDelegationAdoptions(db, rows);
  const dispositions = readLatestDispositions(db, delegationIds);
  const taskSummaries = readDelegationTaskSummaries(db, rows);
  return rows.map(row => {
    const meta = adoptions.get(row.id);
    const resultDisposition = dispositions.get(row.id);
    const taskSummary = taskSummaries.get(row.id);
    return {
      ...toDelegationRecord(row),
      ...(taskSummary && { taskSummary }),
      ...(meta?.presetId && { presetId: meta.presetId }),
      ...(meta?.presetSource && { presetSource: meta.presetSource }),
      ...(meta?.adoption && { adoption: meta.adoption }),
      ...(resultDisposition && { resultDisposition }),
    };
  });
}

function enrichDelegationRecord(db: SqliteDb, row: Row): DelegationRecord {
  return enrichDelegationRecords(db, [row])[0]!;
}

function findRequest(db: SqliteDb, parentThreadId: string, requestKey: string) {
  return db.select().from(delegations)
    .where(and(eq(delegations.parentThreadId, parentThreadId), eq(delegations.requestKey, requestKey)))
    .get();
}

export function publishDelegationEvent(tx: WriteTxDb, row: Row, at: string) {
  const summary = toDelegationSummary(enrichDelegationRecord(tx, row), readActiveRun(tx, row.parentThreadId)?.runId, at);
  const delegation = {
    ...summary,
    canFollowUp: readMemberCanFollowUpTx(tx, row.parentThreadId, row.childThreadId).canFollowUp,
  };
  appendThreadEvent(tx, row.parentThreadId, { kind: "delegationUpdated", delegation }, at);
}

const active = inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]);
const matches = (key: DelegationResultMeta) => and(eq(delegations.id, key.delegationId),
  eq(delegations.boundRunId, key.boundRunId), key.boundAttemptId === null
    ? isNull(delegations.boundAttemptId) : eq(delegations.boundAttemptId, key.boundAttemptId));

function binding(row: Row): DelegationResultMeta {
  return { delegationId: row.id, boundRunId: row.boundRunId!, boundAttemptId: row.boundAttemptId };
}

function audit(tx: WriteTxDb, key: DelegationResultMeta, eventKind: string, at: string, payload: object) {
  tx.insert(delegationAuditEvents).values({ id: randomUUID(), delegationId: key.delegationId,
    runId: key.boundRunId, attemptId: key.boundAttemptId, eventKind, createdAt: at, payloadJson: JSON.stringify(payload) }).run();
}

function batchFields(rows: Row[]) {
  const formatHandle = (row: Row) => {
    const label = row.title?.trim() || row.role?.trim();
    return label ? `${row.shortHandle} (${label})` : row.shortHandle;
  };
  return {
    delegationId: rows[0]!.id,
    delegationMetaJson: rows.map(binding),
    prompt: rows.map(row =>
      row.status === "blocked" ? `${formatHandle(row)}: 子成员提问，请用 agent_ps 查看，普通问题可用 agent_answer 回答。` :
      `[${row.runtimeMode}] ${formatHandle(row)}: ${row.status}`).join("\n"),
  };
}

function members(tx: WriteTxDb, input: typeof threadInputs.$inferSelect, exclude: string) {
  const keys = input.delegationMetaJson!.filter(key => key.delegationId !== exclude);
  if (!keys.length) return [];
  const rows = tx.select().from(delegations).where(inArray(delegations.id, keys.map(key => key.delegationId))).all();
  const byId = new Map(rows.map(row => [row.id, row]));
  return keys.flatMap(key => {
    const row = byId.get(key.delegationId);
    return row && row.parentThreadId === input.threadId && row.notifiedInputId === input.id &&
      row.boundRunId === key.boundRunId && row.boundAttemptId === key.boundAttemptId &&
      !row.consumedAt && row.status !== "cancelled" && (row.settledAt || row.status === "blocked")
      ? [row] : [];
  });
}

function resolveEffectiveParentContext(tx: WriteTxDb, parentThreadId: string, fallbackRunId: string) {
  const fields = { context: runs.firstContextJson, mode: runs.continuationRuntimeMode };
  const latestUserRun = tx.select(fields)
    .from(runs)
    .innerJoin(threadInputs, eq(threadInputs.id, runs.inputId))
    .where(and(eq(runs.threadId, parentThreadId), eq(threadInputs.sourceKind, "user")))
    .orderBy(desc(runs.createdAt), sql`${runs}.rowid DESC`)
    .get();
  const selected = latestUserRun ?? tx.select(fields)
    .from(runs)
    .where(eq(runs.threadId, parentThreadId))
    .orderBy(desc(runs.createdAt), sql`${runs}.rowid DESC`)
    .get() ?? tx.select(fields).from(runs).where(eq(runs.id, fallbackRunId)).get()!;
  return continuationContext(selected.context, selected.mode);
}

function stricterRuntimeMode(a: RuntimeMode | undefined, b: RuntimeMode | undefined): RuntimeMode | undefined {
  if (!a) return b;
  if (!b) return a;
  return isRuntimeModeAbove(a, b) ? b : a;
}

function stricterInteractionMode(
  a: RequestedPolicy["interactionMode"],
  b: RequestedPolicy["interactionMode"],
): RequestedPolicy["interactionMode"] {
  if (a === "plan" || b === "plan") return "plan";
  return b ?? a;
}

function notify(tx: WriteTxDb, row: Row, at: string) {
  const effective = resolveEffectiveParentContext(tx, row.parentThreadId, row.parentRunId);
  const input = tx.select().from(threadInputs).where(and(eq(threadInputs.threadId, row.parentThreadId),
    eq(threadInputs.sourceKind, "delegation_result"), eq(threadInputs.status, "queued")))
    .orderBy(threadInputs.position, threadInputs.id).get();
  const id = input?.id ?? randomUUID();
  if (input) {
    const rows = members(tx, input, row.id);
    // Answering a member question does not require write access.
    const question = row.status === "blocked";
    const nextRuntimeMode = stricterRuntimeMode(
      stricterRuntimeMode(input.policyJson?.runtimeMode, effective.policy.runtimeMode),
      question ? "read-only" : undefined,
    ) ?? effective.policy.runtimeMode;
    const nextInteractionMode = stricterInteractionMode(
      input.policyJson?.interactionMode,
      effective.policy.interactionMode,
    ) ?? effective.policy.interactionMode;
    tx.update(threadInputs).set({
      ...batchFields([...rows, row]),
      selectionJson: effective.selection,
      expectedBindingJson: normalizeThreadBinding(effective),
      policyJson: { runtimeMode: nextRuntimeMode, interactionMode: nextInteractionMode },
      updatedAt: at,
    }).where(eq(threadInputs.id, id)).run();
    const reserved = tx.select().from(runs).where(and(eq(runs.inputId, id), eq(runs.status, "queued"))).get();
    if (reserved) {
      const context = projectRunContext(reserved.firstContextJson);
      const narrowedRuntime = stricterRuntimeMode(context.policy.runtimeMode, nextRuntimeMode) ?? nextRuntimeMode;
      const narrowedInteraction = stricterInteractionMode(context.policy.interactionMode, nextInteractionMode) ?? nextInteractionMode;
      if (narrowedRuntime !== context.policy.runtimeMode || narrowedInteraction !== context.policy.interactionMode) {
        const narrowedMax = stricterRuntimeMode(context.policy.maxRuntimeMode, narrowedRuntime) ?? narrowedRuntime;
        const narrowed = tx.update(runs).set({ firstContextJson: {
          ...context, policy: { ...context.policy, runtimeMode: narrowedRuntime, maxRuntimeMode: narrowedMax, interactionMode: narrowedInteraction },
        } }).where(eq(runs.id, reserved.id)).returning().get()!;
        appendThreadEvent(tx, row.parentThreadId, { kind: "runUpdated", run: toRun(narrowed) }, at);
      }
    }
  } else {
    const tail = tx.select({ position: max(threadInputs.position) }).from(threadInputs)
      .where(and(eq(threadInputs.threadId, row.parentThreadId), eq(threadInputs.status, "queued"))).get();
    tx.insert(threadInputs).values({
      id, threadId: row.parentThreadId, ...batchFields([row]),
      sourceKind: "delegation_result", deliveryMode: "queue", status: "queued", position: (tail?.position ?? -1) + 1,
      attachmentsJson: [], selectionJson: effective.selection, expectedBindingJson: normalizeThreadBinding(effective),
      policyJson: { runtimeMode: row.status === "blocked" ? "read-only" : effective.policy.runtimeMode, interactionMode: effective.policy.interactionMode },
      createdAt: at, updatedAt: at,
    }).run();
  }
  enqueueNotification(tx, row, id, at);
  tx.update(delegations).set({ notifiedInputId: id }).where(eq(delegations.id, row.id)).run();
}

function withdraw(tx: WriteTxDb, row: Row, at: string, reason: Parameters<typeof endNotification>[2] = "invalidated") {
  endNotification(tx, row, reason, at);
  const id = row.notifiedInputId;
  if (!id) return;
  const input = tx.select().from(threadInputs).where(and(eq(threadInputs.id, id), eq(threadInputs.status, "queued"))).get();
  if (!input) return;
  const rows = members(tx, input, row.id);
  if (rows.length) {
    tx.update(threadInputs).set({ ...batchFields(rows), updatedAt: at }).where(eq(threadInputs.id, id)).run();
    return;
  }
  tx.update(threadInputs).set({ status: "cancelled", updatedAt: at }).where(eq(threadInputs.id, id)).run();
  const reserved = tx.update(runs).set({ status: "cancelled", finishedAt: at })
    .where(and(eq(runs.inputId, id), eq(runs.status, "queued"))).returning().get();
  if (reserved) appendThreadEvent(tx, reserved.threadId, { kind: "runUpdated", run: toRun(reserved) }, at);
}

export function setDelegationBlocked(tx: WriteTxDb, runId: string, awaiting: boolean, at: string, answerable = false) {
  const row = tx.update(delegations).set({ status: awaiting ? "blocked" : "running", updatedAt: at })
    .where(and(eq(delegations.boundRunId, runId), awaiting ? inArray(delegations.status, ["running", "blocked"]) : eq(delegations.status, "blocked"))).returning().get();
  if (!row) return;
  if (awaiting && answerable) notify(tx, row, at);
  else withdraw(tx, row, at);
  audit(tx, binding(row), row.status, at, {});
  publishDelegationEvent(tx, row, at);
}

function withdrawRestart(tx: WriteTxDb, threadId: string, runId: string, at: string) {
  tx.update(threadInputs).set({ status: "cancelled", updatedAt: at }).where(and(
    eq(threadInputs.threadId, threadId), eq(threadInputs.sourceKind, "continuation"),
    sql`json_extract(${threadInputs.continuationJson}, '$.sourceRunId') = ${runId}`,
    eq(threadInputs.status, "queued"))).run();
}

interface Settlement {
  status: "completed" | "failed" | "child_exited" | "interrupted";
  errorCode?: string;
  errorMessage?: string;
  resultBody?: string;
  turnId?: string;
  actualTargetJson?: string | null;
  adoption?: ExecutionAdoptionRecord;
}

export function settleDelegationCas(tx: WriteTxDb, key: DelegationResultMeta, result: Settlement, at: string) {
  const { turnId, adoption, actualTargetJson, ...fields } = result;
  const row = tx.update(delegations).set({ ...fields,
    ...(actualTargetJson !== undefined && { actualTargetJson }),
    ...(adoption && { adoptionSettledJson: adoption, ...(adoption.presetSource && { presetSourceJson: adoption.presetSource }) }),
    settledAt: at, updatedAt: at,
    resultRefJson: turnId ? JSON.stringify({ ...key, turnId }) : null })
    .where(and(matches(key), active)).returning().get();
  if (!row) {
    if (tx.select().from(delegations).where(eq(delegations.id, key.delegationId)).get())
      audit(tx, key, "late_settlement", at, { ...result, resultBody: undefined });
    return false;
  }
  // A late terminal fact may beat a queued restart before its new Run is bound.
  withdrawRestart(tx, row.childThreadId, key.boundRunId, at);
  notify(tx, row, at);
  const notified = tx.select().from(delegations).where(eq(delegations.id, row.id)).get() ?? row;
  publishDelegationEvent(tx, notified, at);
  return true;
}

// A steer shares a native Attempt. Materialize its own terminal Run only after both
// delivery and settlement, never scheduling a second turn or a second active Run.
export function settleSteeredFollowUps(tx: WriteTxDb, targetRunId: string, at: string) {
  const owner = tx.select().from(delegations).where(eq(delegations.boundRunId, targetRunId)).get();
  if (!owner?.settledAt) return;
  const target = tx.select().from(runs).where(eq(runs.id, targetRunId)).get();
  if (!target?.finishedAt) return;
  const steers = tx.select({ task: delegations, input: threadInputs }).from(delegations)
    .innerJoin(threadInputs, eq(threadInputs.id, delegations.followUpInputId))
    .where(and(eq(threadInputs.targetRunId, targetRunId), eq(threadInputs.deliveryMode, "steer"),
      eq(delegations.status, "running"), isNull(delegations.boundRunId))).all();
  for (const { task, input } of steers) {
    const run = tx.insert(runs).values({ ...target, id: randomUUID(), inputId: input.id,
      createdAt: input.createdAt, startedAt: input.createdAt, resultJson: null }).returning().get()!;
    appendThreadEvent(tx, run.threadId, { kind: "runUpdated", run: toRun(run) }, at);
    tx.update(delegations).set({ boundRunId: run.id, boundAttemptId: owner.boundAttemptId,
      actualTargetJson: owner.actualTargetJson }).where(eq(delegations.id, task.id)).run();
    const runStatus = owner.status === "completed" ? "succeeded" : owner.status === "failed" ? "failed" : "cancelled";
    const built = buildRunAdoptionAndReceipt(tx, run, runStatus, undefined, { boundAttemptId: owner.boundAttemptId });
    settleDelegationCas(tx, { delegationId: task.id, boundRunId: run.id, boundAttemptId: owner.boundAttemptId }, {
      status: owner.status === "completed" ? "completed" : owner.status === "failed" ? "failed" : "interrupted",
      ...(owner.resultBody && { resultBody: owner.resultBody }),
      ...(owner.resultRefJson && { turnId: JSON.parse(owner.resultRefJson).turnId }),
      ...(owner.errorCode && { errorCode: owner.errorCode }),
      actualTargetJson: owner.actualTargetJson,
      ...(built.adoption && { adoption: built.adoption }),
    }, at);
  }
}

export function markDelegationConsumed(tx: WriteTxDb, key: DelegationResultMeta, runId: string, at: string) {
  const consumer = tx.select().from(runs).where(and(eq(runs.id, runId), eq(runs.status, "succeeded"))).get();
  if (!consumer) return false;
  const updated = tx.update(delegations).set({ consumedAt: at, consumedByRunId: runId })
    .where(and(matches(key), eq(delegations.parentThreadId, consumer.threadId),
      isNotNull(delegations.readAt), eq(delegations.readByRunId, runId), isNull(delegations.consumedAt))).returning().get();
  if (!updated) return false;
  recordResultAction(tx, updated, "consume", runId, at);
  withdraw(tx, updated, at, "consumed");
  publishDelegationEvent(tx, updated, at);
  return true;
}

function allocateShortHandle(tx: SqliteDb, parentThreadId: string): string {
  const existing = tx.select({ handle: delegations.shortHandle }).from(delegations)
    .where(eq(delegations.parentThreadId, parentThreadId)).all();
  const used = new Set(existing.map(row => row.handle));
  let n = existing.length + 1;
  while (used.has(`d${n}`)) n += 1;
  return `d${n}`;
}

export function recordFollowUp(tx: WriteTxDb, input: {
  parentThreadId: string; parentRunId: string;
  childThreadId: string; inputId: string; runId: string | null; payloadHash: string;
  runtimeMode: AdmitDelegationInput["firstContext"]["policy"]["runtimeMode"];
  selection: AdmitDelegationInput["requestedTarget"]; agentFollowUp?: boolean; at: string;
}) {
  const { parentThreadId, parentRunId, childThreadId, inputId, at } = input;
  const parent = tx.select().from(threads).where(and(eq(threads.id, parentThreadId),
    isNull(threads.archivedAt), isNull(threads.parentThreadId), eq(threads.readOnly, false))).get();
  const source = tx.select().from(runs).where(and(eq(runs.id, parentRunId), eq(runs.threadId, parentThreadId))).get();
  if (!parent || !source)
    throw new DelegationAdmissionError("caller_not_authorized");
  const child = tx.select().from(threads).where(eq(threads.id, childThreadId)).get();
  if (!child || child.parentThreadId !== parentThreadId || !child.readOnly)
    throw new RuntimeError("Thread:NotFound");
  if (child.archivedAt !== null)
    throw new RuntimeError("Thread:Archived");
  const existing = tx.select({
    status: delegations.status,
    cancelRequestedAt: delegations.cancelRequestedAt,
    followUpInputId: delegations.followUpInputId,
    role: delegations.role,
    title: delegations.title,
  }).from(delegations)
    .where(and(eq(delegations.parentThreadId, parentThreadId), eq(delegations.childThreadId, childThreadId)))
    .orderBy(asc(delegations.createdAt), asc(delegations.id))
    .all();
  if (!existing.length || isMemberCancelled(existing))
    throw new RuntimeError("Thread:ReadOnly");
  const inheritedRole = [...existing].reverse().find(item => item.role?.trim())?.role ?? undefined;
  const inheritedTitle = [...existing].reverse().find(item => item.title?.trim())?.title ?? undefined;
  const parentPolicy = continuationContext(source.firstContextJson, source.continuationRuntimeMode).policy;
  const authority = readMemberFollowUpAuthority(tx, childThreadId);
  if (authority?.originalIdentityUnknown || (authority && isRuntimeModeAbove(input.runtimeMode, memberFollowUpCeiling(authority))) ||
    isRuntimeModeAbove(input.runtimeMode, parentPolicy.runtimeMode) ||
    isRuntimeModeAbove(input.runtimeMode, parentPolicy.maxRuntimeMode) ||
    isRuntimeModeAbove(input.runtimeMode, managedChild(tx, childThreadId)?.presetRuntimeMode) ||
    (readWorkspaceBinding(tx, normalizeThreadBinding(child)).slot?.readonly && input.runtimeMode !== "read-only"))
    throw new DelegationAdmissionError("scope_not_enforceable");
  const inputRow = tx.select({ prompt: threadInputs.prompt, fragments: threadInputs.promptFragmentsJson }).from(threadInputs).where(eq(threadInputs.id, inputId)).get();
  const childCwd = input.runId
    ? tx.select({ firstContextJson: runs.firstContextJson }).from(runs).where(eq(runs.id, input.runId)).get()?.firstContextJson.policy.cwd
    : tx.select({ firstContextJson: runs.firstContextJson }).from(runs).where(eq(runs.threadId, childThreadId)).orderBy(desc(runs.createdAt)).get()?.firstContextJson.policy.cwd;
  const followUpCwd = childCwd ?? "";
  const followUpSkills = extractSkillMentions(skillMentionText(inputRow?.prompt ?? "", inputRow?.fragments)).map(name => ({ name, source: "prompt" as const }));
  const row = tx.insert(delegations).values({
    historyVersion: 1,
    runtimeMode: input.runtimeMode,
    id: randomUUID(), parentThreadId, parentRunId, childThreadId, depth: 1,
    ...(inheritedRole && { role: inheritedRole }),
    ...(inheritedTitle && { title: inheritedTitle }),
    requestKey: "follow-up:" + inputId, payloadHash: input.payloadHash,
    followUpInputId: inputId, boundRunId: input.runId, shortHandle: allocateShortHandle(tx, parentThreadId),
    status: "queued", requestedTargetJson: JSON.stringify(input.selection),
    adoptionSnapshotJson: {
      requestedTarget: input.selection,
      requestedRuntimeMode: input.runtimeMode,
      ...(followUpSkills.length && { selectedSkills: followUpSkills }),
      cwd: followUpCwd,
    },
    createdAt: at, updatedAt: at,
  }).returning().get()!;
  if (input.agentFollowUp) {
    audit(tx, { delegationId: row.id, boundRunId: row.boundRunId!, boundAttemptId: row.boundAttemptId }, "agent_follow_up", at, { inputId });
  }
  publishDelegationEvent(tx, row, at);
}

export function cancelPendingFollowUp(tx: WriteTxDb, inputId: string, at: string) {
  const row = tx.update(delegations).set({ status: "cancelled", settledAt: at, updatedAt: at })
    .where(and(eq(delegations.followUpInputId, inputId), isNull(delegations.boundRunId), active)).returning().get();
  if (row) publishDelegationEvent(tx, row, at);
}

function cancelTask(tx: WriteTxDb, id: string, at: string) {
  const row = tx.update(delegations).set({ status: "cancelled", cancelRequestedAt: at,
    cleanupState: "pending", settledAt: at, updatedAt: at }).where(and(eq(delegations.id, id), active)).returning().get();
  if (!row) {
    const current = tx.select().from(delegations).where(eq(delegations.id, id)).get();
    if (!current) return null;
    withdraw(tx, current, at, "cancelled");
    if (current.status !== "cancelled" && current.boundRunId) audit(tx, binding(current), "late_cancel", at, {});
    return enrichDelegationRecord(tx, current);
  }
  withdraw(tx, row, at, "cancelled");
  if (row.boundRunId) withdrawRestart(tx, row.childThreadId, row.boundRunId, at);
  const inputId = row.boundRunId
    ? tx.select().from(runs).where(eq(runs.id, row.boundRunId)).get()?.inputId : row.followUpInputId;
  if (inputId) {
    tx.update(threadInputs).set({ status: "cancelled", updatedAt: at })
      .where(and(eq(threadInputs.id, inputId), eq(threadInputs.status, "queued"))).run();
    if (!tx.select({ id: threadInputs.id }).from(threadInputs)
      .where(and(eq(threadInputs.threadId, row.childThreadId), eq(threadInputs.status, "queued"))).get()) {
      tx.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at })
        .where(and(eq(threads.id, row.childThreadId), eq(threads.queueState, "paused"))).run();
    }
  }
  if (!row.boundRunId) {
    row.cleanupState = "done";
    tx.update(delegations).set({ cleanupState: "done", actualTargetJson: null }).where(eq(delegations.id, id)).run();
    row.actualTargetJson = null;
  } else {
    const run = tx.select().from(runs).where(eq(runs.id, row.boundRunId)).get();
    if (run) {
      const built = buildRunAdoptionAndReceipt(tx, run, "cancelled", undefined, { boundAttemptId: row.boundAttemptId });
      const attemptRow = row.boundAttemptId
        ? tx.select({ dispatchKind: attempts.dispatchKind, providerTurnId: attempts.providerTurnId })
          .from(attempts).where(and(eq(attempts.id, row.boundAttemptId), eq(attempts.runId, row.boundRunId))).get()
        : undefined;
      const confirmed = attemptRow !== undefined && isAttemptRowConfirmed(attemptRow);
      const nextActualTargetJson = confirmed ? JSON.stringify(run.firstContextJson.selection) : null;
      const presetSource = built.adoption?.presetSource ?? row.presetSourceJson;
      if (row.actualTargetJson !== nextActualTargetJson || built.adoption) {
        tx.update(delegations).set({
          actualTargetJson: nextActualTargetJson,
          ...(built.adoption && {
            adoptionSettledJson: built.adoption,
            ...(presetSource && { presetSourceJson: presetSource }),
          }),
        }).where(eq(delegations.id, id)).run();
        row.actualTargetJson = nextActualTargetJson;
        if (built.adoption) {
          row.adoptionSettledJson = built.adoption;
          if (presetSource) row.presetSourceJson = presetSource;
        }
      }
    }
  }
  publishDelegationEvent(tx, row, at);
  return enrichDelegationRecord(tx, row);
}

export function activeCaller(db: SqliteDb, threadId: string, sessionId: string, instanceId: string) {
  return db.select({ attemptId: attempts.id, inputId: runs.inputId, runId: runs.id, context: runs.firstContextJson }).from(runs)
    .innerJoin(attempts, eq(attempts.runId, runs.id))
    .where(and(eq(runs.threadId, threadId), eq(runs.status, "running"),
      eq(attempts.providerSessionId, sessionId), eq(attempts.instanceId, instanceId),
      eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.lostAt),
      isNull(attempts.cancelRequestedAt), isNull(attempts.nativeOutcome))).get();
}

export function createDelegationStore(db: SqliteDb) {
  return {
    managedChild: (id: string) => managedChild(db, id),
    readMemberFollowUpAuthority: (id: string) => withReadTx(db.$client, () => readMemberFollowUpAuthority(db, id)),
    rootCollaborationEnabled(threadId: string) {
      return db.select({ enabled: threads.collaborationEnabled }).from(threads).where(and(eq(threads.id, threadId),
        isNull(threads.parentThreadId), eq(threads.readOnly, false), isNull(threads.archivedAt))).get()?.enabled;
    },
    activeCaller: (threadId: string, sessionId: string, instanceId: string) => activeCaller(db, threadId, sessionId, instanceId),
    markBlocked: (runId: string, at: string) => withWriteTx(db, tx => setDelegationBlocked(tx, runId, true, at)),
    clearBlocked: (runId: string, at: string) => withWriteTx(db, tx => setDelegationBlocked(tx, runId, false, at)),
    settleDelegationCas: (key: DelegationResultMeta, result: Settlement, at: string) =>
      withWriteTx(db, tx => settleDelegationCas(tx, key, result, at)),

    cancelDelegationCas: (id: string, at: string) => withWriteTx(db, tx => cancelTask(tx, id, at)),

    cancelForThread: (threadId: string, at: string, deleting: boolean) => withWriteTx(db, tx => {
      const tasks = tx.select().from(delegations).where(or(eq(delegations.parentThreadId, threadId),
        eq(delegations.childThreadId, threadId))).all();
      const pending: DelegationRecord[] = [];
      for (const task of tasks) {
        if (deleting) withdraw(tx, task, at);
        const child = task.settledAt ? toRecord(task) : cancelTask(tx, task.id, at);
        if (child?.cleanupState === "pending") pending.push(child);
      }
      return pending;
    }),

    pendingCleanup: () => db.select({ row: delegations, context: runs.firstContextJson }).from(delegations)
      .innerJoin(runs, eq(runs.id, delegations.boundRunId)).where(eq(delegations.cleanupState, "pending")).all()
      .map(({ row, context }) => ({ delegation: toRecord(row), cwd: context.policy.cwd })),

    finishCleanup: (id: string, at: string) => withWriteTx(db, tx => {
      const row = tx.update(delegations).set({ cleanupState: "done", updatedAt: at })
        .where(and(eq(delegations.id, id), eq(delegations.cleanupState, "pending"))).returning().get();
      if (!row?.boundRunId) return;
      const lost = tx.update(attempts).set({ lostAt: at, lossReason: "streamLost" })
        .where(and(eq(attempts.runId, row.boundRunId), eq(attempts.dispatchKind, "possiblyDelivered"),
          isNull(attempts.nativeOutcome), isNull(attempts.lostAt))).returning().all();
      for (const attempt of lost) appendThreadEvent(tx, row.childThreadId,
        { kind: "attemptUpdated", attempt: rowToAttempt(attempt) }, at);
      const run = tx.update(runs).set({ status: "cancelled", finishedAt: at, awaitingRequest: false })
        .where(and(eq(runs.id, row.boundRunId), inArray(runs.status, ["queued", "running"]))).returning().get();
      if (run) appendThreadEvent(tx, run.threadId, { kind: "runUpdated", run: {
        id: run.id, inputId: run.inputId, threadId: run.threadId, firstContext: run.firstContextJson,
        createdAt: run.createdAt, ...(run.startedAt && { startedAt: run.startedAt }), status: "cancelled", finishedAt: at,
      } }, at);
      settleSteeredFollowUps(tx, row.boundRunId, at);
    }),

    recoverDelegations: (at: string) => withWriteTx(db, tx => {
      for (const row of tx.select().from(delegations).where(active).all()) {
        if (!row.boundRunId) continue;
        if (row.status === "awaiting_restart_continuation" && tx.select().from(threadInputs)
          .where(and(eq(threadInputs.threadId, row.childThreadId), eq(threadInputs.sourceKind, "continuation"),
            eq(threadInputs.status, "queued"),
            sql`json_extract(${threadInputs.continuationJson}, '$.kind') = 'restart_auto'`,
            sql`json_extract(${threadInputs.continuationJson}, '$.sourceRunId') = ${row.boundRunId}`)).get()) continue;
        const run = tx.select().from(runs).where(eq(runs.id, row.boundRunId)).get();
        // Execution recovery leaves only proven undelivered Runs queued.
        if (row.status === "queued" && run?.status === "queued" && !row.boundAttemptId && !row.cancelRequestedAt) continue;
        const built = run
          ? buildRunAdoptionAndReceipt(tx, run, "cancelled", undefined, { boundAttemptId: row.boundAttemptId })
          : undefined;
        const attemptRow = row.boundAttemptId
          ? tx.select({ dispatchKind: attempts.dispatchKind, providerTurnId: attempts.providerTurnId })
            .from(attempts).where(and(eq(attempts.id, row.boundAttemptId), eq(attempts.runId, row.boundRunId))).get()
          : undefined;
        const confirmed = attemptRow !== undefined && isAttemptRowConfirmed(attemptRow);
        settleDelegationCas(tx, binding(row), {
          status: "interrupted",
          errorCode: "hostRestart",
          actualTargetJson: confirmed && run ? JSON.stringify(run.firstContextJson.selection) : null,
          ...(built?.adoption && { adoption: built.adoption }),
        }, at);
        settleSteeredFollowUps(tx, row.boundRunId, at);
      }
      // Settle delivered steer follow-ups whose original target Run already terminated on host restart
      // (e.g. when the owner delegation entered awaiting_restart_continuation or pending cleanup).
      const orphanSteers = tx.select({ task: delegations, input: threadInputs }).from(delegations)
        .innerJoin(threadInputs, eq(threadInputs.id, delegations.followUpInputId))
        .where(and(eq(delegations.status, "running"), isNull(delegations.boundRunId),
          eq(threadInputs.deliveryMode, "steer"))).all();
      for (const { task, input } of orphanSteers) {
        if (!input.targetRunId) continue;
        const target = tx.select().from(runs).where(eq(runs.id, input.targetRunId)).get();
        if (!target?.finishedAt) continue;
        const run = tx.insert(runs).values({ ...target, id: randomUUID(), inputId: input.id,
          createdAt: input.createdAt, startedAt: input.createdAt, resultJson: null }).returning().get()!;
        appendThreadEvent(tx, run.threadId, { kind: "runUpdated", run: toRun(run) }, at);
        tx.update(delegations).set({ boundRunId: run.id, actualTargetJson: null }).where(eq(delegations.id, task.id)).run();
        const built = buildRunAdoptionAndReceipt(tx, run, "cancelled", undefined, { boundAttemptId: null });
        settleDelegationCas(tx, { delegationId: task.id, boundRunId: run.id, boundAttemptId: null }, {
          status: "interrupted",
          errorCode: "hostRestart",
          actualTargetJson: null,
          ...(built.adoption && { adoption: built.adoption }),
        }, at);
      }
      for (const row of tx.select().from(delegations).where(and(
        isNull(delegations.notifiedInputId),
        isNull(delegations.consumedAt),
        inArray(delegations.status, ["completed", "failed", "child_exited", "interrupted"]),
      )).all()) notify(tx, row, at);
    }),

    activePolicyForRun(runId: string) {
      const parent = alias(runs, "parent_run");
      const row = db.select({ parent: parent.firstContextJson, mode: parent.continuationRuntimeMode, childId: delegations.childThreadId }).from(delegations)
        .innerJoin(parent, eq(parent.id, delegations.parentRunId))
        .where(and(eq(delegations.boundRunId, runId), active)).get();
      if (!row) return undefined;
      const { runtimeMode, maxRuntimeMode } = continuationContext(row.parent, row.mode).policy;
      const authority = readMemberFollowUpAuthority(db, row.childId);
      const ceiling = runtimeCeiling(maxRuntimeMode, authority && memberFollowUpCeiling(authority));
      return { parentRuntimeMode: runtimeMode, ...(ceiling && { parentMaxRuntimeMode: ceiling }) };
    },

    getAdoptionSnapshot(runId: string, inputId: string) {
      return withReadTx(db.$client, () => readDelegationAdoptionSnapshot(db, runId, inputId));
    },

    readDelegationResult: (key: DelegationResultMeta, at: string, runId: string, parentAttemptId?: string, readKey?: string) => withWriteTx(db, tx => {
      const row = tx.select().from(delegations).where(matches(key)).get();
      if (!row?.settledAt || tx.select().from(conversationDeletions)
        .where(inArray(conversationDeletions.threadId, [row.parentThreadId, row.childThreadId])).get()) return null;
      const reader = tx.select().from(runs).where(and(eq(runs.id, runId),
        eq(runs.threadId, row.parentThreadId), eq(runs.status, "running"))).get();
      if (!reader) return null;
      recordResultAction(tx, row, "read", runId, at, parentAttemptId, readKey);
      if (row.consumedAt || row.readByRunId === runId) return enrichDelegationRecord(tx, row);
      const updated = tx.update(delegations).set({ readAt: row.readAt ?? at, readByRunId: runId })
        .where(matches(key)).returning().get()!;
      publishDelegationEvent(tx, updated, at);
      return enrichDelegationRecord(tx, updated);
    }),

    markDelegationConsumed: (key: DelegationResultMeta, runId: string, at: string) =>
      withWriteTx(db, tx => markDelegationConsumed(tx, key, runId, at)),

    admit(input: AdmitDelegationInput): AdmitDelegationResult {
      const { runtimeMode } = input.firstContext.policy;
      const maxSlots = input.maxActiveSlots ?? DEFAULT_DELEGATION_MAX_ACTIVE_SLOTS;
      if (!Number.isInteger(maxSlots) || maxSlots < 1) {
        throw new RangeError("maxActiveSlots must be a positive integer");
      }

      return withWriteTx(db, tx => {
        const parent = tx.select().from(threads).where(eq(threads.id, input.parentThreadId)).get();
        if (!parent) throw new DelegationAdmissionError("parent_thread_not_found");
        if (parent.archivedAt !== null) {
          throw new DelegationAdmissionError("caller_not_authorized", "Archived thread cannot delegate");
        }
        // M1.7 enforces max_depth = 1: child / read-only threads can never spawn sub-delegations.
        if (parent.parentThreadId !== null || parent.readOnly) {
          throw new DelegationAdmissionError("slot_or_depth_limit", "Delegation max_depth = 1 exceeded");
        }

        const parentRun = tx.select({ context: runs.firstContextJson, mode: runs.continuationRuntimeMode }).from(runs)
          .where(and(eq(runs.id, input.parentRunId), eq(runs.threadId, input.parentThreadId))).get();
        if (!parentRun) throw new DelegationAdmissionError("parent_run_not_found");

        const parentPolicy = continuationContext(parentRun.context, parentRun.mode).policy;
        const slot = readWorkspaceBinding(tx, normalizeThreadBinding(parentRun.context)).slot;
        if ((slot?.readonly && runtimeMode !== "read-only") || isRuntimeModeAbove(runtimeMode, input.presetSource?.runtimeMode))
          throw new DelegationAdmissionError("scope_not_enforceable");
        if (isRuntimeModeAbove(runtimeMode, parentPolicy.runtimeMode) ||
          isRuntimeModeAbove(runtimeMode, parentPolicy.maxRuntimeMode) ||
          input.firstContext.projectId !== parentRun.context.projectId ||
          (!input.isolated && (input.firstContext.policy.cwd !== parentRun.context.policy.cwd ||
            input.firstContext.worktreeId !== parentRun.context.worktreeId)))
          throw new DelegationAdmissionError("scope_not_enforceable");

        const existing = findRequest(tx, input.parentThreadId, input.requestKey);
        if (existing) {
          if (existing.payloadHash !== input.payloadHash) {
            throw new DelegationAdmissionError("request_key_conflict", "Request key reused with different payload");
          }
          return { kind: "replayed", delegation: enrichDelegationRecord(tx, existing) } as const;
        }

        if (input.presetSource && !isCurrentPresetVersion(tx, input.presetSource))
          throw new DelegationAdmissionError("scope_not_enforceable", "Preset changed before admission");

        const activeCount = tx.select({ value: count() }).from(delegations)
          .where(and(
            eq(delegations.parentThreadId, input.parentThreadId),
            inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]),
          )).get()?.value ?? 0;
        if (activeCount >= maxSlots) {
          throw new DelegationAdmissionError("slot_or_depth_limit", `Active delegation slot limit (${maxSlots}) reached`);
        }

        const shortHandle = allocateShortHandle(tx, input.parentThreadId);
        const delegationId = randomUUID();
        const childThreadId = randomUUID();
        const inputId = randomUUID();
        const boundRunId = randomUUID();
        const binding = normalizeThreadBinding(input.firstContext);
        if (input.isolated) {
          const { projectId, worktreeId, checkout, policy } = input.firstContext;
          if (!projectId || !worktreeId || !checkout?.head || checkout.root !== policy.cwd ||
              policy.cwd === parentRun.context.policy.cwd) throw new DelegationAdmissionError("scope_not_enforceable");
          tx.insert(worktreeSlots).values({ id: worktreeId, projectId, checkoutPath: checkout.root, readonly: false }).run();
        }
        const childThreadRow = {
          id: childThreadId,
          projectId: binding.projectId,
          worktreeId: binding.worktreeId,
          parentThreadId: input.parentThreadId,
          readOnly: true, collaborationEnabled: false,
          title: input.title?.trim() || deriveThreadTitle(input.prompt),
          queueState: "active" as const,
          queuePauseReason: null,
          archivedAt: null,
          settledAt: null,
          createdAt: input.at,
          updatedAt: input.at,
        };
        tx.insert(threads).values(childThreadRow).run();

        tx.insert(threadInputs).values({
          id: inputId,
          threadId: childThreadId,
          sourceKind: "user",
          continuationJson: null,
          delegationId: null,
          delegationMetaJson: null,
          deliveryMode: "queue",
          status: "queued",
          position: 0,
          prompt: input.prompt,
          selectionJson: input.firstContext.selection,
          policyJson: {
            runtimeMode: input.firstContext.policy.runtimeMode,
            interactionMode: input.firstContext.policy.interactionMode,
          },
          referencesJson: undefined,
          attachmentsJson: [],
          expectedBindingJson: binding,
          createdAt: input.at,
          updatedAt: input.at,
        }).run();

        const run: Run = {
          id: boundRunId,
          inputId,
          threadId: childThreadId,
          status: "queued",
          firstContext: input.firstContext,
          createdAt: input.at,
        };
        tx.insert(runs).values({
          id: run.id,
          inputId: run.inputId,
          threadId: run.threadId,
          status: run.status,
          firstContextJson: input.firstContext,
          createdAt: run.createdAt,
        }).run();

        const requestedRuntimeMode = input.requestedRuntimeMode ?? runtimeMode;
        const selectedSkills = input.selectedSkills?.map(skill => ({ ...skill }));
        const refs = input.refs?.length ? [...input.refs] : undefined;
        const adoptionSnapshot = {
          requestedTarget: input.requestedTarget,
          requestedRuntimeMode,
          ...(input.presetSource && { presetSource: input.presetSource }),
          ...(input.presetPrompt !== undefined && { presetPrompt: input.presetPrompt }),
          ...(selectedSkills?.length && { selectedSkills }),
          ...(refs && { refs }),
          cwd: input.firstContext.policy.cwd,
          ...(input.reselectionReason && { reselectionReason: input.reselectionReason }),
        };

        const inserted = tx.insert(delegations).values({
          historyVersion: 1,
          id: delegationId, runtimeMode,
          parentThreadId: input.parentThreadId,
          parentRunId: input.parentRunId,
          shortHandle,
          requestKey: input.requestKey,
          payloadHash: input.payloadHash,
          depth: 1,
          role: input.role, title: input.title,
          requestedTargetJson: JSON.stringify(input.requestedTarget),
          actualTargetJson: null,
          presetSourceJson: input.presetSource ?? null,
          adoptionSnapshotJson: adoptionSnapshot,
          adoptionSettledJson: null,
          childThreadId,
          boundRunId,
          boundAttemptId: null,
          status: "queued",
          resultBody: null, readByRunId: null,
          resultRefJson: null,
          errorCode: null,
          errorMessage: null,
          cancelRequestedAt: null,
          cleanupState: "none",
          notifiedInputId: null,
          readAt: null,
          consumedByRunId: null,
          consumedAt: null,
          createdAt: input.at,
          updatedAt: input.at,
          settledAt: null,
        }).returning().get()!;

        appendThreadEvent(tx, childThreadId, { kind: "threadUpdated", thread: threadSummary(tx, childThreadRow) }, input.at);
        appendThreadEvent(tx, childThreadId, { kind: "runUpdated", run }, input.at);
        publishDelegationEvent(tx, inserted, input.at);

        return { kind: "admitted", delegation: enrichDelegationRecord(tx, inserted) } as const;
      }, { source: "host", stage: "admit_delegation_tx" });
    },

    readHistory: (id: string) => readDelegationHistory(db, id),

    getById(id: string): DelegationRecord | null {
      return withReadTx(db.$client, () => {
        const row = db.select().from(delegations).where(eq(delegations.id, id)).get();
        return row ? enrichDelegationRecord(db, row) : null;
      });
    },

    getByHandle(parentThreadId: string, shortHandle: string): DelegationRecord | null {
      return withReadTx(db.$client, () => {
        const row = db.select().from(delegations)
          .where(and(eq(delegations.parentThreadId, parentThreadId), eq(delegations.shortHandle, shortHandle)))
          .get();
        return row ? enrichDelegationRecord(db, row) : null;
      });
    },

    getByRequestKey(parentThreadId: string, requestKey: string, filters?: DelegationFilters): DelegationRecord | null {
      return withReadTx(db.$client, () => {
        const row = findRequest(db, parentThreadId, requestKey);
        if (!row || (filters && !matchesDelegation({ ...row, handle: row.shortHandle }, filters))) return null;
        return enrichDelegationRecord(db, row);
      });
    },

    ownsChild(parentThreadId: string, childThreadId: string): boolean {
      return !!db.select({ id: delegations.id }).from(delegations)
        .where(and(eq(delegations.parentThreadId, parentThreadId), eq(delegations.childThreadId, childThreadId))).get();
    },

    listByParent(parentThreadId: string, childThreadId?: string): DelegationRecord[] {
      return withReadTx(db.$client, () =>
        enrichDelegationRecords(
          db,
          db.select().from(delegations)
            .where(and(eq(delegations.parentThreadId, parentThreadId),
              childThreadId === undefined ? undefined : eq(delegations.childThreadId, childThreadId)))
            .orderBy(desc(delegations.createdAt), desc(delegations.id))
            .all(),
        ),
      );
    },

    listActiveCountsByParents(parentThreadIds: readonly string[]): Map<string, ActiveDelegationCounts> {
      const result = new Map<string, ActiveDelegationCounts>();
      if (!parentThreadIds.length) return result;
      const uniqueIds = [...new Set(parentThreadIds)];
      const stmts = getActiveCountsStmts(db.$client);
      const rows = (uniqueIds.length === 1
        ? stmts.single.all(uniqueIds[0]!)
        : stmts.batch.all(JSON.stringify(uniqueIds))) as unknown as RawActiveDelegationCountRow[];
      if (!rows.length) return result;
      const grouped = new Map<string, {
        activeChildIds: Set<string>;
        blockedAttempts: { childThreadId: string; boundAttemptId: string }[];
      }>();
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        let bucket = grouped.get(row.parentThreadId);
        if (!bucket) {
          bucket = { activeChildIds: new Set(), blockedAttempts: [] };
          grouped.set(row.parentThreadId, bucket);
        }
        bucket.activeChildIds.add(row.childThreadId);
        if (row.status === "blocked" && row.boundAttemptId !== null) {
          // Match baseline/detail pending request summation per delegation row (exclude only stale attempts and deletions).
          bucket.blockedAttempts.push({ childThreadId: row.childThreadId, boundAttemptId: row.boundAttemptId });
        }
      }
      for (const [parentId, bucket] of grouped) {
        result.set(parentId, {
          activeDelegationCount: bucket.activeChildIds.size,
          blockedAttempts: bucket.blockedAttempts,
        });
      }
      return result;
    },

    countActiveByParent(parentThreadId: string): number {
      return withReadTx(db.$client, () =>
        db.select({ value: count() }).from(delegations)
          .where(and(
            eq(delegations.parentThreadId, parentThreadId),
            inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]),
          )).get()?.value ?? 0,
      );
    },

    hasPendingWork(threadId: string): boolean {
      return !!db.select({ id: runs.id }).from(runs).where(and(eq(runs.threadId, threadId),
        inArray(runs.status, ["queued", "running"]))).get() ||
        !!db.select({ id: threadInputs.id }).from(threadInputs).where(and(eq(threadInputs.threadId, threadId),
          eq(threadInputs.status, "queued"))).get() ||
        !!db.select({ id: delegations.id }).from(delegations).where(and(active,
          eq(delegations.childThreadId, threadId))).get() || this.hasActiveDelegations(threadId);
    },

    hasActiveDelegations(parentThreadId: string): boolean {
      return this.countActiveByParent(parentThreadId) > 0;
    },

    projectMembers(query: MemberDirectoryQuery, currentParentRunId?: string) {
      return readMemberDirectoryProjection(db, query, currentParentRunId);
    },

    projectMemberAccess(query: MemberDirectoryQuery) {
      return readMemberAccessDirectory(db, query);
    },

    steerExecutionRunId(row: DelegationRecord) {
      const id = db.$client.prepare(`SELECT (${steerExecution}) execution FROM delegations d
        WHERE d.id=? AND d.parent_thread_id=? AND d.child_thread_id=?
          AND d.bound_run_id=? AND d.bound_attempt_id=?`)
        .get(row.id, row.parentThreadId, row.childThreadId, row.boundRunId, row.boundAttemptId)?.execution;
      return typeof id === "string" ? id : undefined;
    },

    projectMemberDetail(parentThreadId: string, childThreadId: string, currentParentRunId?: string) {
      return readMemberDetailProjection(db, parentThreadId, childThreadId, currentParentRunId);
    },

    memberReuse(parentThreadId: string, childThreadId: string) {
      return withReadTx(db.$client, () => readMemberCanFollowUpTx(db, parentThreadId, childThreadId));
    },

    recordRejection(
      parentThreadId: string,
      parentRunId: string,
      target: AdmitDelegationInput["requestedTarget"],
      errorCode: string,
      errorMessage: string | undefined,
      at: string,
      request?: { requestKey: string; presetId?: string },
    ) {
      withWriteTx(db, tx => {
        if (!tx.select({ id: threads.id }).from(threads).where(eq(threads.id, parentThreadId)).get()) return;
        appendThreadEvent(tx, parentThreadId, {
          kind: "systemMarkerRecorded",
          marker: {
            markerKind: "delegation_rejected",
            parentRunId,
            ...request,
            target,
            errorCode,
            ...(errorMessage ? { errorMessage } : {}),
          },
        }, at);
      });
    },

    claimInterrupt(scope: string, requestKey: string, childThreadId: string, payload: string, allowNew: boolean) {
      return withWriteTx(db, tx => claimRecovery<InterruptDelegationResult>(
        tx, scope, requestKey, childThreadId, payload, allowNew, () => {
          // Legacy audit did not bind the caller and full request before invoking the executor.
          const prior = tx.select({ id: delegationAuditEvents.id }).from(delegationAuditEvents).where(and(
            eq(delegationAuditEvents.eventKind, "run_interrupt"),
            sql`json_extract(${delegationAuditEvents.payloadJson}, '$.requestKey') = ${requestKey}`,
            sql`json_extract(${delegationAuditEvents.payloadJson}, '$.receiptScope') IS NULL`,
          )).get();
          if (prior) return { kind: "unavailable" };
        }));
    },

    recordInterruptReceipt(result: InterruptDelegationResult, at: string, reason?: string, scope?: string) {
      withWriteTx(db, tx => {
        if (!tx.select({ id: delegations.id }).from(delegations).where(eq(delegations.id, result.delegationId)).get()) return;
        if (scope && result.requestKey) {
          const commandId = recoveryKeyId(result.requestKey);
          if (commandId === null) throw new Error("Invalid interrupt receipt key");
          settleRecovery(tx, scope, commandId, result);
        }
        tx.insert(delegationAuditEvents).values({
          id: randomUUID(),
          delegationId: result.delegationId,
          eventKind: "run_interrupt",
          runId: result.expectedRunId,
          attemptId: null,
          payloadJson: JSON.stringify({
            ...(result.requestKey && { requestKey: result.requestKey }),
            ...(scope && { receiptScope: scope }),
            ...(reason && { reason }),
            receipt: result,
          }),
          createdAt: at,
        }).run();
      });
    },

    recordResultDisposition(
      delegationId: string,
      input: RecordDelegationDispositionBody,
      at: string,
      recordedByRunId?: string,
    ): DelegationResultDispositionRecord | null {
      return withWriteTx(db, tx => {
        const row = tx.select().from(delegations).where(eq(delegations.id, delegationId)).get();
        if (!row) return null;
        if (input.disposition === "adopted") {
          if (row.settledAt === null || row.status !== "completed" || row.boundRunId === null) {
            throw new RuntimeError(
              "Runtime:PolicyNotAllowed",
              `委派 ${row.shortHandle} 尚未完成（当前状态 ${row.status}），不可标记为已采用。`,
            );
          }
        } else if (input.disposition === "rejected" && row.settledAt === null) {
          throw new RuntimeError(
            "Runtime:PolicyNotAllowed",
            `委派 ${row.shortHandle} 尚未结算，不可标记为已否决。`,
          );
        }
        const record: DelegationResultDispositionRecord = {
          disposition: input.disposition,
          ...(input.note && { note: input.note }),
          recordedAt: at,
          ...(recordedByRunId && { recordedByRunId }),
        };
        tx.insert(delegationAuditEvents).values({
          id: randomUUID(),
          delegationId: row.id,
          eventKind: "result_disposition",
          runId: recordedByRunId ?? row.boundRunId,
          attemptId: row.boundAttemptId,
          payloadJson: JSON.stringify(record),
          createdAt: at,
        }).run();
        publishDelegationEvent(tx, row, at);
        return record;
      });
    },

    listRegisteredDeliverables(delegationId: string, boundRunId: string): DelegationDeliverable[] {
      return withReadTx(db.$client, () => {
        const row = db.select().from(delegations).where(eq(delegations.id, delegationId)).get();
        if (!row) return [];
        const events = db.select({
          payloadJson: delegationAuditEvents.payloadJson,
          attemptId: delegationAuditEvents.attemptId,
          createdAt: delegationAuditEvents.createdAt,
        }).from(delegationAuditEvents)
          .where(and(
            eq(delegationAuditEvents.delegationId, delegationId),
            eq(delegationAuditEvents.eventKind, "deliverable_registered"),
            eq(delegationAuditEvents.runId, boundRunId),
          ))
          .orderBy(asc(delegationAuditEvents.createdAt), sql`${delegationAuditEvents}.rowid`)
          .all();
        return buildRegisteredDeliverables(row, events, boundRunId);
      });
    },

    registerDeliverables(
      delegationId: string,
      input: {
        readonly requestKey: string;
        readonly boundRunId: string;
        readonly items: readonly { readonly kind: "file" | "pr_link"; readonly ref: string }[];
      },
      at: string,
    ): DelegationDeliverable[] | null {
      return withWriteTx(db, tx => {
        const row = tx.select().from(delegations).where(eq(delegations.id, delegationId)).get();
        if (!row) return null;
        if (row.boundRunId !== input.boundRunId) {
          throw new RuntimeError("Runtime:QueueConflict", "boundRunId 与当前委派运行不匹配");
        }
        if (row.status === "cancelled") {
          throw new RuntimeError("Runtime:PolicyNotAllowed", "已取消的委派不可登记产出");
        }
        const payloadHash = createHash("sha256")
          .update(JSON.stringify({ boundRunId: input.boundRunId, items: input.items }))
          .digest("hex");
        const existingEvents = tx.select({
          payloadJson: delegationAuditEvents.payloadJson,
          attemptId: delegationAuditEvents.attemptId,
          createdAt: delegationAuditEvents.createdAt,
        }).from(delegationAuditEvents)
          .where(and(
            eq(delegationAuditEvents.delegationId, row.id),
            eq(delegationAuditEvents.eventKind, "deliverable_registered"),
            eq(delegationAuditEvents.runId, input.boundRunId),
          ))
          .orderBy(asc(delegationAuditEvents.createdAt), sql`${delegationAuditEvents}.rowid`)
          .all();
        for (const event of existingEvents) {
          try {
            const parsed = JSON.parse(event.payloadJson) as {
              requestKey?: unknown;
              payloadHash?: unknown;
            };
            if (parsed.requestKey === input.requestKey) {
              if (parsed.payloadHash !== payloadHash) {
                throw new DelegationAdmissionError("request_key_conflict", "Request key reused with different deliverables payload");
              }
              return buildRegisteredDeliverables(row, existingEvents, input.boundRunId);
            }
          } catch (error) {
            if (error instanceof DelegationAdmissionError) throw error;
          }
        }
        const newEvent = {
          payloadJson: JSON.stringify({
            requestKey: input.requestKey,
            boundRunId: input.boundRunId,
            payloadHash,
            items: input.items,
            registeredAt: at,
          }),
          attemptId: row.boundAttemptId,
          createdAt: at,
        };
        tx.insert(delegationAuditEvents).values({
          id: randomUUID(),
          delegationId: row.id,
          eventKind: "deliverable_registered",
          runId: input.boundRunId,
          attemptId: row.boundAttemptId,
          payloadJson: newEvent.payloadJson,
          createdAt: at,
        }).run();
        const updated = tx.update(delegations).set({ updatedAt: at }).where(eq(delegations.id, row.id)).returning().get() ?? row;
        publishDelegationEvent(tx, updated, at);
        return buildRegisteredDeliverables(updated, [...existingEvents, newEvent], input.boundRunId);
      });
    },
  };
}
