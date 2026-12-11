import { storeOperation } from "./retry-store.ts";
import { captureCheckpoint } from "./turn-checkpoint.ts";
import {
  type RunTimelineEntry,
  type PendingRequest,
  type ThreadId,
  type RunId,
  type AttemptId,
  type ProviderInstanceId,
  type ProviderSessionId,
  type ProviderThreadId,
  type ProviderTurnId,
  type IsoDateTime,
  type ErrorInfo,
  timelineItemKey,
} from "@workloom/contracts";
import type { AttemptLease, ProviderSessionManagerShape } from "./session-manager.ts";
import type * as Semaphore from "effect/Semaphore";
import * as Deferred from "effect/Deferred";
import type { RunExecutorOptions } from "./run-executor.ts";
import type { ProviderSessionError } from "@workloom/provider-core";
import { RunExecutorError } from "../shared/runtime-errors.ts";
import * as Effect from "effect/Effect";
import type { ExecutionFact } from "../shared/ports/runtime-stores.ts";

type RunExecutorErrorCode =
  | "Runtime:ProviderNotFound"
  | "Runtime:SessionBusy"
  | "Runtime:AttemptNotActive"
  | "Runtime:ControlRejected"
  | "Runtime:DispatchFailed"
  | "Runtime:OutcomeUnknown";

export interface ActiveAttempt {
  checkpointRoot?: string;
  readonly supportsSteer: boolean;
  timeline: Map<string, RunTimelineEntry>;
  readonly requests: Map<string, PendingRequest>;
  awaitingRequest: boolean;
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerId: ProviderInstanceId;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
  readonly lease: AttemptLease;
  readonly lock: Semaphore.Semaphore;
  readonly interruptReady: Deferred.Deferred<boolean>;
  providerTurnId?: ProviderTurnId;
  startedAt?: IsoDateTime;
  status: "dispatching" | "running" | "terminal";
  cancelRequested: boolean;
  interruptSent: boolean;
}

export interface ExecutorState {
  readonly options: RunExecutorOptions;
  readonly now: () => IsoDateTime;
  readonly makeAttemptId: () => AttemptId;
  readonly activeAttempts: Map<AttemptId, ActiveAttempt>;
  sessionManager: ProviderSessionManagerShape;
}

export function toErrorInfo(error: { readonly code?: string; readonly message: string }): ErrorInfo {
  return error.code !== undefined
    ? { code: error.code, message: error.message }
    : { message: error.message };
}

export function mapSessionError(
  error: ProviderSessionError,
  fallbackCode: RunExecutorErrorCode,
): RunExecutorError {
  if (error.code === "SESSION_BUSY") {
    return new RunExecutorError({
      code: "Runtime:SessionBusy",
      message: error.message,
      cause: error,
    });
  }
  return new RunExecutorError({
    code: error.code.includes(":") ? error.code : `${fallbackCode}:${error.code}`,
    message: error.message,
    cause: error,
  });
}

export function promoteToRunningLocked(state: ExecutorState, active: ActiveAttempt, turnId: ProviderTurnId, at: IsoDateTime, startedAt: IsoDateTime | null = null) {
  return storeOperation(() => {
    if (active.status === "terminal" || (active.status === "running" && (active.startedAt || !startedAt || active.providerTurnId !== turnId))) return;
    state.options.store.recordFact({ runId: active.runId, attemptId: active.attemptId, at,
      fact: { kind: "identified", turnId, startedAt } });
    active.status = "running";
    active.providerTurnId = turnId;
    if (startedAt) active.startedAt = startedAt;
  });
}

export function projectItem(state: ExecutorState, active: ActiveAttempt, kind: RunTimelineEntry["kind"], refId: string, at: string, done: boolean) {
  const key = timelineItemKey({ kind, refId });
  const old = active.timeline.get(key);
  if (old && (!done || old.finishedAt)) return;
  const entry = { ...(old ?? { kind, refId, seq: active.timeline.size + 1, startedAt: at }), ...(done && { finishedAt: at }) };
  active.timeline.set(key, state.options.store.recordTimelineItem?.(active.runId, entry) ?? entry);
  state.options.liveHub?.updateTimeline(active, [...active.timeline.values()]);
}

export function syncAwaitingRequest(state: ExecutorState, active: ActiveAttempt) {
  const awaiting = active.requests.size > 0;
  if (active.awaitingRequest === awaiting) return;
  active.awaitingRequest = awaiting;
  state.options.store.setAwaitingRequest?.({ runId: active.runId, awaiting });
}

export function settleAttemptLocked(state: ExecutorState, active: ActiveAttempt, fact: Exclude<ExecutionFact, {kind: "identified"}>, at: IsoDateTime, release = true) {
  return Effect.gen(function* () {
    if (active.status === "terminal") return;
    for (const e of active.timeline.values()) if (!e.finishedAt)
      projectItem(state, active, e.kind, e.refId, at, true);
    if (active.checkpointRoot) yield* Effect.promise(() => captureCheckpoint(active.checkpointRoot!, active.threadId, active.runId, "after"));
    if (active.requests.size) {
      active.requests.clear();
      state.options.onPendingRequestsChanged?.(active.threadId);
    }
    active.awaitingRequest = false;
    yield* storeOperation(() => state.options.store.recordFact({ runId: active.runId, attemptId: active.attemptId, at, fact }));
    active.status = "terminal";
    state.activeAttempts.delete(active.attemptId);
    state.options.liveHub?.onAttemptSettled(active);
    yield* Deferred.succeed(active.interruptReady, false);
    if (release) yield* active.lease.release;
    state.options.onSettled?.();
  });
}
