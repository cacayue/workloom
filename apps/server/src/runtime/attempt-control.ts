import { attemptLinks, measureRun } from "./run-measurement.ts";
import { ProviderSessionError, SESSION_ERROR_CODES, type ProviderTurnInput, type ResolvedProviderAttachment } from "@workloom/provider-core";
import * as Exit from "effect/Exit";
import * as Cause from "effect/Cause";
import { type ExecutorState, type ActiveAttempt, projectItem, syncAwaitingRequest } from "./attempt-state.ts";
import { executionTargetKey, type ThreadId, type RunId, type CancelRunResult, type ModelSelection, type PendingRequest, type RespondRuntimeRequestBody, type RuntimeRequestAnswer, type RuntimeRequestDecisionRecord } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { RuntimeError } from "../shared/runtime-errors.ts";
import * as Semaphore from "effect/Semaphore";
import type { CancellationStore, CancelTarget } from "../shared/ports/runtime-stores.ts";
import * as Deferred from "effect/Deferred";
import * as Fiber from "effect/Fiber";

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

export type AnswerAuthority = ({ by: "user" } | { by: "agent"; parentRunId: RunId }) & {
  readonly recheck: () => Promise<void>;
};

function checkAnswer(state: ExecutorState, active: ActiveAttempt, request: PendingRequest, body: RespondRuntimeRequestBody, authority: AnswerAuthority) {
  if (active.status === "terminal" || active.cancelRequested || state.activeAttempts.get(active.attemptId) !== active ||
      active.requests.get(request.id) !== request || request.attemptId !== active.attemptId ||
      request.providerSessionId !== active.providerSessionId ||
      (request.providerTurnId !== null && request.providerTurnId !== active.providerTurnId)) {
    throw new RuntimeError("Runtime:RequestExpired");
  }
  if (authority.by === "agent" && (request.kind !== "user_input" || request.questions.some(q => q.isSecret)))
    throw new RuntimeError("Runtime:InvalidResponse");
  if (!validResponse(request, body)) throw new RuntimeError("Runtime:InvalidResponse");
}

function retireRequest(state: ExecutorState, active: ActiveAttempt, request: PendingRequest, result: "resolved" | "unknown" | "gone" | "retry") {
  if (active.requests.get(request.id) !== request) return;
  // A concurrent click waiting for this lock belongs to the old submission, not a new decision.
  if (result === "retry") active.requests.set(request.id, { ...request });
  else active.requests.delete(request.id);
  try {
    syncAwaitingRequest(state, active, result === "unknown" || result === "retry");
    if (result === "resolved" || result === "gone") projectItem(state, active, "request", request.id, state.now(), true, request.kind);
  } catch {
    // A projection failure cannot undo the claim or replace the answer's actual outcome.
    console.warn("Request status refresh failed", { attemptId: active.attemptId, result });
  } finally {
    state.options.onPendingRequestsChanged?.(active.threadId);
    state.options.liveHub?.updateRequests(active, [...active.requests.values()]);
  }
}

function requestGone(failure: ProviderSessionError) {
  return failure.code === SESSION_ERROR_CODES.SessionNotFound || failure.code === SESSION_ERROR_CODES.SessionOwnerMismatch ||
    failure.code === "codex.request_not_found";
}

function finishAnswer(state: ExecutorState, active: ActiveAttempt, request: PendingRequest, id: number,
  result: Exit.Exit<RuntimeRequestDecisionRecord, unknown>) {
  const answers = state.options.store.answers;
  let status: "resolved" | "gone" | "retry" | "unknown" = "unknown";
  try {
    if (Exit.isSuccess(result)) {
      answers.record(id, result.value);
      status = "resolved";
      return result.value;
    }
    const failure = Cause.squash(result.cause);
    if (failure instanceof ProviderSessionError) {
      if (requestGone(failure)) {
        answers.reject(id, "notSent");
        status = "gone";
      } else if (failure.dispatchDecision) {
        answers.reject(id, failure.dispatchDecision);
        status = "retry";
      }
    }
  } catch {
    // A failed local write is not evidence that delivery failed. The durable claim stays closed.
    console.warn("Request answer needs reconciliation", { id });
  } finally {
    retireRequest(state, active, request, status);
  }
  if (status === "gone") throw new RuntimeError("Runtime:RequestNotFound");
  if (status === "retry") throw new RuntimeError("Runtime:ResponseRejected");
  throw new RuntimeError("Runtime:OutcomeUnknown");
}

export async function respondToPendingRequest(state: ExecutorState, threadId: ThreadId, requestId: string,
  body: RespondRuntimeRequestBody, authority: AnswerAuthority, signal?: AbortSignal): Promise<RuntimeRequestDecisionRecord> {
  const { attemptId, ...answer } = body;
  const active = state.activeAttempts.get(attemptId);
  const request = active?.requests.get(requestId);
  if (!active || active.threadId !== threadId || !request) throw new RuntimeError("Runtime:RequestExpired");

  const response = Semaphore.withPermit(active.lock, Effect.gen(function* () {
    yield* Effect.promise(authority.recheck);
    checkAnswer(state, active, request, body, authority);
    const control = yield* Effect.result(state.sessionManager.getActiveForControl(threadId, attemptId, active));
    if (control._tag === "Failure") {
      if (!requestGone(control.failure)) throw new RuntimeError("Runtime:ResponseRejected");
      retireRequest(state, active, request, "gone");
      throw new RuntimeError("Runtime:RequestNotFound");
    }
    return yield* Effect.uninterruptibleMask(restore => Effect.gen(function* () {
      if (signal?.aborted) throw new RuntimeError("Runtime:ResponseRejected");
      let id: number;
      try {
        id = state.options.store.answers.reserve({
          threadId, runId: active.runId, attemptId, requestId, kind: request.kind, startedAt: state.now(),
          parentRunId: authority.by === "agent" ? authority.parentRunId : null,
          providerThreadId: active.providerThreadId, providerSessionId: active.providerSessionId, providerTurnId: request.providerTurnId,
        });
      } catch (error) {
        if (error instanceof RuntimeError) throw error;
        throw new RuntimeError("Runtime:ResponseRejected");
      }
      // Only the external call is interruptible. A lost reply must still withdraw the actionable card.
      const send = Effect.suspend(() => control.success.respondToRuntimeRequest({ ...answer, requestId }));
      const measured = measureRun(state.options.measurement, "answer", attemptLinks(active), send.pipe(Effect.timeout("15 seconds")));
      const result = yield* Effect.exit(restore(measured).pipe(
        Effect.map(() => buildRequestDecisionRecord(request, answer, active, authority.by, state.now())),
      ));
      return finishAnswer(state, active, request, id, result);
    }));
  }));
  const exit = await Effect.runPromiseExit(response, { signal });
  if (Exit.isFailure(exit)) {
    if (Cause.hasInterruptsOnly(exit.cause)) throw new RuntimeError("Runtime:OutcomeUnknown");
    throw Cause.squash(exit.cause);
  }
  return exit.value;
}
