import { RUNTIME_ERROR_CODES, type RecoveryCommandKey, type ResumeTarget, type ThreadBinding, type ThreadInput, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import { useEffect } from "react";
import { createRecoveryKey, isSameRecoveryEpoch, loadRecoveryGuards, readRecoveryEpoch, saveRecoveryGuard, saveRecoveryGuards, type RecoveryEpoch } from "./recovery-key";
import { isSendRejected, toThreadFailure } from "./thread-failure";
import { create } from "zustand";
import { threads } from "./api";
import { queueFailure, type ActionFailure } from "./queue-actions";

const RESUME_GUARDS_KEY = "workloom:recovery-resume-guards:v1";

interface ResumeRequest {
  readonly threadId: string;
  readonly commandId: string | RecoveryCommandKey;
  readonly target: ResumeTarget;
  readonly throughSeq: number;
  readonly recovery: RecoveryEpoch;
  readonly replayable: boolean;
}

// Minimal non-sensitive dedupe fact retained across revocation and window reload.
interface ResumeGuard {
  readonly kind: ResumeTarget["kind"];
  readonly throughSeq: number;
  readonly sourceRunId?: string;
  readonly heldRunId?: string | null;
}

type ResumeState =
  | { status: "accepted"; unresolved?: never }
  | { status: "pending"; request: ResumeRequest; isReplay: boolean }
  | { status: "blocked"; reason: "resumeTargetChanged" | "resumeUnavailable" | "inputNotSent"; unresolved?: ResumeRequest }
  | { status: "failed"; failure: ActionFailure; unresolved?: ResumeRequest };

interface ResumeStore {
  readonly commands: Map<string, ResumeState>;
  readonly guards: Map<string, ResumeGuard>;
}

export interface RequestResumeOptions {
  readonly continueOriginal?: boolean;
}

function isResumeGuard(value: unknown): value is ResumeGuard {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (typeof record.throughSeq !== "number" || !Number.isInteger(record.throughSeq) || record.throughSeq < 0) return false;
  if (record.kind === "paused_queue") return record.heldRunId === null || typeof record.heldRunId === "string";
  return (record.kind === "manual_resume" || record.kind === "original_run") && typeof record.sourceRunId === "string";
}

function loadInitialResumeGuards(): Map<string, ResumeGuard> {
  const guards = new Map<string, ResumeGuard>();
  for (const [id, value] of loadRecoveryGuards<unknown>(RESUME_GUARDS_KEY)) {
    if (isResumeGuard(value)) guards.set(id, value);
  }
  return guards;
}

function toResumeGuard(request: ResumeRequest): ResumeGuard {
  const { target, throughSeq } = request;
  if (target.kind === "paused_queue") {
    return { kind: target.kind, throughSeq, heldRunId: target.heldRunId };
  }
  return { kind: target.kind, throughSeq, sourceRunId: target.sourceRunId };
}

// A pane can unmount before the Host decides. Keep the result with its thread,
// not the selected pane, the history cache or the persisted draft.
const useCommands = create<ResumeStore>(() => ({
  commands: new Map<string, ResumeState>(),
  guards: loadInitialResumeGuards(),
}));

function freezeResumeTarget(target: ResumeTarget): ResumeTarget {
  const binding: ThreadBinding = target.binding.projectId === null
    ? Object.freeze({ projectId: null, worktreeId: null })
    : Object.freeze({ projectId: target.binding.projectId, worktreeId: target.binding.worktreeId });
  switch (target.kind) {
    case "manual_resume":
      return Object.freeze({ kind: "manual_resume", sourceRunId: target.sourceRunId, binding });
    case "paused_queue":
      return Object.freeze({
        kind: "paused_queue",
        binding,
        heldRunId: target.heldRunId,
        pauseReason: target.pauseReason,
        throughSeq: target.throughSeq,
        pendingInputIds: Object.freeze([...target.pendingInputIds]),
      });
    case "original_run":
      return Object.freeze({
        kind: "original_run",
        sourceRunId: target.sourceRunId,
        binding,
        queueState: target.queueState,
        pauseReason: target.pauseReason,
        throughSeq: target.throughSeq,
        pendingInputIds: Object.freeze([...target.pendingInputIds]),
      });
  }
}

function resumeTargetKey(target: ResumeTarget) {
  const binding = [target.binding.projectId, target.binding.worktreeId];
  switch (target.kind) {
    case "manual_resume":
      return JSON.stringify([target.kind, binding, target.sourceRunId]);
    case "paused_queue":
      return JSON.stringify([target.kind, binding, target.heldRunId, target.pauseReason, target.throughSeq, target.pendingInputIds]);
    case "original_run":
      return JSON.stringify([target.kind, binding, target.sourceRunId, target.queueState, target.pauseReason, target.throughSeq, target.pendingInputIds]);
  }
}

function sameBinding(thread: ThreadSnapshotWithHistory["thread"], binding: ThreadBinding) {
  return thread.projectId === binding.projectId && thread.worktreeId === binding.worktreeId;
}

// A newer sequence alone can be unrelated to the requested operation.
function targetRetired(request: ResumeRequest, snapshot: ThreadSnapshotWithHistory) {
  const { target, throughSeq } = request;
  const { thread, inputs } = snapshot;
  if (!sameBinding(thread, target.binding)) return true;
  if (snapshot.throughSeq <= throughSeq) return false;
  if (target.kind !== "paused_queue") {
    return inputs?.some(input => input.continuation?.sourceRunId === target.sourceRunId &&
      Boolean(input.continuation.originalResume) === (target.kind === "original_run")) ||
      snapshot.runs.some(run => run.id !== target.sourceRunId && run.id === thread.activeRun?.runId);
  }
  return inputs?.some(input => target.pendingInputIds.includes(input.id) && input.status !== "queued") ||
    snapshot.runs.some(run => run.id === target.heldRunId && run.status !== "queued");
}

function guardRetired(guard: ResumeGuard, snapshot: ThreadSnapshotWithHistory) {
  if (snapshot.throughSeq <= guard.throughSeq) return false;
  const { thread, inputs } = snapshot;
  if (guard.kind !== "paused_queue") {
    return inputs?.some(input => input.continuation?.sourceRunId === guard.sourceRunId &&
      Boolean(input.continuation?.originalResume) === (guard.kind === "original_run")) ||
      snapshot.runs.some(run => run.id !== guard.sourceRunId && run.id === thread.activeRun?.runId);
  }
  if (guard.heldRunId && snapshot.runs.some(run => run.id === guard.heldRunId && run.status !== "queued")) return true;
  return inputs !== undefined && !inputs.some(input => input.status === "queued") &&
    !(guard.heldRunId && snapshot.runs.some(run => run.id === guard.heldRunId && run.status === "queued"));
}

function nonReplayable(request: ResumeRequest): ResumeRequest {
  return request.replayable ? { ...request, replayable: false } : request;
}

function withoutGuard(guards: ReadonlyMap<string, ResumeGuard>, id: string) {
  const next = new Map(guards);
  next.delete(id);
  saveRecoveryGuards(RESUME_GUARDS_KEY, next);
  return next;
}

function clearGuard(id: string) {
  const store = useCommands.getState();
  if (!store.guards.has(id)) return;
  useCommands.setState({ ...store, guards: withoutGuard(store.guards, id) }, true);
}

function setIfCurrent(
  id: string,
  expected: ResumeState,
  next: ResumeState | undefined,
  guardAction?: "keep" | "clear" | Map<string, ResumeGuard>,
) {
  const store = useCommands.getState();
  if (store.commands.get(id) !== expected) return;
  const commands = new Map(store.commands);
  if (next) commands.set(id, next);
  else commands.delete(id);
  const guards = guardAction === "clear"
    ? (store.guards.has(id) ? withoutGuard(store.guards, id) : store.guards)
    : guardAction && guardAction !== "keep"
      ? guardAction
      : store.guards;
  useCommands.setState({ commands, guards }, true);
}

export function useResumeCommand(snapshot: ThreadSnapshotWithHistory | undefined) {
  const id = snapshot?.thread.id;
  const state = useCommands(store => id ? store.commands.get(id) : undefined);
  const guard = useCommands(store => id ? store.guards.get(id) : undefined);
  const commandRetired = state?.status !== "pending" && state?.unresolved && snapshot && targetRetired(state.unresolved, snapshot);
  const onlyGuard = !state && guard;
  const guardIsRetired = onlyGuard && snapshot && guardRetired(guard, snapshot);
  useEffect(() => {
    if (!id) return;
    const store = useCommands.getState();
    if (commandRetired && store.commands.get(id) === state) {
      setIfCurrent(id, state, undefined, "clear");
    } else if (guardIsRetired && !store.commands.has(id) && store.guards.get(id) === guard) {
      clearGuard(id);
    }
  }, [id, commandRetired, state, guardIsRetired, guard]);
  if (commandRetired || guardIsRetired) return undefined;
  if (state) return state;
  if (onlyGuard) return { status: "blocked" as const, reason: "resumeUnavailable" as const, guard: onlyGuard };
  return undefined;
}

// Called on access revocation or thread deletion: strip all restricted/replayable
// command state and rotate pending tokens so late replies cannot refill UI state,
// while retaining only the minimal non-sensitive dedupe guard if a write may have been sent.
export function forgetResume(id: string) {
  const store = useCommands.getState();
  const prior = store.commands.get(id);
  if (!prior) return;
  const commands = new Map(store.commands);
  commands.delete(id);
  // Dispatched requests already have a durable guard; preflight never creates one.
  useCommands.setState({ ...store, commands }, true);
}

export function dismissResume(id: string) {
  const store = useCommands.getState();
  const current = store.commands.get(id);
  if (current?.status === "pending" || current?.unresolved || store.guards.has(id)) return;
  if (!store.commands.has(id)) return;
  const commands = new Map(store.commands);
  commands.delete(id);
  useCommands.setState({ ...store, commands }, true);
}

export async function requestResume(
  snapshot: ThreadSnapshotWithHistory,
  target: ResumeTarget,
  queued: readonly ThreadInput[],
  options?: RequestResumeOptions,
) {
  const id = snapshot.thread.id;
  const continueOriginal = options?.continueOriginal === true;
  if (!sameBinding(snapshot.thread, target.binding)) return;
  const store = useCommands.getState();
  const prior = store.commands.get(id);
  const existingGuard = store.guards.get(id);
  // Both callers refresh the original thread after this returns, including on recheck.
  if (prior?.status === "pending") return;

  let pending: Extract<ResumeState, { status: "pending" }>;
  const frozenTarget = freezeResumeTarget(target);
  const queuedContext = target.kind === "paused_queue" ? queued : [];

  if (prior && prior.unresolved) {
    if (targetRetired(prior.unresolved, snapshot)) {
      setIfCurrent(id, prior, undefined, "clear");
      return;
    }
    // Duplicate ordinary clicks only trigger caller refresh; never replace or replay an unresolved command.
    if (!continueOriginal) return;
    if (prior.unresolved.threadId !== id || resumeTargetKey(frozenTarget) !== resumeTargetKey(prior.unresolved.target)) return;
    if (!prior.unresolved.replayable || !prior.unresolved.recovery.epoch || typeof prior.unresolved.commandId === "string") {
      setIfCurrent(id, prior, { status: "blocked", reason: "resumeUnavailable", unresolved: nonReplayable(prior.unresolved) });
      return;
    }
    pending = { status: "pending", request: prior.unresolved, isReplay: true };
  } else if (existingGuard) {
    if (guardRetired(existingGuard, snapshot)) {
      clearGuard(id);
      return;
    }
    // A minimal guard from revocation or window reload prevents minting a new key;
    // replay is unavailable because restricted target details were intentionally discarded.
    return;
  } else {
    // Explicit continue never starts a brand new resume operation without an unresolved original request.
    if (continueOriginal) return;
    pending = {
      status: "pending",
      isReplay: false,
      request: {
        threadId: id,
        commandId: "",
        target: frozenTarget,
        throughSeq: snapshot.throughSeq,
        recovery: { epoch: undefined, hostInstance: null },
        replayable: false,
      },
    };
  }

  useCommands.setState({ ...store, commands: new Map(store.commands).set(id, pending) }, true);

  let recovery: RecoveryEpoch;
  try {
    recovery = await readRecoveryEpoch();
  } catch (error) {
    if (useCommands.getState().commands.get(id) !== pending) return;
    if (pending.isReplay) {
      setIfCurrent(id, pending, {
        status: "failed",
        unresolved: pending.request,
        failure: queueFailure(error, snapshot, queuedContext),
      });
    } else {
      setIfCurrent(id, pending, { status: "blocked", reason: "inputNotSent" });
    }
    return;
  }

  // Revocation or clearing during the health check aborts before any write is sent.
  if (useCommands.getState().commands.get(id) !== pending) return;

  let activeRequest: ResumeRequest;
  if (pending.isReplay) {
    if (!isSameRecoveryEpoch(pending.request.recovery, recovery)) {
      setIfCurrent(id, pending, {
        status: "blocked",
        reason: "resumeUnavailable",
        unresolved: nonReplayable(pending.request),
      });
      return;
    }
    activeRequest = pending.request;
  } else {
    activeRequest = {
      ...pending.request,
      commandId: createRecoveryKey(recovery.epoch),
      recovery,
      replayable: Boolean(recovery.epoch),
    };
  }

  // Persist minimal dedupe guard right before dispatching so reload/crash mid-flight never mints a new key.
  const guards = saveRecoveryGuard(RESUME_GUARDS_KEY, useCommands.getState().guards, id, toResumeGuard(activeRequest));
  if (!guards) {
    setIfCurrent(id, pending, pending.isReplay ? prior : { status: "blocked", reason: "inputNotSent" });
    return;
  }
  const dispatchedPending: Extract<ResumeState, { status: "pending" }> = {
    status: "pending",
    request: activeRequest,
    isReplay: pending.isReplay,
  };
  setIfCurrent(id, pending, dispatchedPending, guards);
  if (useCommands.getState().commands.get(id) !== dispatchedPending) return;
  pending = dispatchedPending;

  let feedback: ResumeState | undefined;
  let guardAction: "keep" | "clear" = "clear";
  try {
    const result = await threads.resumeThread(activeRequest.threadId, activeRequest.commandId, activeRequest.target);
    const target = activeRequest.target;
    if (result.kind !== "blocked" && result.kind !== "commandConflict") {
      const matches = target.kind === "paused_queue"
        ? result.kind === "resumed_queue" && result.inputId === (target.heldRunId
          ? snapshot.runs.find(run => run.id === target.heldRunId)?.inputId : target.pendingInputIds[0])
        : result.kind === target.kind;
      let sourceMatches = true;
      if (target.kind === "original_run" && result.kind === "original_run") {
        if (result.sourceRunId !== undefined) {
          sourceMatches = result.sourceRunId === target.sourceRunId;
        } else {
          // Legacy receipts identify only the new input. A failed read cannot reject the write.
          const original = await threads.snapshot(id, AbortSignal.timeout(10000), false, null).catch(() => undefined);
          const input = original?.thread.id === id ? original.inputs?.find(item => item.id === result.inputId) : undefined;
          sourceMatches = input?.continuation?.originalResume === true && input.continuation.sourceRunId === target.sourceRunId;
        }
      }
      if (!matches || !sourceMatches) {
        feedback = { status: "failed", unresolved: nonReplayable(activeRequest),
          failure: { kind: "resumeUnconfirmed", code: "Client:InvalidResponse" } };
        guardAction = "keep";
      }
    } else if (result.kind === "commandConflict") {
      if (pending.isReplay) {
        feedback = { status: "blocked", reason: "resumeUnavailable", unresolved: nonReplayable(activeRequest) };
        guardAction = "keep";
      } else {
        feedback = { status: "blocked", reason: "resumeUnavailable" };
      }
    } else if (result.kind === "blocked") {
      if (result.reason === "outcome_unknown") {
        feedback = {
          status: "failed",
          unresolved: nonReplayable(activeRequest),
          failure: { kind: "resumeUnconfirmed", code: RUNTIME_ERROR_CODES.OutcomeUnknown },
        };
        guardAction = "keep";
      } else if (result.reason === "replay_unavailable") {
        feedback = {
          status: "blocked",
          reason: "resumeUnavailable",
          unresolved: nonReplayable(activeRequest),
        };
        guardAction = "keep";
      } else {
        feedback = {
          status: "blocked",
          reason: result.reason === "target_changed" ? "resumeTargetChanged" : "resumeUnavailable",
        };
      }
    }
  } catch (error) {
    const rejected = isSendRejected(error);
    // A refused replay cannot disprove acceptance of the earlier request.
    const unresolved = pending.isReplay
      ? (rejected ? nonReplayable(activeRequest) : activeRequest)
      : (rejected ? undefined : activeRequest);
    feedback = {
      status: "failed",
      ...(unresolved && { unresolved }),
      failure: rejected && !pending.isReplay ? toThreadFailure("resumeRejected", error) : queueFailure(error, snapshot, queuedContext),
    };
    guardAction = unresolved ? "keep" : "clear";
  }
  // A late reply cannot recreate state after access was revoked.
  if (!feedback && pending.isReplay && activeRequest.target.kind === "original_run") {
    feedback = { status: "accepted" };
  }
  setIfCurrent(id, pending, feedback, guardAction);
}
