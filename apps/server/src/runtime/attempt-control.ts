import { attemptLinks, measureRun } from "./run-measurement.ts";
import { SESSION_ERROR_CODES, type ProviderTurnInput, type ResolvedProviderAttachment } from "@workloom/provider-core";
import * as Exit from "effect/Exit";
import * as Cause from "effect/Cause";
import { type ExecutorState, type ActiveAttempt, mapSessionError, projectItem, syncAwaitingRequest } from "./attempt-state.ts";
import { executionTargetKey, type ThreadId, type AttemptId, type RunId, type CancelRunResult, type ModelSelection, type PendingRequest, type RuntimeRequestAnswer, type RuntimeRequestDecisionRecord } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { RUN_EXECUTOR_ERROR_CODES, RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
import * as Semaphore from "effect/Semaphore";
import type { CancellationStore, CancelTarget } from "../shared/ports/runtime-stores.ts";
import * as Deferred from "effect/Deferred";
import * as Fiber from "effect/Fiber";
import type { ProviderRuntimeRequestResponseInput } from "@workloom/provider-core";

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
  if (observed.status === "queued" && !observed.attemptId && store.cancelQueued(threadId, runId, state.now())) {
    state.options.onSettled?.(threadId, true);
    return { runId, status: "cancelled" };
  }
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

export function steerTarget(
  state: ExecutorState,
  threadId: ThreadId,
  target?: ModelSelection | string,
  expectedRunId?: RunId,
) {
  return [...state.activeAttempts.values()].find(a => a.threadId === threadId &&
      (expectedRunId === undefined || a.runId === expectedRunId) &&
      (target === undefined
        ? true
        : typeof target === "string"
          ? a.providerId === target
          : executionTargetKey(a.selection) === executionTargetKey(target)) &&
      a.status === "running" && !a.cancelRequested && a.supportsSteer)?.runId;
}

export async function steer(state: ExecutorState, runId: RunId, prompt: string, signal?: AbortSignal, attachments?: readonly ResolvedProviderAttachment[], skills?: ProviderTurnInput["skills"]) {
  const active = [...state.activeAttempts.values()].find(a => a.runId === runId);
  const turn = active?.providerTurnId;
  if (!active || !turn || !active.supportsSteer) {
    throw new RuntimeError("Runtime:SteerUnavailable");
  }
  const control = await Effect.runPromiseExit(state.sessionManager.getActiveForControl(active.threadId, active.attemptId, active));
  if (Exit.isFailure(control) || !control.value.steerTurn || signal?.aborted ||
      state.activeAttempts.get(active.attemptId) !== active || active.providerTurnId !== turn ||
      active.status !== "running" || active.cancelRequested || active.requests.size)
    throw new RuntimeError("Runtime:SteerUnavailable");
  const exit = await Effect.runPromiseExit(
    control.value.steerTurn({ threadId: active.threadId, providerThreadId: active.providerThreadId,
      runId, attemptId: active.attemptId, providerTurnId: turn, prompt, ...(skills?.length && { skills }), ...(attachments?.length && { attachments }) }).pipe(Effect.timeout("15 seconds")),
    signal ? { signal } : undefined,
  );
  if (Exit.isFailure(exit)) {
    const error = Cause.squash(exit.cause);
    if (error instanceof Error && "dispatchDecision" in error && (error.dispatchDecision === "rejected" || error.dispatchDecision === "notSent")) throw new RuntimeError("Runtime:SteerUnavailable");
    throw new RuntimeError("Runtime:OutcomeUnknown");
  }
}

function validResponse(request: PendingRequest, body: RuntimeRequestAnswer) {
  return request.kind === "approval"
    ? body.kind === "approval" && request.allowedDecisions.includes(body.decision)
    : body.kind === "user_input" && Object.keys(body.answers).length === request.questions.length &&
      request.questions.every(q => {
        if (!Object.hasOwn(body.answers, q.id)) return false;
        const answer = body.answers[q.id];
        return typeof answer === "string" ? !!answer.trim() : answer?.some(value => value.trim());
      });
}

function buildRequestDecisionRecord(
  request: PendingRequest,
  answer: RuntimeRequestAnswer,
  active: Pick<ActiveAttempt, "runId" | "attemptId">,
  decidedBy: "user" | "agent",
  decidedAt: string,
): RuntimeRequestDecisionRecord {
  const outcome = answer.kind === "user_input"
    ? "answered"
    : answer.decision === "decline"
      ? "declined"
      : answer.decision === "cancel"
        ? "cancelled"
        : "allowed";
  const hasSecretQuestion = request.kind === "user_input" && request.questions.some(q => q.isSecret);
  const rawSummary = request.kind === "approval"
    ? request.prompt
    : hasSecretQuestion
      ? undefined
      : (request.questions[0]?.header || request.questions[0]?.prompt);
  const promptSummary = rawSummary?.replace(/\s+/g, " ").trim().slice(0, 240) || undefined;
  return {
    requestId: request.id,
    runId: active.runId,
    attemptId: active.attemptId,
    kind: request.kind,
    outcome,
    ...(answer.kind === "approval" && { approvalDecision: answer.decision }),
    ...(promptSummary && { promptSummary }),
    decidedBy,
    decidedAt,
  };
}

export async function respondToPendingRequest(state: ExecutorState, threadId: ThreadId, requestId: string, body: RuntimeRequestAnswer & { readonly attemptId?: AttemptId }, signal?: AbortSignal, validateAgent?: () => void): Promise<RuntimeRequestDecisionRecord | undefined> {
  const { attemptId, ...answer } = body;
  const active = attemptId === undefined
    ? [...state.activeAttempts.values()].find(a => a.threadId === threadId && a.requests.has(requestId))
    : state.activeAttempts.get(attemptId);
  if (attemptId !== undefined && (!active || active.threadId !== threadId || !active.requests.has(requestId))) {
    throw new RuntimeError("Runtime:RequestExpired");
  }
  if (!active) throw new RuntimeError("Runtime:RequestNotFound");
  const response = Semaphore.withPermit(active.lock, Effect.gen(function* () {
    const request = active.requests.get(requestId);
    if (active.status === "terminal" || active.cancelRequested || !request) return yield* Effect.fail(new RuntimeError("Runtime:RequestNotFound"));
    if (request.attemptId !== active.attemptId || request.providerSessionId !== active.providerSessionId) {
      return yield* Effect.fail(new RuntimeError("Runtime:RequestExpired"));
    }
    if (body.kind === "user_input" && request.kind === "user_input" && request.questions.some(q => q.isSecret) && validateAgent)
      return yield* Effect.fail(new RuntimeError("Runtime:InvalidResponse"));
    validateAgent?.();
    if (!validResponse(request, body)) return yield* Effect.fail(new RuntimeError("Runtime:InvalidResponse"));
    const result = yield* Effect.result(measureRun(state.options.measurement, "answer", attemptLinks(active), respondToRuntimeRequest(state, {
      threadId, attemptId: active.attemptId, response: { requestId, ...answer },
    }).pipe(Effect.timeout("15 seconds"))));
    const removeRequest = () => {
      if (active.requests.get(requestId) !== request) return;
      projectItem(state, active, "request", requestId, state.now(), true, result._tag === "Success" ? request.kind : undefined);
      active.requests.delete(requestId);
      syncAwaitingRequest(state, active);
      state.options.onPendingRequestsChanged?.(active.threadId);
      state.options.liveHub?.updateRequests(active, [...active.requests.values()]);
    };
    if (result._tag === "Failure") {
      const failure = result.failure;
      const gone = failure instanceof RunExecutorError && failure.baseCode === RUN_EXECUTOR_ERROR_CODES.ControlRejected &&
        (failure.detailCode === SESSION_ERROR_CODES.SessionNotFound || failure.detailCode === SESSION_ERROR_CODES.SessionOwnerMismatch ||
          failure.detailCode === "codex.request_not_found");
      if (!gone) return yield* Effect.fail(new RuntimeError("Runtime:ResponseRejected"));
      removeRequest();
      return yield* Effect.fail(new RuntimeError("Runtime:RequestNotFound"));
    }
    let recorded: RuntimeRequestDecisionRecord | undefined;
    try {
      const decision = buildRequestDecisionRecord(
        request,
        answer,
        active,
        validateAgent ? "agent" : "user",
        state.now(),
      );
      recorded = state.options.store.recordRequestDecision?.({ threadId, decision }) ?? undefined;
    } catch (error) {
      yield* Effect.logWarning("记录请求决策回执失败", {
        threadId,
        runId: active.runId,
        attemptId: active.attemptId,
        requestId,
        error,
      });
    }
    removeRequest();
    return recorded;
  }));
  const exit = await Effect.runPromiseExit(response, { signal });
  if (Exit.isFailure(exit)) {
    if (Cause.hasInterruptsOnly(exit.cause)) throw new RuntimeError("Runtime:ResponseRejected");
    throw Cause.squash(exit.cause);
  }
  return exit.value;
}
