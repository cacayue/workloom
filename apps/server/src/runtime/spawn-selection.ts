import type { ExecutionMentionMarkerEntry, ModelSelection, ThreadSnapshot } from "@workloom/contracts";

function sameModel(a: ModelSelection, b: ModelSelection) {
  return a.instanceId === b.instanceId && a.model === b.model;
}

function includesOptions(selection: ModelSelection, required: ModelSelection) {
  return !required.options?.some(item =>
    !selection.options?.some(option => item.id === option.id && item.value === option.value));
}

/** Only Host-resolved entries for this Run count; a later queue edit replaces the entire list. */
export function spawnSelection(
  snapshot: Pick<ThreadSnapshot, "runs" | "systemMarkers"> | null | undefined,
  runId: string,
  requestKey: string | undefined,
) {
  const inputId = snapshot?.runs.find(run => run.id === runId)?.inputId;
  let mentions: readonly ExecutionMentionMarkerEntry[] = [];
  let requested: ModelSelection | undefined;
  let previous: { target: ModelSelection; errorCode: string; presetId?: string } | undefined;
  for (const { marker } of snapshot?.systemMarkers ?? []) {
    if (marker.markerKind === "execution_mentions_attached" && marker.inputId === inputId) mentions = marker.mentions;
    if (marker.markerKind === "delegation_requested" && marker.inputId === inputId) requested = marker.target;
    if (marker.markerKind === "delegation_rejected" && marker.parentRunId === runId &&
        requestKey && marker.requestKey === requestKey) previous = marker;
  }
  const allowed = new Set(mentions.flatMap(entry => {
    if (entry.kind === "preset") return [entry.presetId];
    if (entry.kind === "crew") return entry.presetIds ?? [];
    return [];
  }));
  const named = mentions.length > 0 || !!requested;
  return {
    callerKind: named ? "user_mention" as const : "autonomous" as const,
    permitsPreset(id: string | undefined) {
      return !mentions.length || (id !== undefined && allowed.has(id));
    },
    permitsTarget(target: ModelSelection | undefined, preset: ModelSelection | undefined) {
      if (requested) {
        return !!target && sameModel(target, requested) && includesOptions(target, requested);
      }
      // Supplying the right preset ID with a different model or effort must not bypass a mention.
      return !named || !target || !preset || (sameModel(target, preset) && includesOptions(preset, target));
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
