import type { DelegationStore } from "../shared/ports/delegations.ts";
import { captureWorktreeFingerprint, verifyReadonlyFingerprint } from "./worktree-fingerprint.ts";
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
import { SESSION_ERROR_CODES, type ProviderSessionError } from "@workloom/provider-core";
import { isRunExecutorErrorCode, RUN_EXECUTOR_ERROR_CODES, type RunExecutorErrorBaseCode, RunExecutorError } from "../shared/runtime-errors.ts";
import * as Effect from "effect/Effect";
import type { ExecutionFact } from "../shared/ports/runtime-stores.ts";

export interface ActiveAttempt {
  lastAnswer?: string;
  checkpointRoot?: string;
  readonly supportsSteer: boolean;
  timeline: Map<string, RunTimelineEntry>;
  readonly requests: Map<string, PendingRequest>;
  awaitingRequest: boolean;
  answerableIds?: ReadonlySet<string>;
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
  fallbackCode: RunExecutorErrorBaseCode,
): RunExecutorError {
  if (error.code === SESSION_ERROR_CODES.SessionBusy) {
    return new RunExecutorError({
      code: RUN_EXECUTOR_ERROR_CODES.SessionBusy,
      message: error.message,
      cause: error,
    });
  }
  return new RunExecutorError({
    code: isRunExecutorErrorCode(error.code) ? error.code : `${fallbackCode}:${error.code}`,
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
  const ids = new Set([...active.requests.values()].filter(request =>
    request.kind === "user_input" && !request.questions.some(question => question.isSecret)).map(request => request.id));
  const added = [...ids].some(id => !active.answerableIds?.has(id));
  const cleared = !ids.size && active.answerableIds?.size;
  if (active.awaitingRequest === awaiting && !added && !cleared) return;
  state.options.store.setAwaitingRequest?.({ runId: active.runId, at: state.now(), awaiting, answerable: ids.size > 0 });
  active.awaitingRequest = awaiting;
  active.answerableIds = ids;
}

export async function verifyDelegation(store: DelegationStore, runId: string) {
  const target = store.fingerprintTarget(runId);
  if (!target) return;
  const result = target.before && await captureWorktreeFingerprint(target.cwd);
  const afterFingerprint = result && result.kind === "captured" ? result.fingerprint : null;
  return { afterFingerprint, readonlyVerification: target.writeScope === "workspace-write" ? null : verifyReadonlyFingerprint(target.before, afterFingerprint) };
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
    const ledger = state.options.delegations;
    const verification = ledger && (yield* Effect.promise(() => verifyDelegation(ledger, active.runId)));
    let resultBody = fact.kind === "terminal" && verification ? active.lastAnswer : undefined;
    if (verification && !resultBody && fact.kind === "terminal") {
      const snapshot = yield* active.lease.runtime.readThreadSnapshot({
        threadId: active.threadId, providerThreadId: active.providerThreadId,
      }).pipe(Effect.timeout("5 seconds"), Effect.catch(() => Effect.succeed(null)));
      resultBody = snapshot?.messages.findLast(m => m.role === "assistant" && m.providerTurnId === fact.turnId)?.text;
    }
    yield* storeOperation(() => state.options.store.recordFact({ runId: active.runId, attemptId: active.attemptId, at, fact,
      ...(verification && { verification }), ...(resultBody && { resultBody }) }));
    active.status = "terminal";
    state.activeAttempts.delete(active.attemptId);
    state.options.liveHub?.onAttemptSettled(active);
    yield* Deferred.succeed(active.interruptReady, false);
    if (release) yield* active.lease.release;
    state.options.onSettled?.(active.threadId);
  });
}
