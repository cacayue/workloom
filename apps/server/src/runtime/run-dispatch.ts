import type { ResolvedProviderAttachment } from "@workloom/provider-core";
import type { ThreadId, RunId, ModelSelection, ProviderThreadId, AttemptId, ProviderSessionId, ProviderTurnId } from "@workloom/contracts";
import { type ProviderRuntimePolicy, buildRuntimeInfoBlock, selectionReasoningEffort, type ProviderSessionError } from "@workloom/provider-core";
import {
  type ExecutorState,
  toErrorInfo,
  mapSessionError,
  type ActiveAttempt,
  settleAttemptLocked,
  promoteToRunningLocked,
} from "./attempt-state.ts";
import * as Effect from "effect/Effect";
import { RunExecutorError } from "../shared/runtime-errors.ts";
import type { DispatchIntent } from "../shared/ports/runtime-stores.ts";
import * as Semaphore from "effect/Semaphore";
import * as Deferred from "effect/Deferred";
import * as Exit from "effect/Exit";
import * as Cause from "effect/Cause";
import { sendInterruptRpc } from "./attempt-control.ts";

export interface DispatchRunInput {
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly prompt: string;
  readonly attachments?: readonly ResolvedProviderAttachment[];
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
  readonly providerThreadId?: ProviderThreadId;
  readonly attemptId?: AttemptId;
}

export interface DispatchRunResult {
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
  readonly providerTurnId: ProviderTurnId;
}

function prepareAttempt(
  state: ExecutorState,
  input: DispatchRunInput,
  claimed = false,
) {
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

    return active;
  });
}

function dispatchError(cause: Cause.Cause<RunExecutorError>) {
  if (Cause.hasInterruptsOnly(cause)) return new RunExecutorError({ code: "Runtime:DispatchFailed", message: "派发回合在启动前被中断" });
  const error = Cause.squash(cause);
  return error instanceof RunExecutorError ? error : new RunExecutorError({
    code: "Runtime:DispatchFailed", message: error instanceof Error ? error.message : String(error), cause: error,
  });
}

function rejectStart(state: ExecutorState, active: ActiveAttempt, cause: Cause.Cause<RunExecutorError>) {
  if (state.options.isHostClosing?.()) return Effect.failCause(cause);
  const error = dispatchError(cause);
  return Semaphore.withPermit(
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
  ).pipe(Effect.andThen(Effect.fail(error)));
}

function acknowledgeStart(state: ExecutorState, active: ActiveAttempt, providerTurnId: ProviderTurnId) {
  return Effect.gen(function* () {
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

  });
}

export function dispatchRun(state: ExecutorState, input: DispatchRunInput, claimed = false): Effect.Effect<DispatchRunResult, RunExecutorError> {
  return Effect.gen(function* () {
    const active = yield* prepareAttempt(state, input, claimed);
    const { attemptId, lease } = active;
    const startTurnResult = yield* Effect.exit(
      lease.runtime
        .startTurn({
          threadId: input.threadId,
          providerThreadId: lease.providerThreadId,
          runId: input.runId,
          attemptId,
          prompt: input.prompt,
          ...(input.attachments && { attachments: input.attachments }),
          hostInstructions: [buildRuntimeInfoBlock({
            harness: lease.runtime.driverKind === "codex" ? "Codex" : lease.runtime.driverKind === "pi" ? "Pi" : lease.runtime.driverKind,
            modelSlug: input.selection.model,
            reasoningEffort: selectionReasoningEffort(input.selection),
            runtimeMode: input.policy.runtimeMode,
          })],
        })
        .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:DispatchFailed"))),
    );

    if (Exit.isFailure(startTurnResult)) return yield* rejectStart(state, active, startTurnResult.cause);

    const providerTurnId = startTurnResult.value;
    yield* acknowledgeStart(state, active, providerTurnId);

    return {
      runId: input.runId,
      attemptId,
      providerSessionId: lease.providerSessionId,
      providerThreadId: lease.providerThreadId,
      providerTurnId,
    };
  });
}
