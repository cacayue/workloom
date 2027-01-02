import type { ReadOutcomes } from "../shared/read-outcomes.ts";
import type { PendingMessage } from "./message-recording.ts";
import { attemptLinks, measureRun, type measureAttempt } from "./run-measurement.ts";
import { storeOperation } from "./retry-store.ts";
import { captureCheckpoint } from "./turn-checkpoint.ts";
import {
  type RunTimelineEntry,
  type PendingRequest,
  type ThreadId,
  type RunId,
  type RuntimeMode,
  type AttemptId,
  type CompactionObservationCapability,
  type ModelSelection,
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
import { isRunExecutorErrorCode, RUN_EXECUTOR_ERROR_CODES, type RunExecutorErrorBaseCode, RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
import * as Effect from "effect/Effect";
import type { ExecutionFact } from "../shared/ports/runtime-stores.ts";

export interface ActiveAttempt {
  readOutcomes?: ReadOutcomes;
  readonly observation?: ReturnType<typeof measureAttempt>;
  lastAnswer?: string;
  messages?: Map<string, PendingMessage>;
  checkpointRoot?: string;
  readonly managedMode?: RuntimeMode;
  readonly supportsSteer: boolean;
  readonly compactionObservation?: CompactionObservationCapability;
  timeline: Map<string, RunTimelineEntry>;
  readonly requests: Map<string, PendingRequest>;
  awaitingRequest: boolean;
  answerableIds?: ReadonlySet<string>;
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerId: ProviderInstanceId;
  readonly selection: ModelSelection;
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

export function toErrorInfo(error: unknown): ErrorInfo {
  if (!(error instanceof RunExecutorError) && !(error instanceof RuntimeError))
    return { code: "Runtime:DispatchFailed", message: "派发回合时发生异常。" };
  return { code: error.code, message: error.message, ...(error.params && { params: error.params }) };
}

export function mapSessionError(
  error: ProviderSessionError,
  fallbackCode: RunExecutorErrorBaseCode,
): RunExecutorError {
  if (error.code === SESSION_ERROR_CODES.SessionBusy) {
    return new RunExecutorError({
      code: RUN_EXECUTOR_ERROR_CODES.SessionBusy,
      message: "当前会话正忙。",
      cause: error,
    });
  }
  return new RunExecutorError({
    code: isRunExecutorErrorCode(error.code) ? error.code : `${fallbackCode}:${error.code}`,
    message: "无法启动服务商回合。",
    ...(error.rpcFailure && { params: error.rpcFailure }),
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

export function projectItem(state: ExecutorState, active: ActiveAttempt, kind: RunTimelineEntry["kind"], refId: string, at: string, done: boolean,
  wait?: "tool" | "approval" | "user_input") {
  const key = timelineItemKey({ kind, refId });
  const old = active.timeline.get(key);
  if (old?.finishedAt) return;
  if (wait) active.observation?.wait(key, wait, done, at);
  if (old && !done) return;
  const entry = { ...(old ?? { kind, refId, seq: active.timeline.size + 1, startedAt: at }), ...(done && { finishedAt: at }) };
  active.timeline.set(key, state.options.store.recordTimelineItem?.(active.runId, entry) ?? entry);
  state.options.liveHub?.updateTimeline(active, [...active.timeline.values()]);
}

export function syncAwaitingRequest(state: ExecutorState, active: ActiveAttempt, refresh = false) {
  const awaiting = active.requests.size > 0;
  const ids = new Set([...active.requests.values()].filter(request =>
    request.kind === "user_input" && !request.questions.some(question => question.isSecret)).map(request => request.id));
  const added = [...ids].some(id => !active.answerableIds?.has(id));
  const cleared = !ids.size && active.answerableIds?.size;
  if (!refresh && active.awaitingRequest === awaiting && !added && !cleared) return;
  state.options.store.setAwaitingRequest?.({ runId: active.runId, at: state.now(), awaiting, answerable: ids.size > 0, refresh });
  active.awaitingRequest = awaiting;
  active.answerableIds = ids;
}

export function settleAttemptLocked(state: ExecutorState, active: ActiveAttempt, fact: Exclude<ExecutionFact, {kind: "identified"}>, at: IsoDateTime, release = true) {
  return Effect.gen(function* () {
    if (active.status === "terminal") return;
    const { measurement } = state.options;
    const links = attemptLinks(active);
    if (fact.kind === "terminal") {
      measurement?.observe({ source: "runtime", stage: "terminal" }, { ...links, reason: fact.outcome },
        fact.endedAt ? Date.parse(fact.endedAt) : undefined);
    } else {
      const reason = fact.kind === "possiblyDelivered" ? "outcome_unknown" : fact.kind === "notSent" ? "not_sent" : "rejected";
      measurement?.observe({ source: "runtime", stage: "backfill" }, { ...links, reason });
    }
    const settled = measurement?.begin({ source: "runtime", stage: "settlement" }, links);
    active.observation?.backfill();
    for (const e of active.timeline.values()) if (!e.finishedAt)
      projectItem(state, active, e.kind, e.refId, at, true);
    if (active.checkpointRoot) yield* measureRun(measurement, "checkpoint_after", links,
      Effect.promise(() => captureCheckpoint(active.checkpointRoot!, active.threadId, active.runId, "after", () => state.options.store.sharedCheckout(active.runId))));
    if (active.requests.size) {
      active.requests.clear();
      state.options.onPendingRequestsChanged?.(active.threadId);
    }
    active.awaitingRequest = false;
    const delegated = fact.kind === "terminal" && state.options.delegations?.activePolicyForRun(active.runId);
    const resultBody = delegated ? active.lastAnswer : undefined;
    yield* storeOperation(() => state.options.store.recordFact({ runId: active.runId, attemptId: active.attemptId, at, fact,
      ...(resultBody && { resultBody }) }));
    settled?.();
    active.status = "terminal";
    state.activeAttempts.delete(active.attemptId);
    state.options.liveHub?.onAttemptSettled(active);
    yield* Deferred.succeed(active.interruptReady, false);
    if (release) yield* active.lease.release;
    const exitConfirmed = fact.kind === "terminal" || fact.kind === "notSent" || fact.kind === "rejected";
    // Retaining an event subscription across turns requires a reusable runtime.
    const runtime = active.lease.runtime;
    state.options.onSettled?.(active.threadId, exitConfirmed,
      !delegated && fact.kind === "terminal" && fact.outcome === "completed" &&
      !runtime.singleAttempt && runtime.canReuse !== undefined);
  });
}
