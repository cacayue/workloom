import {
  ACTIVE_RUN_STATUSES,
  type DelegationConsumptionState,
  type DelegationListResponse,
  type DelegationNotDispatched,
  type DelegationSummary,
  type DelegationTarget,
  type ThreadSnapshot,
} from "@workloom/contracts";
import type { DelegationFilters, DelegationRecord } from "./ports/delegations.ts";

const activeRunStatusSet = new Set<string>(ACTIVE_RUN_STATUSES);

export function matchesDelegation(
  row: Pick<DelegationSummary, "id" | "handle" | "boundRunId" | "settledAt">,
  filters: DelegationFilters,
): boolean {
  return (filters.includeTerminal !== false || !row.settledAt) &&
    (filters.handle === undefined || row.handle === filters.handle) &&
    (filters.delegationId === undefined || row.id === filters.delegationId) &&
    (filters.boundRunId === undefined || row.boundRunId === filters.boundRunId);
}

function deriveConsumptionState(
  row: DelegationRecord,
  activeRunId: string | undefined,
): DelegationConsumptionState | null {
  if (!row.settledAt || !row.boundRunId) return null;
  if (row.consumedAt) return "consumed";
  if (!row.readAt) return "awaiting_read";
  return row.readByRunId === activeRunId ? "processing" : "interrupted_rereadable";
}

export function toDelegationSummary(
  row: DelegationRecord,
  activeRunId: string | undefined,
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
    runtimeMode: row.runtimeMode,
    canFollowUp: true,
    readOnly: row.runtimeMode === "read-only",
    requestedTarget: row.requestedTarget,
    actualTarget: row.actualTarget,
    ...(row.presetId && { presetId: row.presetId }),
    ...(row.presetSource && { presetSource: row.presetSource }),
    ...(row.adoption && { adoption: row.adoption }),
    status: row.status,
    blockedReason: row.status === "blocked" ? (row.errorCode ?? "awaiting_request") : null,
    resultReady: row.settledAt !== null && row.boundRunId !== null,
    consumptionState: deriveConsumptionState(row, activeRunId),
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
  const activeRunId = snapshot?.runs.find(run => activeRunStatusSet.has(run.status))?.id;
  const items = records
    .filter(row => includeTerminal || !row.settledAt)
    .map(row => toDelegationSummary(row, activeRunId, nowIso));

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
