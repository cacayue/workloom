import { useLayoutEffect, useRef } from "react";
import type { InputSourceKind, QueueAction, ThreadInput, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";

export function canReviseQueued(item: { sourceKind: InputSourceKind; targetRunId?: string | null }) {
  return item.sourceKind !== "delegation_result" && item.targetRunId == null;
}

// Entering or leaving an edit remounts the composer. A late save must not focus another thread.
export function useQueueEditFocus(id: string | undefined, inputId: string | undefined, stale: boolean) {
  const previous = useRef({ id, inputId, stale });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { id, inputId, stale };
    if (before.id !== id || (before.inputId === inputId && before.stale === stale)) return;
    const frame = requestAnimationFrame(() => document.getElementById("message-input")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [id, inputId, stale]);
}

export type ActionFailure = ThreadFailure & {
  editInputId?: string;
  resume?: { afterSeq: number; inputIds: readonly string[] };
};

export function queueFailure(error: unknown, snapshot: ThreadSnapshotWithHistory, queued: readonly ThreadInput[],
  inputId?: string, change?: QueueAction): ActionFailure {
  if (inputId) return {
    ...toThreadFailure("queueActionFailed", error),
    ...(change?.kind === "edit" && { editInputId: inputId }),
  };
  const failure = toThreadFailure("resumeUnconfirmed", error);
  if (failure.code !== "Client:NetworkError" && failure.code !== "Client:InvalidResponse") return failure;
  const inputIds = queued.filter(item => item.lastPreflightError?.code === "Runtime:OutcomeUnknown").map(item => item.id);
  return { ...failure, resume: { afterSeq: snapshot.throughSeq, inputIds } };
}

export function visibleActionFailure(failure: ActionFailure | undefined, snapshot: ThreadSnapshotWithHistory | undefined,
  editingId: string | undefined) {
  if (failure?.editInputId && failure.editInputId !== editingId) return undefined;
  // Resume releases the entire queue in one transaction. Its HTTP receipt names only the head.
  const resume = failure?.resume;
  if (resume && snapshot?.systemMarkers?.some(({ seq, marker }) => seq > resume.afterSeq &&
    marker.markerKind === "steer_released" && resume.inputIds.includes(marker.inputId))) return undefined;
  return failure;
}
