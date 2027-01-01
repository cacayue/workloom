import { isMemberReadRejected } from "@/api/member-access";
import { create } from "zustand";
import type { InterruptDelegationResult, RecoveryCommandKey, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { createRecoveryKey, isSameRecoveryEpoch, loadRecoveryGuards, readRecoveryEpoch, saveRecoveryGuard, saveRecoveryGuards, type RecoveryEpoch } from "./recovery-key";
import { threads } from "./api";
import { isSendRejected } from "./thread-failure";

const INTERRUPT_GUARDS_KEY = "workloom:recovery-interrupt-guards:v1";

interface InterruptRequest {
  readonly parentId: string;
  readonly childThreadId: string;
  readonly delegationId: string;
  readonly expectedRunId: string;
  readonly requestKey: string | RecoveryCommandKey;
  readonly recovery: RecoveryEpoch;
}

// Minimal non-sensitive dedupe fact retained across revocation and window reload.
interface InterruptGuard {
  readonly parentId: string;
  readonly expectedRunId: string;
}

type InterruptState =
  | { status: "pending"; request: InterruptRequest; isReplay: boolean }
  | { status: "settled"; request: InterruptRequest; result: InterruptDelegationResult }
  | { status: "unresolved"; request: InterruptRequest; replayable: boolean };

export interface RequestInterruptOptions {
  readonly continueOriginal?: boolean;
}

function isInterruptGuard(value: unknown): value is InterruptGuard {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.parentId === "string" && record.parentId.length > 0 &&
    typeof record.expectedRunId === "string" && record.expectedRunId.length > 0;
}

function loadInitialInterruptGuards(): Map<string, InterruptGuard> {
  const guards = new Map<string, InterruptGuard>();
  for (const [id, value] of loadRecoveryGuards<unknown>(INTERRUPT_GUARDS_KEY)) {
    if (isInterruptGuard(value)) guards.set(id, value);
  }
  return guards;
}

// Keep the original operation across pane switches. The caller refreshes the
// member on every return, including a click while the outcome is uncertain.
const useInterrupts = create<ReadonlyMap<string, InterruptState>>(() => new Map());

function setInterrupt(id: string, state: InterruptState) {
  useInterrupts.setState(previous => new Map(previous).set(id, state), true);
}

function clearInterrupt(id: string) {
  const next = new Map(useInterrupts.getState());
  next.delete(id);
  useInterrupts.setState(next, true);
}

export function useMemberInterrupt(parentId: string, childId: string) {
  return useInterrupts(states => {
    const state = states.get(childId);
    return state?.request.parentId === parentId ? state : undefined;
  });
}

let guards = loadInitialInterruptGuards();
export class InterruptSaveError extends Error {}
export class InterruptPreparationError extends Error {}

export function hasInterruptGuard(parentId: string, childId: string, runId: string) {
  const guard = guards.get(childId);
  return guard?.parentId === parentId && guard.expectedRunId === runId;
}

// A new run may prepare while the previous run still has a reply in flight.
const preparing = new Map<string, InterruptRequest>();

function deleteGuard(childId: string) {
  if (!guards.delete(childId)) return;
  saveRecoveryGuards(INTERRUPT_GUARDS_KEY, guards);
}

function runFinished(snapshot: ThreadSnapshotWithHistory, expectedRunId: string) {
  return snapshot.runs.some(run => run.id === expectedRunId && "finishedAt" in run);
}

function sameInterruptIdentity(request: InterruptRequest, parentId: string, childThreadId: string, delegationId: string, expectedRunId: string) {
  return request.parentId === parentId &&
    request.childThreadId === childThreadId &&
    request.delegationId === delegationId &&
    request.expectedRunId === expectedRunId;
}

// Called on access revocation or thread deletion: strip all restricted/replayable
// command state and rotate pending tokens so late replies cannot refill state,
// while retaining only the minimal non-sensitive dedupe guard if a write may have been sent.
export function forgetInterrupt(id: string) {
  for (const [child, request] of preparing) {
    if (child === id || request.parentId === id) preparing.delete(child);
  }
  for (const [child, state] of useInterrupts.getState()) {
    if (child === id || state.request.parentId === id) clearInterrupt(child);
  }
}

export function reconcileInterrupt(snapshot: ThreadSnapshotWithHistory) {
  const { thread } = snapshot;
  const prior = useInterrupts.getState().get(thread.id);
  if (prior?.status === "pending") return;
  // The latest finished run still owns its receipt when its pane reopens.
  if (prior?.status === "settled" && thread.parentThreadId === prior.request.parentId &&
      (thread.activeRun?.runId ?? snapshot.runs.at(-1)?.id) === prior.request.expectedRunId) return;
  if (prior && (thread.parentThreadId !== prior.request.parentId || runFinished(snapshot, prior.request.expectedRunId))) {
    clearInterrupt(thread.id);
    deleteGuard(thread.id);
    return;
  }
  const guard = guards.get(thread.id);
  if (guard && (thread.parentThreadId !== guard.parentId || runFinished(snapshot, guard.expectedRunId))) {
    deleteGuard(thread.id);
  }
}

export async function requestInterrupt(
  parentId: string,
  snapshot: ThreadSnapshotWithHistory,
  delegationId: string,
  expectedRunId: string,
  options?: RequestInterruptOptions,
): Promise<InterruptDelegationResult | undefined> {
  const { thread } = snapshot;
  const childId = thread.id;
  const continueOriginal = options?.continueOriginal === true;
  if (thread.parentThreadId !== parentId) return undefined;

  if (preparing.get(childId)?.expectedRunId === expectedRunId) return undefined;
  const prior = useInterrupts.getState().get(childId);
  // Only the same run shares the in-flight lock. A newer active run replaces
  // the pending token, so a late reply cannot settle the new request.
  if (prior?.status === "pending" && prior.request.expectedRunId === expectedRunId) return undefined;

  const activeGuard = guards.get(childId);

  let pending: Extract<InterruptState, { status: "pending" }>;
  if (continueOriginal) {
    if (prior?.status !== "unresolved") return undefined;
    if (!sameInterruptIdentity(prior.request, parentId, childId, delegationId, expectedRunId)) return undefined;
    if (thread.activeRun?.runId !== expectedRunId) return undefined;
    if (!prior.replayable || !prior.request.recovery.epoch || typeof prior.request.requestKey === "string") return undefined;
    pending = { status: "pending", request: prior.request, isReplay: true };
  } else {
    if (thread.activeRun?.runId !== expectedRunId) return undefined;
    // Duplicate ordinary clicks only trigger caller refresh; never replace or replay an existing run command.
    if (prior?.request.expectedRunId === expectedRunId) return undefined;
    if (activeGuard?.parentId === parentId && activeGuard.expectedRunId === expectedRunId) return undefined;
    pending = {
      status: "pending",
      isReplay: false,
      request: {
        parentId,
        childThreadId: childId,
        delegationId,
        expectedRunId,
        requestKey: "",
        recovery: { epoch: undefined, hostInstance: null },
      },
    };
  }

  preparing.set(childId, pending.request);
  let recovery: RecoveryEpoch;
  try {
    recovery = await readRecoveryEpoch();
  } catch (error) {
    if (preparing.get(childId) !== pending.request) return undefined;
    preparing.delete(childId);
    if (pending.isReplay) return undefined;
    throw new InterruptPreparationError("Interrupt preflight", { cause: error });
  }

  if (preparing.get(childId) !== pending.request) return undefined;
  preparing.delete(childId);
  if (pending.isReplay && useInterrupts.getState().get(childId) !== prior) return undefined;

  let activeRequest: InterruptRequest;
  if (pending.isReplay) {
    if (!isSameRecoveryEpoch(pending.request.recovery, recovery)) {
      setInterrupt(childId, { status: "unresolved", request: pending.request, replayable: false });
      return undefined;
    }
    activeRequest = pending.request;
  } else {
    activeRequest = {
      ...pending.request,
      requestKey: createRecoveryKey(recovery.epoch),
      recovery,
    };
  }

  // Persist minimal dedupe guard right before dispatching so reload/crash mid-flight never mints a new key.
  const dispatchedPending: Extract<InterruptState, { status: "pending" }> = {
    status: "pending",
    request: activeRequest,
    isReplay: pending.isReplay,
  };
  const saved = saveRecoveryGuard(INTERRUPT_GUARDS_KEY, guards, childId, { parentId, expectedRunId });
  if (!saved) {
    if (pending.isReplay) return undefined;
    throw new InterruptSaveError();
  }
  guards = saved;
  setInterrupt(childId, dispatchedPending);
  if (useInterrupts.getState().get(childId) !== dispatchedPending) return undefined;
  pending = dispatchedPending;

  try {
    const outcome = await threads.interruptDelegation(activeRequest.parentId, activeRequest.delegationId, {
      expectedRunId: activeRequest.expectedRunId,
      ...(typeof activeRequest.requestKey !== "string" && { expectedChildThreadId: activeRequest.childThreadId }),
      requestKey: activeRequest.requestKey,
    });
    if (useInterrupts.getState().get(childId) !== pending) return undefined;
    const key = activeRequest.requestKey;
    const echoed = outcome.requestKey;
    const matchesKey = typeof key === "string" ? echoed === key
      : typeof echoed === "object" && echoed.epoch === key.epoch && echoed.id === key.id;
    if (!matchesKey || outcome.childThreadId !== childId || outcome.delegationId !== delegationId ||
        outcome.expectedRunId !== expectedRunId || (outcome.outcome === "accepted" && outcome.actualRunId !== expectedRunId)) {
      setInterrupt(childId, { status: "unresolved", request: activeRequest, replayable: false });
      return undefined;
    }
    if (outcome.outcome === "rejected") {
      clearInterrupt(childId);
      deleteGuard(childId);
    } else if (outcome.outcome === "unknown" || outcome.outcome === "replay_unavailable") {
      setInterrupt(childId, { status: "unresolved", request: activeRequest, replayable: false });
    } else {
      setInterrupt(childId, { status: "settled", request: activeRequest, result: outcome });
    }
    return outcome;
  } catch (error) {
    if (useInterrupts.getState().get(childId) !== pending) return undefined;
    if (isSendRejected(error) || isMemberReadRejected(error)) {
      // A refused replay cannot disprove that the earlier request was admitted or executed.
      if (pending.isReplay || !isSendRejected(error)) {
        setInterrupt(childId, { status: "unresolved", request: activeRequest, replayable: false });
        if (isMemberReadRejected(error)) throw error;
        return undefined;
      }
      clearInterrupt(childId);
      deleteGuard(childId);
      throw error;
    }
    setInterrupt(childId, {
      status: "unresolved",
      request: activeRequest,
      replayable: Boolean(activeRequest.recovery.epoch),
    });
    return undefined;
  }
}
