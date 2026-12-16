import type { ExecutionMentionMarkerEntry, ModelSelection, ThreadSnapshot } from "@workloom/contracts";

function sameModel(a: ModelSelection, b: ModelSelection) {
  return a.instanceId === b.instanceId && a.model === b.model;
}

function includesOptions(selection: ModelSelection, required: ModelSelection) {
  return !required.options?.some(item =>
    !selection.options?.some(option => item.id === option.id && item.value === option.value));
}

/** Walk only explicit continuation links. An edited list (including []) replaces the source list. */
export function runSelection(
  snapshot: Pick<ThreadSnapshot, "runs" | "systemMarkers" | "delegations"> | null | undefined,
  runId: string,
  requestKey?: string,
) {
  let inputId = snapshot?.runs.find(run => run.id === runId)?.inputId;
  const sourceRuns = new Set([runId]);
  let latest: readonly ExecutionMentionMarkerEntry[] | undefined;
  let requested: ModelSelection | undefined;
  let previous: { target: ModelSelection; errorCode: string; presetId?: string } | undefined;
  const markers = snapshot?.systemMarkers ?? [];
  for (let i = markers.length - 1; i >= 0; i--) {
    const { marker } = markers[i]!;
    if (marker.markerKind === "delegation_rejected" && marker.parentRunId === runId &&
        requestKey && marker.requestKey === requestKey) previous ??= marker;
    if (!("inputId" in marker) || marker.inputId !== inputId) continue;
    if (marker.markerKind === "execution_mentions_attached") latest ??= marker.mentions;
    if (marker.markerKind === "delegation_requested") requested ??= marker.target;
    if (marker.markerKind === "continuation_notice") {
      const { sourceRunId } = marker.continuation;
      sourceRuns.add(sourceRunId);
      inputId = snapshot?.runs.find(run => run.id === sourceRunId)?.inputId;
    }
  }
  const mentions = latest ?? [];
  const allowed = new Set(mentions.flatMap(entry => {
    if (entry.kind === "preset") return [entry.presetId];
    if (entry.kind === "crew") return entry.presetIds ?? [];
    return [];
  }));
  const children = mentions.flatMap(entry => entry.kind === "child_thread" ? [entry.childThreadId] : []);
  const named = mentions.length > 0 || !!requested;
  return {
    mentions,
    requested,
    callerKind: named ? "user_mention" as const : "autonomous" as const,
    permitsFollowUp(childThreadId: string) {
      if (!named) return true;
      if (children.length) return children.includes(childThreadId);
      // A new assignment may need clarification. A user correction is not a spawn.
      return snapshot?.delegations?.items.some(row => row.childThreadId === childThreadId &&
        row.followUpInputId === null && sourceRuns.has(row.parentRunId));
    },
    permitsPreset(id: string | undefined) {
      return !named || (id === undefined ? !!requested : allowed.has(id));
    },
    permitsTarget(presetId: string | undefined, target: ModelSelection | undefined, preset: ModelSelection | undefined) {
      if (!named) return true;
      if (presetId === undefined) {
        return !!requested && !!target && sameModel(target, requested) && includesOptions(target, requested);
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
