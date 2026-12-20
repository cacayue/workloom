import {
  ACTIVE_RUN_STATUSES,
  executionTargetKey,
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

export function deriveConsumptionState(
  row: {
    readonly boundRunId: string | null;
    readonly settledAt: string | null;
    readonly consumedAt: string | null;
    readonly readAt: string | null;
    readonly readByRunId: string | null;
  },
  activeReader: string | undefined | ReadonlyMap<string, string>,
): DelegationConsumptionState | null {
  if (!row.settledAt || !row.boundRunId) return null;
  if (row.consumedAt) return "consumed";
  if (!row.readAt) return "awaiting_read";
  if (!row.readByRunId) return "interrupted_rereadable";
  const active = typeof activeReader === "string"
    ? row.readByRunId === activeReader
    : activeReader instanceof Map
      ? activeRunStatusSet.has(activeReader.get(row.readByRunId) ?? "")
      : false;
  return active ? "processing" : "interrupted_rereadable";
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
    ...(row.deliverableRef && { deliverableRef: row.deliverableRef }),
    ...(row.taskSummary && { taskSummary: row.taskSummary }),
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
    ...(row.resultDisposition && { resultDisposition: row.resultDisposition }),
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

function matchesRequestedTarget(actual: DelegationTarget, requested: DelegationTarget): boolean {
  if (actual.instanceId !== requested.instanceId || actual.model !== requested.model) return false;
  if (!requested.options?.length) return true;
  const actualOptions = new Map((actual.options ?? []).map(opt => [opt.id, opt.value]));
  return requested.options.every(opt => actualOptions.get(opt.id) === opt.value);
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

  const spawnedByRun = new Map<string, DelegationRecord[]>();
  for (const row of records) {
    const list = spawnedByRun.get(row.parentRunId);
    if (list) list.push(row);
    else spawnedByRun.set(row.parentRunId, [row]);
  }
  const runs = snapshot?.runs ?? [];
  const runByInputId = new Map(runs.map(run => [run.inputId, run]));
  const runById = new Map(runs.map(run => [run.id, run]));
  const markers = snapshot?.systemMarkers ?? [];

  type RejectionEntry = { target: DelegationTarget; errorCode: string; errorMessage?: string; matched: boolean };
  const rejectionsByRun = new Map<string, RejectionEntry[]>();
  for (const { marker } of markers) {
    if (marker.markerKind === "delegation_rejected") {
      const entry: RejectionEntry = {
        target: marker.target,
        errorCode: marker.errorCode,
        ...(marker.errorMessage !== undefined && { errorMessage: marker.errorMessage }),
        matched: false,
      };
      const list = rejectionsByRun.get(marker.parentRunId);
      if (list) list.push(entry);
      else rejectionsByRun.set(marker.parentRunId, [entry]);
    }
  }

  const notDispatched: DelegationNotDispatched[] = [];
  const requestedTargets: Array<{ inputId: string; target: DelegationTarget }> = [];
  const seenRequested = new Set<string>();

  for (const input of snapshot?.inputs ?? []) {
    for (const entry of input.executionMentions ?? []) {
      if (entry.kind !== "target") continue;
      const key = `${input.id}:${executionTargetKey(entry.target)}`;
      if (seenRequested.has(key)) continue;
      seenRequested.add(key);
      requestedTargets.push({ inputId: input.id, target: entry.target });
    }
  }
  for (const { marker } of markers) {
    if (marker.markerKind !== "delegation_requested") continue;
    const key = `${marker.inputId}:${executionTargetKey(marker.target)}`;
    if (seenRequested.has(key)) continue;
    seenRequested.add(key);
    requestedTargets.push({ inputId: marker.inputId, target: marker.target });
  }

  for (const request of requestedTargets) {
    const run = runByInputId.get(request.inputId);
    const spawnedForRun = run ? spawnedByRun.get(run.id) ?? [] : [];
    if (spawnedForRun.some(row => !row.presetId && matchesRequestedTarget(row.requestedTarget, request.target))) {
      continue;
    }
    const runRejections = run ? rejectionsByRun.get(run.id) ?? [] : [];
    const matchingRejections = runRejections.filter(entry => matchesRequestedTarget(entry.target, request.target));
    const matchedRejection = matchingRejections.at(-1);
    if (matchedRejection && run) {
      for (const entry of matchingRejections) entry.matched = true;
      notDispatched.push({
        inputId: request.inputId,
        parentRunId: run.id,
        requestedTarget: request.target,
        status: "not_dispatched",
        reasonCode: matchedRejection.errorCode,
        reasonMessage: matchedRejection.errorMessage ?? null,
        at: ("finishedAt" in run ? run.finishedAt : undefined) ?? run.createdAt,
      });
      continue;
    }
    if (run && !activeRunStatusSet.has(run.status)) {
      notDispatched.push({
        inputId: request.inputId,
        parentRunId: run.id,
        requestedTarget: request.target,
        status: "not_dispatched",
        reasonCode: "agent_did_not_spawn",
        reasonMessage: null,
        at: ("finishedAt" in run ? run.finishedAt : undefined) ?? run.createdAt,
      });
    }
  }

  for (const [parentRunId, rejections] of rejectionsByRun) {
    if (spawnedByRun.has(parentRunId)) continue;
    const unmatched = rejections.filter(entry => !entry.matched);
    const last = unmatched.at(-1);
    if (!last) continue;
    const run = runById.get(parentRunId);
    notDispatched.push({
      inputId: run?.inputId ?? parentRunId,
      parentRunId,
      requestedTarget: last.target,
      status: "not_dispatched",
      reasonCode: last.errorCode,
      reasonMessage: last.errorMessage ?? null,
      at: (run && "finishedAt" in run ? run.finishedAt : undefined) ?? run?.createdAt ?? nowIso,
    });
  }

  return { items, notDispatched };
}
