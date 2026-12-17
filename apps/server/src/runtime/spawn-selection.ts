import type { ExecutionMentionMarkerEntry, ModelSelection, ThreadSnapshot } from "@workloom/contracts";

function sameModel(a: ModelSelection, b: ModelSelection) {
  return a.instanceId === b.instanceId && a.model === b.model;
}

function includesOptions(selection: ModelSelection, required: ModelSelection) {
  return !required.options?.some(item =>
    !selection.options?.some(option => item.id === option.id && item.value === option.value));
}

/** Walk only explicit continuation links. The resolved user input's executionMentions is authoritative. */
export function runSelection(
  snapshot: Pick<ThreadSnapshot, "inputs" | "runs" | "systemMarkers" | "delegations"> | null | undefined,
  runId: string,
  requestKey?: string,
) {
  const inputsById = new Map((snapshot?.inputs ?? []).map(input => [input.id, input]));
  const runsById = new Map((snapshot?.runs ?? []).map(run => [run.id, run]));
  const markers = snapshot?.systemMarkers ?? [];
  const sourceRuns = new Set([runId]);

  let currentRunId: string | undefined = runId;
  let inputId = runsById.get(runId)?.inputId;
  let latest: readonly ExecutionMentionMarkerEntry[] | undefined;
  let legacyRequested: ModelSelection | undefined;

  while (inputId) {
    const input = inputsById.get(inputId);
    if (input?.sourceKind === "user") {
      latest = input.executionMentions ?? [];
      break;
    }
    let sourceRunId: string | undefined;
    if (input?.sourceKind === "continuation") {
      sourceRunId = input.continuation.sourceRunId;
    } else {
      const notice = markers.findLast(({ marker }) =>
        marker.markerKind === "continuation_notice" && marker.inputId === inputId,
      )?.marker;
      if (notice?.markerKind === "continuation_notice") {
        sourceRunId = notice.continuation.sourceRunId;
      }
    }
    if (!sourceRunId || sourceRuns.has(sourceRunId)) break;
    sourceRuns.add(sourceRunId);
    currentRunId = sourceRunId;
    inputId = runsById.get(currentRunId)?.inputId;
  }

  let previous: { target: ModelSelection; errorCode: string; presetId?: string } | undefined;
  for (let i = markers.length - 1; i >= 0; i--) {
    const { marker } = markers[i]!;
    if (marker.markerKind === "delegation_rejected" && marker.parentRunId === runId &&
        requestKey && marker.requestKey === requestKey) previous ??= marker;
    if (marker.markerKind === "delegation_requested" && marker.inputId === inputId) legacyRequested ??= marker.target;
  }

  const mentions = latest ?? [];
  const allowed = new Set(mentions.flatMap(entry => {
    if (entry.kind === "preset") return [entry.presetId];
    if (entry.kind === "crew") return entry.presetIds ?? [];
    return [];
  }));
  const children = mentions.flatMap(entry => entry.kind === "child_thread" ? [entry.childThreadId] : []);
  const namedTargets: ModelSelection[] = [
    ...mentions.flatMap(entry => entry.kind === "target" ? [entry.target] : []),
    ...(legacyRequested ? [legacyRequested] : []),
  ];
  const named = mentions.length > 0 || namedTargets.length > 0;
  return {
    mentions,
    requested: legacyRequested,
    callerKind: named ? "user_mention" as const : "autonomous" as const,
    permitsFollowUp(childThreadId: string) {
      if (!named) return true;
      if (children.length) return children.includes(childThreadId);
      // A new assignment may need clarification. A user correction is not a spawn.
      return snapshot?.delegations?.items.some(row => row.childThreadId === childThreadId &&
        row.followUpInputId === null && sourceRuns.has(row.parentRunId));
    },
    permitsPreset(id: string | undefined) {
      return !named || (id === undefined ? namedTargets.length > 0 : allowed.has(id));
    },
    permitsTarget(presetId: string | undefined, target: ModelSelection | undefined, preset: ModelSelection | undefined) {
      if (!named) return true;
      if (presetId === undefined) {
        return !!target && namedTargets.some(req => sameModel(target, req) && includesOptions(target, req));
      }
      // A separate explicit target never overrides the named preset.
      return !target || !preset || (sameModel(target, preset) && includesOptions(preset, target));
    },
    reselectionReason(target: ModelSelection, presetId: string | undefined) {
      if (named || !previous) return;
      const from = previous.target;
      if (previous.presetId === presetId && sameModel(from, target) &&
          includesOptions(from, target) && includesOptions(target, from)) return;
      return JSON.stringify({ rejected: from, presetId: previous.presetId, code: previous.errorCode });
    },
  };
}
