import {
  ACTIVE_RUN_STATUSES,
  type DelegationConsumptionState,
  type DelegationListResponse,
  type DelegationNotDispatched,
  type DelegationSummary,
  type DelegationTarget,
  type ThreadSnapshot,
} from "@workloom/contracts";
import type { DelegationRecord } from "./ports/delegations.ts";

const activeRunStatusSet = new Set<string>(ACTIVE_RUN_STATUSES);

function deriveConsumptionState(
  row: DelegationRecord,
  snapshot: Pick<ThreadSnapshot, "runs" | "inputs"> | null,
): DelegationConsumptionState | null {
  if (!row.settledAt) return null;
  if (row.consumedAt) return "consumed";
  if (!row.readAt) return "awaiting_read";
  const runs = snapshot?.runs ?? [];
  const consumerRun = row.notifiedInputId
    ? runs.findLast(run => run.inputId === row.notifiedInputId)
    : undefined;
  if (consumerRun && activeRunStatusSet.has(consumerRun.status)) return "processing";
  if (consumerRun && !activeRunStatusSet.has(consumerRun.status)) return "interrupted_rereadable";
  const anyActiveParentRun = runs.some(run => activeRunStatusSet.has(run.status));
  return anyActiveParentRun ? "processing" : "interrupted_rereadable";
}

export function toDelegationSummary(
  row: DelegationRecord,
  snapshot: Pick<ThreadSnapshot, "runs" | "inputs"> | null,
  nowIso: string,
): DelegationSummary {
  const elapsedMs = Math.max(0, Date.parse(row.settledAt ?? nowIso) - Date.parse(row.createdAt));
  return {
    id: row.id,
    parentThreadId: row.parentThreadId,
    parentRunId: row.parentRunId,
    handle: row.shortHandle,
    ...(row.role && { role: row.role }),
    ...(row.title && { title: row.title }),
    childThreadId: row.childThreadId,
    followUpInputId: row.followUpInputId,
    boundRunId: row.boundRunId,
    boundAttemptId: row.boundAttemptId,
    writeScope: row.writeScope,
    canFollowUp: true,
    readOnly: row.writeScope === "read-only",
    requestedTarget: row.requestedTarget,
    actualTarget: row.actualTarget,
    status: row.status,
    blockedReason: row.status === "blocked" ? (row.errorCode ?? "awaiting_request") : null,
    readonlyVerification: row.readonlyVerification,
    resultReady: row.settledAt !== null,
    consumptionState: deriveConsumptionState(row, snapshot),
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    settledAt: row.settledAt,
    readAt: row.readAt,
    consumedAt: row.consumedAt,
    elapsedMs,
  };
}

export function projectDelegations(
  records: readonly DelegationRecord[],
  snapshot: Pick<ThreadSnapshot, "runs" | "inputs" | "systemMarkers"> | null,
  nowIso: string,
  includeTerminal = true,
): DelegationListResponse {
  const items = records
    .filter(row => includeTerminal || !row.settledAt)
    .map(row => toDelegationSummary(row, snapshot, nowIso));

  const spawnedRuns = new Set(records.map(row => row.parentRunId));
  const runs = snapshot?.runs ?? [];
  const runByInputId = new Map(runs.map(run => [run.inputId, run]));
  const runById = new Map(runs.map(run => [run.id, run]));
  const markers = snapshot?.systemMarkers ?? [];

  const rejectionsByRun = new Map<string, { target: DelegationTarget; errorCode: string; errorMessage?: string }>();
  for (const { marker } of markers) {
    if (marker.markerKind === "delegation_rejected") {
      rejectionsByRun.set(marker.parentRunId, {
        target: marker.target,
        errorCode: marker.errorCode,
        ...(marker.errorMessage !== undefined && { errorMessage: marker.errorMessage }),
      });
    }
  }

  const notDispatched: DelegationNotDispatched[] = [];
  const coveredRuns = new Set<string>();

  for (const { marker } of markers) {
    if (marker.markerKind !== "delegation_requested") continue;
    const run = runByInputId.get(marker.inputId);
    if (run && spawnedRuns.has(run.id)) continue;
    const rejection = run ? rejectionsByRun.get(run.id) : undefined;
    if (run) coveredRuns.add(run.id);
    if (rejection) {
      notDispatched.push({
        inputId: marker.inputId,
        parentRunId: run!.id,
        requestedTarget: marker.target,
        status: "not_dispatched",
        reasonCode: rejection.errorCode,
        reasonMessage: rejection.errorMessage ?? null,
        at: ("finishedAt" in run! ? run!.finishedAt : undefined) ?? run!.createdAt,
      });
      continue;
    }
    if (run && !activeRunStatusSet.has(run.status)) {
      notDispatched.push({
        inputId: marker.inputId,
        parentRunId: run.id,
        requestedTarget: marker.target,
        status: "not_dispatched",
        reasonCode: "agent_did_not_spawn",
        reasonMessage: null,
        at: ("finishedAt" in run ? run.finishedAt : undefined) ?? run.createdAt,
      });
    }
  }

  for (const [parentRunId, rejection] of rejectionsByRun) {
    if (coveredRuns.has(parentRunId) || spawnedRuns.has(parentRunId)) continue;
    const run = runById.get(parentRunId);
    notDispatched.push({
      inputId: run?.inputId ?? parentRunId,
      parentRunId,
      requestedTarget: rejection.target,
      status: "not_dispatched",
      reasonCode: rejection.errorCode,
      reasonMessage: rejection.errorMessage ?? null,
      at: (run && "finishedAt" in run ? run.finishedAt : undefined) ?? run?.createdAt ?? nowIso,
    });
  }

  return { items, notDispatched };
}
