import { useEffect, useRef } from "react";
import type { InputSourceKind, QueueAction, ResumeTarget, ThreadBinding, ThreadInput, ThreadSnapshotWithHistory, ThreadSummary } from "@workloom/contracts";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";

// A retained Run already owns its input in the transcript.
export function queuedHead(snapshot: ThreadSnapshotWithHistory | undefined) {
  const activeId = snapshot?.thread.activeRun?.runId;
  return snapshot?.runs.find(run => run.id === activeId && run.status === "queued")?.inputId;
}

export function queuedInputs(snapshot: ThreadSnapshotWithHistory | undefined) {
  const head = queuedHead(snapshot);
  return (snapshot?.inputs ?? []).filter(item => item.status === "queued" && item.id !== head)
    .sort((a, b) => a.position - b.position);
}

function resumeBinding(snapshot: ThreadSnapshotWithHistory, thread: ThreadSummary): ThreadBinding | undefined {
  const { projectId, worktreeId } = thread;
  if (snapshot.thread.id !== thread.id || snapshot.thread.projectId !== projectId || snapshot.thread.worktreeId !== worktreeId) return;
  return projectId === null ? { projectId: null, worktreeId: null } : { projectId, worktreeId };
}

// Freeze the displayed scope. Never fetch a newer target to satisfy an old click.
export function resumeTarget(snapshot: ThreadSnapshotWithHistory, thread: ThreadSummary,
  queued: readonly ThreadInput[], heldRunId: string | null): ResumeTarget | undefined {
  const binding = resumeBinding(snapshot, thread);
  if (!binding) return;
  if (heldRunId || queued.length) {
    if (thread.queueState !== "paused") return;
    return { kind: "paused_queue", binding, heldRunId, pauseReason: thread.queuePauseReason, throughSeq: snapshot.throughSeq,
      pendingInputIds: queued.map(item => item.id) };
  }
  const source = snapshot.runs.at(-1);
  if (source?.status === "cancelled" || source?.status === "failed") {
    return { kind: "manual_resume", sourceRunId: source.id, binding };
  }
}

export function originalRunTarget(snapshot: ThreadSnapshotWithHistory, thread: ThreadSummary, queued: readonly ThreadInput[]):
  Extract<ResumeTarget, { kind: "original_run" }> | undefined {
  const binding = resumeBinding(snapshot, thread);
  const source = snapshot.runs.at(-1);
  const pending = queued.filter(item => item.deliveryMode !== "steer")
    .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  if (!binding || thread.activeRun || thread.archivedAt || thread.settledAt ||
    source?.status !== "cancelled" ||
    (cancelledBeforeStart(snapshot) && !snapshot.inputs?.find(item => item.id === source.inputId)?.continuation?.originalResume) ||
    (pending.length && thread.queueState !== "paused")) return;
  return { kind: "original_run", sourceRunId: source.id, binding, queueState: thread.queueState,
    pauseReason: thread.queuePauseReason, throughSeq: snapshot.throughSeq, pendingInputIds: pending.map(item => item.id) };
}

// Cancelling a retained head leaves an eligible manual command, but no original turn to continue.
export function cancelledBeforeStart(snapshot: ThreadSnapshotWithHistory) {
  const run = snapshot.runs.at(-1);
  return run?.status === "cancelled" && !run.startedAt &&
    !snapshot.attempts.some(attempt => attempt.runId === run.id) &&
    snapshot.inputs?.some(input => input.id === run.inputId && input.status === "cancelled") === true;
}

export function canReviseQueued(item: { sourceKind: InputSourceKind; targetRunId?: string | null }) {
  return item.sourceKind !== "delegation_result" && item.targetRunId == null;
}

// Entering/leaving an edit remounts the composer. A failed save reuses it:
// wait for the child's useComposerEditableSync effect to unlock the editor.
export function useQueueEditFocus(id: string | undefined, inputId: string | undefined, recover: boolean) {
  const previous = useRef({ id, inputId, recover });
  useEffect(() => {
    const before = previous.current;
    previous.current = { id, inputId, recover };
    if (before.id !== id) return;
    const editor = document.getElementById("message-input");
    const restore = () => {
      if (document.activeElement === document.body) editor?.focus();
    };
    if (before.inputId === inputId) {
      if (recover && !before.recover) restore();
      return;
    }
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [id, inputId, recover]);
}

export type ActionFailure = ThreadFailure & {
  editInputId?: string;
  stopRunId?: string;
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
  // A lost HTTP reply cannot contradict this run's terminal state. The attempt
  // details still report whether the provider acknowledged the interruption.
  const stopped = failure?.stopRunId;
  if (stopped && snapshot?.runs.some(run => run.id === stopped && "finishedAt" in run)) return undefined;
  // Resume releases the entire queue in one transaction. Its HTTP receipt names only the head.
  const resume = failure?.resume;
  if (resume && snapshot?.systemMarkers?.some(({ seq, marker }) => seq > resume.afterSeq &&
    marker.markerKind === "steer_released" && resume.inputIds.includes(marker.inputId))) return undefined;
  return failure;
}
