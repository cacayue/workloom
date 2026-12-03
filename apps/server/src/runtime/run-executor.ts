import { buildRuntimeInfoBlock, selectionReasoningEffort } from "@workloom/provider-core";
import type { LiveStreamHub } from "./live-stream-hub.ts";
import { RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
export { RunExecutorError } from "../shared/runtime-errors.ts";
import type { CancellationStore, CancelTarget, DispatchIntent, ExecutionFact, RuntimeExecutionStore } from "./runtime-ports.ts";
import {
  timelineItemKey,
  type RunTimelineEntry, type PendingRequest, type RespondRuntimeRequestBody,
  type AttemptId,
  type CancelRunResult,
  type ErrorInfo,
  type IsoDateTime,
  type ModelSelection,
  type ProviderInstanceId,
  type ProviderSessionId,
  type ProviderThreadId,
  type ProviderTurnId,

  type RunId,
  type ThreadId,
} from "@workloom/contracts";
import type {
  ProviderAdapter,
  ProviderRuntimePolicy,
  ProviderRuntimeRequestResponseInput,
  ProviderSessionError,
  ProviderSessionEvent,
  ProviderThreadSnapshot,
  ProviderTurnRef,
} from "@workloom/provider-core";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Exit from "effect/Exit";
import * as Semaphore from "effect/Semaphore";
import { randomUUID } from "node:crypto";
import {
  makeProviderSessionManager,
  type AttemptLease,
  type AttemptOwner,
  type ProviderSessionManagerShape,
} from "./session-manager.ts";

type RunExecutorErrorCode =
  | "Runtime:ProviderNotFound"
  | "Runtime:SessionBusy"
  | "Runtime:AttemptNotActive"
  | "Runtime:ControlRejected"
  | "Runtime:DispatchFailed"
  | "Runtime:OutcomeUnknown";

interface DispatchRunInput {
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly prompt: string;
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
  readonly providerThreadId?: ProviderThreadId;
  readonly attemptId?: AttemptId;
}

interface DispatchRunResult {
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
  readonly providerTurnId: ProviderTurnId;
}

export interface RunExecutorOptions {
  readonly isHostClosing?: () => boolean;
  readonly onSettled?: () => void;
  readonly liveHub?: LiveStreamHub;
  readonly resolveAdapter: (
    instanceId: ProviderInstanceId,
  ) => Effect.Effect<ProviderAdapter, RunExecutorError>;
  readonly store: RuntimeExecutionStore;
  readonly onSessionEvent?: (input: {
    readonly threadId: ThreadId;
    readonly runId?: RunId;
    readonly attemptId?: AttemptId;
    readonly event: ProviderSessionEvent;
  }) => Effect.Effect<void>;
  readonly createSessionManager?: typeof makeProviderSessionManager;
  readonly now?: () => IsoDateTime;
  readonly makeAttemptId?: () => AttemptId;
}

export interface RunExecutorShape {
  readonly steerTarget: (threadId: string, instanceId?: string) => string | undefined;
  readonly steer: (runId: string, prompt: string, signal?: AbortSignal) => Promise<void>;
  readonly listPendingRequests: (threadId: ThreadId) => readonly PendingRequest[];
  readonly respondToRuntimeRequest: (threadId: ThreadId, requestId: string, body: RespondRuntimeRequestBody, signal?: AbortSignal) => Promise<void>;
  readonly readLiveHistory: ProviderSessionManagerShape["readLiveHistory"];
  readonly dispatchClaimed: (claim: NonNullable<ReturnType<RuntimeExecutionStore["claimNext"]>>, providerThreadId?: ProviderThreadId) => Effect.Effect<DispatchRunResult, RunExecutorError>;
  readonly dispatch: (
    input: DispatchRunInput,
  ) => Effect.Effect<DispatchRunResult, RunExecutorError>;
  readonly cancelRun: (store: CancellationStore, threadId: ThreadId, runId: RunId) => Promise<CancelRunResult>;
  readonly interrupt: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
  }) => Effect.Effect<void, RunExecutorError>;
  readonly respondToRequest: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
    readonly response: ProviderRuntimeRequestResponseInput;
  }) => Effect.Effect<void, RunExecutorError>;
  readonly readThreadSnapshot: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
  }) => Effect.Effect<ProviderThreadSnapshot, RunExecutorError>;
  readonly closeIdleSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly closeSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly closeAll: Effect.Effect<void, ProviderSessionError>;
}

interface ActiveAttempt {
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

interface ExecutorState {
  readonly options: RunExecutorOptions;
  readonly now: () => IsoDateTime;
  readonly makeAttemptId: () => AttemptId;
  readonly activeAttempts: Map<AttemptId, ActiveAttempt>;
  sessionManager: ProviderSessionManagerShape;
}

type TurnScopedSessionEvent = ProviderSessionEvent & ProviderTurnRef;

function isTurnScopedEvent(event: ProviderSessionEvent): event is TurnScopedSessionEvent {
  if (event.type === "session.notice" || event.type === "session.updated" || event.type === "thread.updated") {
    return false;
  }
  if (event.type === "runtime_request.updated") {
    return event.scope === "turn";
  }
  return true;
}

function toErrorInfo(error: { readonly code?: string; readonly message: string }): ErrorInfo {
  return error.code !== undefined
    ? { code: error.code, message: error.message }
    : { message: error.message };
}

function mapSessionError(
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

function promoteToRunningLocked(state: ExecutorState, active: ActiveAttempt, turnId: ProviderTurnId, at: IsoDateTime, startedAt: IsoDateTime | null = null) {
  return Effect.sync(() => {
    if (active.status === "terminal" || (active.status === "running" && (active.startedAt || !startedAt || active.providerTurnId !== turnId))) return;
    state.options.store.recordFact({ runId: active.runId, attemptId: active.attemptId, at,
      fact: { kind: "identified", turnId, startedAt } });
    active.status = "running";
    active.providerTurnId = turnId;
    if (startedAt) active.startedAt = startedAt;
  });
}

function projectItem(state: ExecutorState, active: ActiveAttempt, kind: RunTimelineEntry["kind"], refId: string, at: string, done: boolean) {
  const key = timelineItemKey({ kind, refId });
  const old = active.timeline.get(key);
  if (old && (!done || old.finishedAt)) return;
  const entry = { ...(old ?? { kind, refId, seq: active.timeline.size + 1, startedAt: at }), ...(done && { finishedAt: at }) };
  active.timeline.set(key, state.options.store.recordTimelineItem?.(active.runId, entry) ?? entry);
  state.options.liveHub?.updateTimeline(active, [...active.timeline.values()]);
}

function syncAwaitingRequest(state: ExecutorState, active: ActiveAttempt) {
  const awaiting = active.requests.size > 0;
  if (active.awaitingRequest === awaiting) return;
  active.awaitingRequest = awaiting;
  state.options.store.setAwaitingRequest?.({ runId: active.runId, awaiting });
}

function settleAttemptLocked(state: ExecutorState, active: ActiveAttempt, fact: Exclude<ExecutionFact, {kind: "identified"}>, at: IsoDateTime, release = true) {
  return Effect.gen(function* () {
    if (active.status === "terminal") return;
    for (const e of active.timeline.values()) if (!e.finishedAt)
      projectItem(state, active, e.kind, e.refId, at, true);
    active.requests.clear();
    active.awaitingRequest = false;
    state.options.store.recordFact({ runId: active.runId, attemptId: active.attemptId, at, fact });
    active.status = "terminal";
    state.activeAttempts.delete(active.attemptId);
    state.options.liveHub?.onAttemptSettled(active);
    yield* Deferred.succeed(active.interruptReady, false);
    if (release) yield* active.lease.release;
    state.options.onSettled?.();
  });
}

function sendInterruptRpc(
  state: ExecutorState,
  active: ActiveAttempt,
  providerTurnId: ProviderTurnId,
): Effect.Effect<void, RunExecutorError> {
  return Effect.gen(function* () {
    const runtime = yield* state.sessionManager
      .getActiveForControl(active.threadId, active.attemptId)
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));

    yield* runtime
      .interruptTurn({
        threadId: active.threadId,
        providerThreadId: active.providerThreadId,
        runId: active.runId,
        attemptId: active.attemptId,
        providerTurnId,
      })
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));
  });
}

function handleSessionEvent(
  state: ExecutorState,
  input: {
    readonly threadId: ThreadId;
    readonly providerSessionId: ProviderSessionId;
    readonly owner: AttemptOwner | undefined;
    readonly event: ProviderSessionEvent;
  },
): Effect.Effect<void> {
  const { threadId, event } = input;
  const notifyStore = (extra?: { readonly runId: RunId; readonly attemptId: AttemptId }) =>
    state.options.onSessionEvent
      ? state.options.onSessionEvent({
          threadId,
          ...(extra !== undefined ? extra : {}),
          event,
        })
      : Effect.void;

  if (event.type === "runtime_request.updated") {
    const active = input.owner && state.activeAttempts.get(input.owner.attemptId);
    if (!active || active.threadId !== threadId || active.runId !== input.owner?.runId ||
      active.providerSessionId !== input.providerSessionId || active.providerSessionId !== event.providerSessionId) return notifyStore();
    return Semaphore.withPermit(active.lock, Effect.gen(function* () {
      const request = event.request;
      if (active.status === "terminal" || request.providerSessionId !== active.providerSessionId) return;
      if (event.scope === "turn") {
        if (event.threadId !== threadId || event.providerThreadId !== active.providerThreadId ||
          event.runId !== active.runId || event.attemptId !== active.attemptId || request.providerTurnId !== event.providerTurnId ||
          (active.providerTurnId !== undefined && active.providerTurnId !== event.providerTurnId)) return;
        yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at);
        yield* Deferred.succeed(active.interruptReady, true);
      } else if (request.providerTurnId !== null && request.providerTurnId !== active.providerTurnId) return;
      projectItem(state, active, "request", request.id, event.at, request.status !== "pending");
      if (request.status === "pending") active.requests.set(request.id, { ...request, status: "pending" });
      else active.requests.delete(request.id);
      syncAwaitingRequest(state, active);
      state.options.liveHub?.updateRequests(active, [...active.requests.values()]);
    })).pipe(Effect.andThen(notifyStore(event.scope === "turn" ? { runId: event.runId, attemptId: event.attemptId } : undefined)));
  }
  if (event.type === "session.notice") state.options.liveHub?.onNotice(threadId, event.notice);
  if (!isTurnScopedEvent(event)) {
    return notifyStore();
  }

  const active = state.activeAttempts.get(event.attemptId);
  if (!active || input.owner?.attemptId !== active.attemptId || input.owner.runId !== active.runId ||
      active.threadId !== threadId || event.threadId !== threadId || active.providerSessionId !== input.providerSessionId || active.providerThreadId !== event.providerThreadId || active.runId !== event.runId) {
    return notifyStore({ runId: event.runId, attemptId: event.attemptId });
  }

  return Effect.gen(function* () {
    yield* notifyStore({ runId: event.runId, attemptId: event.attemptId });

    yield* Semaphore.withPermit(
      active.lock,
      Effect.gen(function* () {
        if (active.status === "terminal") {
          return;
        }
        if (
          active.providerTurnId !== undefined &&
          active.providerTurnId !== event.providerTurnId
        ) {
          return;
        }

        if (event.type === "reasoning.updated") projectItem(state, active, "reasoning", event.reasoning.reasoningId, event.at, !event.reasoning.streaming);
        if (event.type === "tool_call.updated") projectItem(state, active, "tool_call", event.toolCall.toolCallId, event.at, event.toolCall.status !== "running");
        if (event.type === "command_output.delta") projectItem(state, active, "tool_call", event.toolCallId, event.at, false);
        if (event.type === "message.updated" && event.message.role === "assistant") projectItem(state, active, "assistant_message", event.message.messageId, event.at, false);
        state.options.liveHub?.onSessionEvent({ threadId, runId: active.runId, attemptId: active.attemptId, event, pendingRequests: [] });
        if (event.type === "turn.started") {
          yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at, event.startedAt ?? null);
          yield* Deferred.succeed(active.interruptReady, true);
          return;
        }

        if (event.type === "turn.terminal") {
          const observation = { kind: "terminal" as const, turnId: event.providerTurnId,
            startedAt: active.startedAt ?? event.startedAt ?? null, observedAt: event.at, endedAt: event.endedAt ?? null };
          yield* settleAttemptLocked(state, active, event.status === "failed"
            ? { ...observation, outcome: "failed", error: event.error }
            : { ...observation, outcome: event.status }, event.at);
          return;
        }

        if (active.status === "dispatching") {
          yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at);
        }
        yield* Deferred.succeed(active.interruptReady, true);
      }),
    );
  });
}

function handleSessionBroken(
  state: ExecutorState,
  input: {
    readonly threadId: ThreadId;
    readonly providerSessionId: ProviderSessionId;
    readonly owner: AttemptOwner | undefined;
    readonly cause: Cause.Cause<ProviderSessionError> | undefined;
  },
): Effect.Effect<void> {
  if (!input.owner) {
    return Effect.void;
  }

  const active = state.activeAttempts.get(input.owner.attemptId);
  if (
    !active ||
    active.runId !== input.owner.runId ||
    active.threadId !== input.threadId ||
    active.providerSessionId !== input.providerSessionId
  ) {
    return Effect.void;
  }

  return Semaphore.withPermit(
    active.lock,
    Effect.gen(function* () {
      if (active.status === "terminal" || state.options.isHostClosing?.()) return;

      const finishedAt = state.now();
      yield* Effect.orDie(state.sessionManager.closeSession(active.threadId));
      yield* settleAttemptLocked(state, active, { kind: "possiblyDelivered",
        loss: { at: finishedAt, reason: active.providerTurnId ? "streamLost" : "ackLost" } }, finishedAt, false);
    }),
  );
}

function dispatchRun(
  state: ExecutorState,
  input: DispatchRunInput,
  claimed = false,
): Effect.Effect<DispatchRunResult, RunExecutorError> {
  return Effect.gen(function* () {
    const attemptId = input.attemptId ?? state.makeAttemptId();

    const failPreparation = (error: RunExecutorError) => Effect.sync(() =>
      state.options.store.failPreparation({ runId: input.runId, at: state.now(), error: toErrorInfo(error) }));
    const adapter = yield* state.options.resolveAdapter(input.selection.instanceId).pipe(Effect.tapError(failPreparation));
    const capabilities = yield* adapter.getCapabilities().pipe(
      Effect.mapError(error => mapSessionError(error, "Runtime:DispatchFailed")), Effect.tapError(failPreparation),
    );
    const lease = yield* state.sessionManager
      .acquireForAttempt({
        adapter,
        threadId: input.threadId,
        runId: input.runId,
        attemptId,
        selection: input.selection,
        policy: input.policy,
        ...(input.providerThreadId !== undefined
          ? { providerThreadId: input.providerThreadId }
          : {}),
      })
      .pipe(Effect.mapError(error => mapSessionError(error, "Runtime:DispatchFailed")),
        Effect.tapError(error => error.code === "Runtime:SessionBusy" && !claimed ? Effect.void : failPreparation(error)));

    const dispatchedAt = state.now();
    const intent: DispatchIntent = { id: attemptId, runId: input.runId, instanceId: input.selection.instanceId,
      dispatchedAt, providerThreadId: lease.providerThreadId, dispatch: { kind: "possiblyDelivered", loss: null },
      native: { kind: "unobserved" } };
    const active: ActiveAttempt = {
      supportsSteer: !!lease.runtime.steerTurn && capabilities.supportsSteer,
      timeline: new Map(),
      threadId: input.threadId,
      runId: input.runId,
      attemptId,
      providerId: input.selection.instanceId,
      providerSessionId: lease.providerSessionId,
      providerThreadId: lease.providerThreadId,
      lease,
      lock: Semaphore.makeUnsafe(1),
      interruptReady: yield* Deferred.make<boolean>(),
      status: "dispatching",
      requests: new Map(),
      awaitingRequest: false,
      cancelRequested: false,
      interruptSent: false,
    };

    const recordIntent = Effect.try({
      try: () => {
        if (!state.options.store.recordIntent({ threadId: input.threadId, attempt: intent, providerSessionId: lease.providerSessionId })) {
          throw new Error("Run 未认领或已派发");
        }
      },
      catch: cause => new RunExecutorError({ code: "Runtime:DispatchFailed", message: "派发意图未提交", cause }),
    });

    yield* recordIntent.pipe(
      Effect.tapError(failPreparation),
      Effect.onExit((exit) => (Exit.isFailure(exit) ? lease.release : Effect.void)),
    );

    state.activeAttempts.set(attemptId, active);
    state.options.liveHub?.onAttemptDispatched({ threadId: input.threadId, runId: input.runId, attemptId, providerId: active.providerId, startedAt: dispatchedAt });

    const startTurnResult = yield* Effect.exit(
      lease.runtime
        .startTurn({
          threadId: input.threadId,
          providerThreadId: lease.providerThreadId,
          runId: input.runId,
          attemptId,
          prompt: input.prompt,
          hostInstructions: [buildRuntimeInfoBlock({
            harness: lease.runtime.driverKind === "codex" ? "Codex" : lease.runtime.driverKind === "pi" ? "Pi" : lease.runtime.driverKind,
            modelSlug: input.selection.model,
            reasoningEffort: selectionReasoningEffort(input.selection),
            runtimeMode: input.policy.runtimeMode,
          })],
        })
        .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:DispatchFailed"))),
    );

    if (Exit.isFailure(startTurnResult)) {
      if (state.options.isHostClosing?.()) return yield* Effect.failCause(startTurnResult.cause);
      const error = Cause.hasInterruptsOnly(startTurnResult.cause)
        ? new RunExecutorError({
            code: "Runtime:DispatchFailed",
            message: "派发回合在启动前被中断",
          })
        : (() => {
            const squashed = Cause.squash(startTurnResult.cause);
            if (squashed instanceof RunExecutorError) {
              return squashed;
            }
            return new RunExecutorError({
              code: "Runtime:DispatchFailed",
              message: squashed instanceof Error ? squashed.message : String(squashed),
              cause: squashed,
            });
          })();

      yield* Semaphore.withPermit(
        active.lock,
        Effect.gen(function* () {
          if (active.status === "terminal") {
            return;
          }
          const finishedAt = state.now();
          const errorInfo = toErrorInfo(error);
          const decision = (error.cause as ProviderSessionError | undefined)?.dispatchDecision;
          if (!decision || active.providerTurnId) yield* Effect.orDie(state.sessionManager.closeSession(active.threadId));
          yield* settleAttemptLocked(state, active, decision && !active.providerTurnId
            ? { kind: decision, at: finishedAt, error: errorInfo }
            : { kind: "possiblyDelivered", loss: { at: finishedAt, reason: active.providerTurnId ? "streamLost" : "ackLost" } }, finishedAt);
        }),
      );

      return yield* Effect.fail(error);
    }

    const providerTurnId = startTurnResult.value;
    let shouldInterruptNow = false;

    yield* Semaphore.withPermit(
      active.lock,
      Effect.gen(function* () {
        yield* promoteToRunningLocked(state, active, providerTurnId, state.now());
        if (active.cancelRequested && !active.interruptSent && active.status !== "terminal") {
          active.interruptSent = true;
          shouldInterruptNow = true;
        }
      }),
    );

    if (shouldInterruptNow) {
      yield* sendInterruptRpc(state, active, providerTurnId).pipe(Effect.ignore);
    }

    return {
      runId: input.runId,
      attemptId,
      providerSessionId: lease.providerSessionId,
      providerThreadId: lease.providerThreadId,
      providerTurnId,
    };
  });
}

function interruptAttempt(
  state: ExecutorState,
  input: { readonly threadId: ThreadId; readonly attemptId: AttemptId },
): Effect.Effect<void, RunExecutorError> {
  return Effect.gen(function* () {
    const active = state.activeAttempts.get(input.attemptId);
    if (!active || active.threadId !== input.threadId) {
      return yield* Effect.fail(
        new RunExecutorError({
          code: "Runtime:AttemptNotActive",
          message: `Attempt ${input.attemptId} 当前不在活动状态，无法中断`,
        }),
      );
    }

    const turnIdToInterrupt = yield* Semaphore.withPermit(
      active.lock,
      Effect.gen(function* () {
        if (active.status === "terminal") {
          return yield* Effect.fail(
            new RunExecutorError({
              code: "Runtime:AttemptNotActive",
              message: `Attempt ${input.attemptId} 已结束，无法中断`,
            }),
          );
        }

        active.cancelRequested = true;
        if (active.providerTurnId === undefined || active.interruptSent) {
          return undefined;
        }

        active.interruptSent = true;
        return active.providerTurnId;
      }),
    );

    if (turnIdToInterrupt === undefined) {
      return;
    }

    yield* sendInterruptRpc(state, active, turnIdToInterrupt);
  });
}

function cancelResult(runId: RunId, state: ReturnType<CancellationStore["read"]>): CancelRunResult | undefined {
  if (state.status === "cancelled") return { runId, status: "cancelled" };
  if (state.outcome === null) {
    if (state.delivery === "rejected") throw new RuntimeError("Runtime:CancelRejected");
    if (state.delivery === "unconfirmed") throw new RuntimeError("Runtime:CancelUnconfirmed");
    if (state.status === "running") {
      if (state.delivery !== null) return { runId, status: "requested" };
      return;
    }
  }
  throw new RuntimeError("Runtime:RunNotCancellable");
}

async function cancelRun(state: ExecutorState, store: CancellationStore, threadId: ThreadId, runId: RunId): Promise<CancelRunResult> {
  const observed = store.read(threadId, runId);
  const previous = cancelResult(runId, observed);
  if (previous) return previous;
  const active = observed.attemptId === null ? undefined : state.activeAttempts.get(observed.attemptId);
  if (!active || active.runId !== runId || active.threadId !== threadId) {
    throw new RuntimeError("Runtime:RunNotCancellable");
  }
  const delivery = await Effect.runPromise(Semaphore.withPermit(active.lock, Effect.gen(function* () {
    if (active.status !== "running" || active.providerTurnId === undefined || active.interruptSent) return;
    const target: CancelTarget = {
      threadId, runId, attemptId: active.attemptId, providerSessionId: active.providerSessionId,
      providerThreadId: active.providerThreadId, providerTurnId: active.providerTurnId,
    };
    const control = state.sessionManager.getActiveForControl(threadId, active.attemptId, target);
    if ((yield* Effect.result(control))._tag === "Failure" || !store.request(target, state.now())) return;
    active.cancelRequested = true;
    active.interruptSent = true;
    // Codex can ACK turn/start before it accepts interrupts. Keep the intent across that gap.
    const fiber = yield* Deferred.await(active.interruptReady).pipe(
      Effect.flatMap(ready => ready ? control.pipe(
        Effect.flatMap(runtime => runtime.interruptTurn(target)),
        Effect.timeout("10 seconds"),
        Effect.match({
          onSuccess: () => "acknowledged" as const,
          onFailure: error => "interruptRejected" in error && error.interruptRejected ? "rejected" as const : "unconfirmed" as const,
        }),
      ) : Effect.succeed("unconfirmed" as const)),
      Effect.tap(result => Effect.sync(() => store.recordDelivery(target, result, state.now()))),
      Effect.onInterrupt(() => Effect.sync(() => store.recordDelivery(target, "unconfirmed", state.now()))),
      Effect.forkIn(active.lease.scope),
    );
    return Deferred.isDoneUnsafe(active.interruptReady) ? fiber : undefined;
  })));
  if (delivery) await Effect.runPromise(Fiber.await(delivery));
  const result = cancelResult(runId, store.read(threadId, runId));
  if (!result) throw new RuntimeError("Runtime:RunNotCancellable");
  return result;
}

function respondToRuntimeRequest(
  state: ExecutorState,
  input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
    readonly response: ProviderRuntimeRequestResponseInput;
  },
): Effect.Effect<void, RunExecutorError> {
  return Effect.gen(function* () {
    const runtime = yield* state.sessionManager
      .getActiveForControl(input.threadId, input.attemptId)
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));

    yield* runtime
      .respondToRuntimeRequest(input.response)
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));
  });
}

function readThreadSnapshot(
  state: ExecutorState,
  input: { readonly threadId: ThreadId; readonly attemptId: AttemptId },
): Effect.Effect<ProviderThreadSnapshot, RunExecutorError> {
  return Effect.gen(function* () {
    const active = state.activeAttempts.get(input.attemptId);
    if (!active || active.threadId !== input.threadId) {
      return yield* Effect.fail(
        new RunExecutorError({
          code: "Runtime:AttemptNotActive",
          message: `Attempt ${input.attemptId} 当前不在活动状态，无法读取实时快照`,
        }),
      );
    }

    const runtime = yield* state.sessionManager
      .getActiveForControl(input.threadId, input.attemptId)
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));

    return yield* runtime
      .readThreadSnapshot({
        threadId: input.threadId,
        providerThreadId: active.providerThreadId,
      })
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));
  });
}

export function makeRunExecutor(options: RunExecutorOptions): RunExecutorShape {
  const createSessionManager = options.createSessionManager ?? makeProviderSessionManager;
  const state: ExecutorState = {
    options,
    now: options.now ?? (() => new Date().toISOString()),
    makeAttemptId: options.makeAttemptId ?? (() => randomUUID()),
    activeAttempts: new Map(),
    sessionManager: undefined as unknown as ProviderSessionManagerShape,
  };

  state.sessionManager = createSessionManager({
    onEvent: (eventInput) => handleSessionEvent(state, eventInput),
    onSessionBroken: (brokenInput) => handleSessionBroken(state, brokenInput),
  });

  return {
    steerTarget: (threadId, instanceId) => [...state.activeAttempts.values()].find(a => a.threadId === threadId &&
      (!instanceId || a.providerId === instanceId) && a.status === "running" && !a.cancelRequested && a.supportsSteer)?.runId,
    async steer(runId, prompt, signal) {
      const active = [...state.activeAttempts.values()].find(a => a.runId === runId);
      const turn = active?.providerTurnId;
      if (!active || active.status !== "running" || active.cancelRequested || !active.supportsSteer || !turn || active.requests.size || !active.lease.runtime.steerTurn) {
        throw new RuntimeError("Runtime:SteerUnavailable");
      }
      await Effect.runPromise(
        active.lease.runtime.steerTurn({ threadId: active.threadId, providerThreadId: active.providerThreadId,
          runId, attemptId: active.attemptId, providerTurnId: turn, prompt }).pipe(Effect.timeout("15 seconds")),
        signal ? { signal } : undefined,
      ).catch(() => { throw new RuntimeError("Runtime:SteerUnavailable"); });
    },
    listPendingRequests: threadId => [...state.activeAttempts.values()].filter(a => a.threadId === threadId).flatMap(a => [...a.requests.values()]),
    async respondToRuntimeRequest(threadId, requestId, body, signal) {
      const active = [...state.activeAttempts.values()].find(a => a.threadId === threadId && a.requests.has(requestId));
      if (!active) throw new RuntimeError("Runtime:RequestNotFound");
      const response = Semaphore.withPermit(active.lock, Effect.gen(function* () {
        const request = active.requests.get(requestId);
        if (active.status === "terminal" || !request) return yield* Effect.fail(new RuntimeError("Runtime:RequestNotFound"));
        const valid = request.kind === "approval"
          ? body.kind === "approval" && request.allowedDecisions.includes(body.decision)
          : body.kind === "user_input" && Object.keys(body.answers).length === request.questions.length &&
            request.questions.every(q => {
              if (!Object.hasOwn(body.answers, q.id)) return false;
              const answer = body.answers[q.id];
              return typeof answer === "string" ? !!answer.trim() : answer?.some(value => value.trim());
            });
        if (!valid) return yield* Effect.fail(new RuntimeError("Runtime:InvalidResponse"));
        const result = yield* Effect.result(respondToRuntimeRequest(state, {
          threadId, attemptId: active.attemptId, response: { requestId, ...body },
        }).pipe(Effect.timeout("15 seconds")));
        const removeRequest = () => {
          if (active.requests.get(requestId) !== request) return;
          projectItem(state, active, "request", requestId, state.now(), true);
          active.requests.delete(requestId);
          syncAwaitingRequest(state, active);
          state.options.liveHub?.updateRequests(active, [...active.requests.values()]);
        };
        if (result._tag === "Failure") {
          const failureCode = "code" in result.failure ? result.failure.code : undefined;
          const gone = ["SESSION_NOT_FOUND", "SESSION_OWNER_MISMATCH", "codex.request_not_found"]
            .some(code => failureCode === `Runtime:ControlRejected:${code}`);
          if (!gone) return yield* Effect.fail(new RuntimeError("Runtime:ResponseRejected"));
          removeRequest();
          return yield* Effect.fail(new RuntimeError("Runtime:RequestNotFound"));
        }
        removeRequest();
      }));
      const exit = await Effect.runPromiseExit(response, { signal });
      if (Exit.isFailure(exit)) {
        if (Cause.hasInterruptsOnly(exit.cause)) throw new RuntimeError("Runtime:ResponseRejected");
        throw Cause.squash(exit.cause);
      }
    },
    readLiveHistory: state.sessionManager.readLiveHistory,
    dispatchClaimed: (claim, providerThreadId) => dispatchRun(state, { ...claim, selection: claim.firstContext.selection, policy: claim.firstContext.policy, ...(providerThreadId === undefined ? {} : { providerThreadId }) }, true),
    dispatch: (input) => dispatchRun(state, input),
    interrupt: (input) => interruptAttempt(state, input),
    cancelRun: (store, threadId, runId) => cancelRun(state, store, threadId, runId),
    respondToRequest: (input) => respondToRuntimeRequest(state, input),
    readThreadSnapshot: (input) => readThreadSnapshot(state, input),
    closeSession: (threadId) => state.sessionManager.closeSession(threadId).pipe(Effect.ensuring(Effect.sync(() => {
      for (const a of state.activeAttempts.values()) if (a.threadId === threadId) a.requests.clear();
    }))),
    closeIdleSession: state.sessionManager.closeIdleSession,
    closeAll: state.sessionManager.closeAll.pipe(Effect.ensuring(Effect.sync(() => {
      for (const a of state.activeAttempts.values()) a.requests.clear();
    }))),
  };
}
