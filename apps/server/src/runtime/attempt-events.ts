import type { ProviderSessionEvent, ProviderTurnRef, ProviderSessionError } from "@workloom/provider-core";
import { type ExecutorState, type ActiveAttempt, promoteToRunningLocked, projectItem, syncAwaitingRequest, settleAttemptLocked } from "./attempt-state.ts";
import type { ThreadId, ProviderSessionId } from "@workloom/contracts";
import type { AttemptOwner } from "./session-manager.ts";
import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";
import * as Deferred from "effect/Deferred";
import type * as Cause from "effect/Cause";

type TurnScopedSessionEvent = ProviderSessionEvent & ProviderTurnRef;

function isTurnScopedEvent(event: ProviderSessionEvent): event is TurnScopedSessionEvent {
  if (event.type === "session.notice" || event.type === "session.updated" || event.type === "thread.updated" || event.type === "compaction.updated") {
    return false;
  }
  if (event.type === "runtime_request.updated") {
    return event.scope === "turn";
  }
  return true;
}

type EventInput = { threadId: ThreadId; providerSessionId: ProviderSessionId; owner: AttemptOwner | undefined; event: ProviderSessionEvent };
type RequestEvent = Extract<ProviderSessionEvent, { type: "runtime_request.updated" }>;

function ownedAttempt(state: ExecutorState, input: Pick<EventInput, "threadId" | "providerSessionId" | "owner">) {
  const active = input.owner && state.activeAttempts.get(input.owner.attemptId);
  return active && active.threadId === input.threadId && active.runId === input.owner?.runId &&
    active.providerSessionId === input.providerSessionId ? active : undefined;
}

function matchesTurn(active: ActiveAttempt, event: ProviderTurnRef) {
  return event.threadId === active.threadId && event.runId === active.runId &&
    event.attemptId === active.attemptId && event.providerThreadId === active.providerThreadId;
}

function projectRequest(state: ExecutorState, active: ActiveAttempt, event: RequestEvent) {
  const request = event.request;
  projectItem(state, active, "request", request.id, event.at, request.status !== "pending");
  const before = active.requests.size;
  if (request.status === "pending") {
    const pending = { ...request, attemptId: active.attemptId, status: "pending" as const };
    if (pending.kind === "approval" && state.options.delegations?.managedChild(active.threadId)) {
      active.requests.set(request.id, { ...pending, allowedDecisions: pending.allowedDecisions.filter(
        decision => decision !== "acceptAlways" && decision !== "acceptForSession") });
    } else active.requests.set(request.id, pending);
  } else active.requests.delete(request.id);
  syncAwaitingRequest(state, active);
  if (active.requests.size !== before) state.options.onPendingRequestsChanged?.(active.threadId);
  state.options.liveHub?.updateRequests(active, [...active.requests.values()]);
}

function applyRequest(state: ExecutorState, active: ActiveAttempt, event: RequestEvent) {
  return Semaphore.withPermit(active.lock, Effect.gen(function* () {
    if (active.status === "terminal" || event.request.providerSessionId !== active.providerSessionId) return;
    if (event.scope === "turn") {
      if (!matchesTurn(active, event) || event.request.providerTurnId !== event.providerTurnId ||
          (active.providerTurnId !== undefined && active.providerTurnId !== event.providerTurnId)) return;
      yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at);
      yield* Deferred.succeed(active.interruptReady, true);
    } else if (event.request.providerTurnId !== null && event.request.providerTurnId !== active.providerTurnId) return;
    projectRequest(state, active, event);
  }));
}

function projectTurnItem(state: ExecutorState, active: ActiveAttempt, event: TurnScopedSessionEvent) {
  switch (event.type) {
    case "reasoning.updated": return projectItem(state, active, "reasoning", event.reasoning.reasoningId, event.at, !event.reasoning.streaming);
    case "tool_call.updated": return projectItem(state, active, "tool_call", event.toolCall.toolCallId, event.at, event.toolCall.status !== "running");
    case "command_output.delta": return projectItem(state, active, "tool_call", event.toolCallId, event.at, false);
    case "message.updated":
      if (event.message.role === "assistant" && event.message.providerTurnId === event.providerTurnId) {
        active.lastAnswer = event.message.text;
        projectItem(state, active, "assistant_message", event.message.messageId, event.at, false);
      }
  }
}

function finishTurn(state: ExecutorState, active: ActiveAttempt, event: Extract<TurnScopedSessionEvent, { type: "turn.terminal" }>) {
  const observation = { kind: "terminal" as const, ...(event.adoptedSkills && { adoptedSkills: event.adoptedSkills }), ...(event.usage && { usage: event.usage }), turnId: event.providerTurnId,
    startedAt: active.startedAt ?? event.startedAt ?? null, observedAt: event.at, endedAt: event.endedAt ?? null };
  return settleAttemptLocked(state, active, event.status === "failed"
    ? { ...observation, outcome: "failed", error: event.error }
    : { ...observation, outcome: event.status }, event.at);
}

function applyTurn(state: ExecutorState, active: ActiveAttempt, event: TurnScopedSessionEvent) {
  return Semaphore.withPermit(active.lock, Effect.gen(function* () {
    if (active.status === "terminal" || (active.providerTurnId !== undefined && active.providerTurnId !== event.providerTurnId)) return;
    if (event.type === "turn.usage") {
      try { state.options.store.recordAttemptUsage?.({ runId: active.runId, attemptId: active.attemptId, usage: event.usage }); }
      catch { /* non-fatal: usage telemetry must not interrupt turn execution */ }
      return;
    }
    projectTurnItem(state, active, event);
    state.options.liveHub?.onSessionEvent({ threadId: active.threadId, runId: active.runId, attemptId: active.attemptId, event, pendingRequests: [] });
    if (event.type === "turn.terminal") return yield* finishTurn(state, active, event);
    if (event.type === "turn.started" || active.status === "dispatching") {
      yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at, event.type === "turn.started" ? event.startedAt : null);
    }
    yield* Deferred.succeed(active.interruptReady, true);
  }));
}

function notifyStore(state: ExecutorState, { threadId, event }: EventInput, turn?: AttemptOwner) {
  return state.options.onSessionEvent?.({ threadId, event, ...turn }) ?? Effect.void;
}

function handleRequest(state: ExecutorState, input: EventInput, active: ActiveAttempt | undefined, event: RequestEvent) {
  if (!active || active.providerSessionId !== event.providerSessionId) return notifyStore(state, input);
  const turn = event.scope === "turn" ? { runId: event.runId, attemptId: event.attemptId } : undefined;
  return applyRequest(state, active, event).pipe(Effect.andThen(notifyStore(state, input, turn)));
}

export function handleSessionEvent(state: ExecutorState, input: EventInput): Effect.Effect<void> {
  const { threadId, event } = input;
  const active = ownedAttempt(state, input);
  if (event.type === "runtime_request.updated") {
    return handleRequest(state, input, active, event);
  }
  if (event.type === "session.notice") state.options.liveHub?.onNotice(threadId, event.notice);
  if (event.type === "compaction.updated") {
    const instanceId = active?.providerId ?? input.owner?.attemptId;
    if (active) {
      try {
        state.options.store.recordCompaction?.({
          threadId,
          instanceId: active.providerId,
          providerThreadId: event.providerThreadId,
          runId: event.runId ?? active.runId,
          attemptId: event.attemptId ?? active.attemptId,
          ...(event.compactionId && { compactionId: event.compactionId }),
          phase: event.phase,
          capability: active.compactionObservation ?? "unknown",
          ...(event.summary && { summary: event.summary }),
          ...(event.errorMessage && { errorMessage: event.errorMessage }),
          at: event.at,
        });
      } catch { /* non-fatal: compaction telemetry must not interrupt turn execution */ }
    }
    const label = event.phase === "started" ? "上下文压缩已开始"
      : event.phase === "completed" ? "上下文压缩已完成"
      : event.phase === "cancelled" ? "上下文压缩已取消"
      : "上下文压缩失败";
    state.options.liveHub?.onNotice(threadId, {
      noticeId: JSON.stringify(["compaction", event.providerThreadId, event.compactionId ?? event.at, event.phase]),
      source: "provider",
      level: event.phase === "failed" ? "warning" : "info",
      title: label,
      message: event.errorMessage ?? event.summary ?? (instanceId ? `${label} (${instanceId})` : label),
    });
    return notifyStore(state, input, active ? { runId: active.runId, attemptId: active.attemptId } : undefined);
  }
  if (!isTurnScopedEvent(event)) return notifyStore(state, input);
  const turn = { runId: event.runId, attemptId: event.attemptId };
  if (!active || !matchesTurn(active, event)) return notifyStore(state, input, turn);
  return Effect.gen(function* () {
    yield* notifyStore(state, input, turn);
    yield* applyTurn(state, active, event);
  });
}

export function handleSessionBroken(
  state: ExecutorState,
  input: {
    readonly threadId: ThreadId;
    readonly providerSessionId: ProviderSessionId;
    readonly owner: AttemptOwner | undefined;
    readonly cause: Cause.Cause<ProviderSessionError> | undefined;
  },
): Effect.Effect<void> {
  const active = ownedAttempt(state, input);
  if (!active) return Effect.void;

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
