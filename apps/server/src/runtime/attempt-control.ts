import type { ResolvedProviderAttachment } from "@workloom/provider-core";
import * as Exit from "effect/Exit";
import * as Cause from "effect/Cause";
import { type ExecutorState, type ActiveAttempt, mapSessionError, projectItem, syncAwaitingRequest } from "./attempt-state.ts";
import type { ProviderTurnId, ThreadId, AttemptId, RunId, CancelRunResult, PendingRequest, RespondRuntimeRequestBody } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
import * as Semaphore from "effect/Semaphore";
import type { CancellationStore, CancelTarget } from "../shared/ports/runtime-stores.ts";
import * as Deferred from "effect/Deferred";
import * as Fiber from "effect/Fiber";
import type { ProviderRuntimeRequestResponseInput } from "@workloom/provider-core";

export function sendInterruptRpc(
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

export function interruptAttempt(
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

function deliverInterrupt(state: ExecutorState, store: CancellationStore, active: ActiveAttempt, target: CancelTarget,
  control: ReturnType<ExecutorState["sessionManager"]["getActiveForControl"]>) {
  // Codex can ACK turn/start before it accepts interrupts. Keep the intent across that gap.
  return Deferred.await(active.interruptReady).pipe(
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
}

function requestInterrupt(state: ExecutorState, store: CancellationStore, active: ActiveAttempt) {
  const { runId, threadId } = active;
  return Semaphore.withPermit(active.lock, Effect.gen(function* () {
    if (active.status !== "running" || active.providerTurnId === undefined || active.interruptSent) return;
    const target: CancelTarget = {
      threadId, runId, attemptId: active.attemptId, providerSessionId: active.providerSessionId,
      providerThreadId: active.providerThreadId, providerTurnId: active.providerTurnId,
    };
    const control = state.sessionManager.getActiveForControl(threadId, active.attemptId, target);
    if ((yield* Effect.result(control))._tag === "Failure" || !store.request(target, state.now())) return;
    active.cancelRequested = true;
    active.interruptSent = true;
    const fiber = yield* deliverInterrupt(state, store, active, target, control);
    return Deferred.isDoneUnsafe(active.interruptReady) ? fiber : undefined;
  }));
}

export async function cancelRun(state: ExecutorState, store: CancellationStore, threadId: ThreadId, runId: RunId): Promise<CancelRunResult> {
  const observed = store.read(threadId, runId);
  const previous = cancelResult(runId, observed);
  if (previous) return previous;
  const active = observed.attemptId === null ? undefined : state.activeAttempts.get(observed.attemptId);
  if (!active || active.runId !== runId || active.threadId !== threadId) {
    throw new RuntimeError("Runtime:RunNotCancellable");
  }
  const delivery = await Effect.runPromise(requestInterrupt(state, store, active));
  if (delivery) await Effect.runPromise(Fiber.await(delivery));
  const result = cancelResult(runId, store.read(threadId, runId));
  if (!result) throw new RuntimeError("Runtime:RunNotCancellable");
  return result;
}

export function respondToRuntimeRequest(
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

export function steerTarget(state: ExecutorState, threadId: ThreadId, instanceId?: string) {
  return [...state.activeAttempts.values()].find(a => a.threadId === threadId &&
      (!instanceId || a.providerId === instanceId) && a.status === "running" && !a.cancelRequested && a.supportsSteer)?.runId;
}

export async function steer(state: ExecutorState, runId: RunId, prompt: string, signal?: AbortSignal, attachments?: readonly ResolvedProviderAttachment[]) {
  const active = [...state.activeAttempts.values()].find(a => a.runId === runId);
  const turn = active?.providerTurnId;
  if (!active || active.status !== "running" || active.cancelRequested || !active.supportsSteer || !turn || active.requests.size || !active.lease.runtime.steerTurn) {
    throw new RuntimeError("Runtime:SteerUnavailable");
  }
  await Effect.runPromise(
    active.lease.runtime.steerTurn({ threadId: active.threadId, providerThreadId: active.providerThreadId,
      runId, attemptId: active.attemptId, providerTurnId: turn, prompt, ...(attachments?.length && { attachments }) }).pipe(Effect.timeout("15 seconds")),
    signal ? { signal } : undefined,
  ).catch(() => { throw new RuntimeError("Runtime:SteerUnavailable"); });
}

function validResponse(request: PendingRequest, body: RespondRuntimeRequestBody) {
  return request.kind === "approval"
    ? body.kind === "approval" && request.allowedDecisions.includes(body.decision)
    : body.kind === "user_input" && Object.keys(body.answers).length === request.questions.length &&
      request.questions.every(q => {
        if (!Object.hasOwn(body.answers, q.id)) return false;
        const answer = body.answers[q.id];
        return typeof answer === "string" ? !!answer.trim() : answer?.some(value => value.trim());
      });
}

export async function respondToPendingRequest(state: ExecutorState, threadId: ThreadId, requestId: string, body: RespondRuntimeRequestBody, signal?: AbortSignal) {
  const active = [...state.activeAttempts.values()].find(a => a.threadId === threadId && a.requests.has(requestId));
  if (!active) throw new RuntimeError("Runtime:RequestNotFound");
  const response = Semaphore.withPermit(active.lock, Effect.gen(function* () {
    const request = active.requests.get(requestId);
    if (active.status === "terminal" || !request) return yield* Effect.fail(new RuntimeError("Runtime:RequestNotFound"));
    if (!validResponse(request, body)) return yield* Effect.fail(new RuntimeError("Runtime:InvalidResponse"));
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
}
