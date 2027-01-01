import { ReadOutcomes } from "../shared/read-outcomes.ts";
import { storeOperation } from "./retry-store.ts";
import { recordMessage } from "./message-recording.ts";
import type { ProviderSessionEvent, ProviderTurnRef, ProviderSessionError } from "@workloom/provider-core";
import { type ExecutorState, type ActiveAttempt, promoteToRunningLocked, projectItem, syncAwaitingRequest, settleAttemptLocked } from "./attempt-state.ts";
import type { ThreadId, ProviderSessionId, ProviderThreadId, CompactionObservationCapability } from "@workloom/contracts";
import type { AttemptOwner } from "./session-manager.ts";
import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";
import * as Deferred from "effect/Deferred";
import type * as Cause from "effect/Cause";

type TurnScopedSessionEvent = ProviderSessionEvent & ProviderTurnRef;

function isTurnScopedEvent(event: ProviderSessionEvent): event is TurnScopedSessionEvent {
  if (event.type === "insight.observed" || event.type === "session.notice" || event.type === "session.updated" || event.type === "thread.updated" || event.type === "compaction.updated") {
    return false;
  }
  if (event.type === "runtime_request.updated") {
    return event.scope === "turn";
  }
  return true;
}

type EventInput = {
  threadId: ThreadId;
  instanceId?: string;
  providerSessionId: ProviderSessionId;
  providerThreadId?: ProviderThreadId;
  compactionObservation?: CompactionObservationCapability;
  owner: AttemptOwner | undefined;
  event: ProviderSessionEvent;
};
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
  if (request.status === "pending" && state.options.store.answers.claimed(active.attemptId, request.id)) return;
  projectItem(state, active, "request", request.id, event.at, request.status !== "pending", request.kind);
  const before = active.requests.size;
  if (request.status === "pending") {
    const pending = { ...request, attemptId: active.attemptId, status: "pending" as const };
    if (pending.kind === "approval" && active.managedMode) {
      // The same decisions are displayed and checked under the attempt lock before delivery.
      const allowedDecisions = pending.allowedDecisions.filter(decision =>
        decision === "decline" || decision === "cancel" || (decision === "accept" && active.managedMode !== "read-only"));
      active.requests.set(request.id, { ...pending, allowedDecisions });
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
      active.observation?.activity(event.at);
      yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at);
      yield* Deferred.succeed(active.interruptReady, true);
    } else if (event.request.providerTurnId !== null && event.request.providerTurnId !== active.providerTurnId) return;
    projectRequest(state, active, event);
  }));
}

function projectTurnItem(state: ExecutorState, active: ActiveAttempt, event: TurnScopedSessionEvent) {
  switch (event.type) {
    case "reasoning.updated": return projectItem(state, active, "reasoning", event.reasoning.reasoningId, event.at, !event.reasoning.streaming);
    case "tool_call.updated": return projectItem(state, active, "tool_call", event.toolCall.toolCallId, event.at, event.toolCall.status !== "running", "tool");
    case "command_output.delta": return projectItem(state, active, "tool_call", event.toolCallId, event.at, false);
    case "message.updated":
      if (event.message.role === "assistant" && event.message.providerTurnId === event.providerTurnId) {
        active.observation?.assistant(event.at, event.message.text);
        if (event.message.stage !== "plan" && event.message.stage !== "process" && event.message.complete !== false)
          active.lastAnswer = event.message.text;
        projectItem(state, active, "assistant_message", event.message.messageId, event.at, !!event.message.complete);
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
    if ((event.type === "turn.usage" || event.type === "turn.terminal") && (event.usage || event.observation)) {
      if (event.providerSessionId !== active.providerSessionId) return;
      const { usage, observation, at, providerSessionId, providerTurnId } = event;
      yield* storeOperation(() => state.options.store.recordAttemptUsage?.({
        runId: active.runId, attemptId: active.attemptId,
        usage: usage ?? { status: "unknown", inputTokens: null, cachedReadTokens: null, outputTokens: null,
          cacheIncludedInInput: "unknown", costUsd: null, costSource: "unknown", updatedAt: at },
        observation: {
          ...(observation ?? {
            source: "unknown", kind: "unknown", scope: "unknown", actualModel: null, counters: null,
            eventId: [at, usage?.inputTokens, usage?.cachedReadTokens, usage?.outputTokens, usage?.costUsd].join(":"),
          }),
          session: providerSessionId, turn: providerTurnId, at,
        },
      })).pipe(Effect.catchDefect(() => Effect.logError("计量观测写入失败", { attemptId: active.attemptId })));
      if (event.type === "turn.usage") return;
    }
    if (event.type !== "turn.terminal" && (event.type !== "message.updated" ||
        (event.message.role === "assistant" && event.message.providerTurnId === event.providerTurnId))) {
      active.observation?.activity(event.at);
    }
    if (event.type === "message.updated" && state.options.store.records) {
      const update = event;
      const records = state.options.store.records;
      const recorded = yield* storeOperation(() => recordMessage(records, active, update));
      if (!recorded) return;
      event = recorded;
    }
    if (event.type === "tool_call.updated") {
      const call = event.toolCall;
      if (call.providerTurnId !== event.providerTurnId) return;
      const reads = active.readOutcomes ??= new ReadOutcomes();
      yield* storeOperation(() => state.options.store.records?.tool(active.threadId, active.attemptId, call, reads, event.at));
    }
    projectTurnItem(state, active, event);
    if (event.type === "turn.plan") {
      if (event.providerSessionId !== active.providerSessionId) return;
      const { plan, at, providerTurnId } = event;
      const snapshot = yield* storeOperation(() => state.options.store.recordPlanSnapshot?.({
        threadId: active.threadId,
        runId: active.runId,
        attemptId: active.attemptId,
        providerSessionId: active.providerSessionId,
        providerThreadId: active.providerThreadId,
        providerTurnId,
        plan,
        at,
      })).pipe(Effect.catchDefect(error => Effect.logWarning("记录任务计划快照失败", {
        threadId: active.threadId,
        runId: active.runId,
        attemptId: active.attemptId,
        error,
      }).pipe(Effect.as(null))));
      if (!snapshot) return;
      state.options.liveHub?.updatePlan(active.threadId, snapshot);
    } else {
      state.options.liveHub?.onSessionEvent({
        threadId: active.threadId,
        runId: active.runId,
        attemptId: active.attemptId,
        event,
        pendingRequests: [],
      });
    }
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
  if (event.type === "insight.observed") {
    const { sample } = event;
    if (input.instanceId && input.providerThreadId === event.providerThreadId &&
        sample.generation === input.providerSessionId && (sample.scope === "session" ||
          (active && sample.runId === active.runId && sample.attemptId === active.attemptId))) {
      state.options.observeInsight?.({ threadId, instanceId: input.instanceId, providerThreadId: event.providerThreadId, sample });
    }
    return Effect.void;
  }
  if (event.type === "runtime_request.updated") {
    return handleRequest(state, input, active, event);
  }
  if (event.type === "session.notice") state.options.liveHub?.onNotice(threadId, event.notice);
  if (event.type === "compaction.updated") {
    const instanceId = active?.providerId ?? input.instanceId;
    const capability = active?.compactionObservation ?? input.compactionObservation ?? "unknown";
    const sessionMatchesEvent =
      active !== undefined &&
      active.providerThreadId === event.providerThreadId &&
      (event.runId === undefined || event.runId === active.runId) &&
      (event.attemptId === undefined || event.attemptId === active.attemptId) &&
      (event.providerTurnId === undefined || active.providerTurnId === event.providerTurnId);

    const attributedRunId = event.runId ?? (sessionMatchesEvent ? active.runId : undefined);
    const attributedAttemptId = event.attemptId ?? (sessionMatchesEvent ? active.attemptId : undefined);

    const recordEffect = instanceId
      ? Effect.try(() =>
        state.options.store.recordCompaction?.({
          threadId,
          instanceId,
          providerThreadId: event.providerThreadId,
          ...(attributedRunId && { runId: attributedRunId }),
          ...(attributedAttemptId && { attemptId: attributedAttemptId }),
          ...(event.providerTurnId && { providerTurnId: event.providerTurnId }),
          ...(event.compactionId && { compactionId: event.compactionId }),
          phase: event.phase,
          capability,
          ...(event.summary && { summary: event.summary }),
          ...(event.errorMessage && { errorMessage: event.errorMessage }),
          at: event.at,
        }),
      ).pipe(
        Effect.catch(error =>
          Effect.logWarning("记录上下文压缩事件失败", {
            threadId,
            instanceId,
            providerThreadId: event.providerThreadId,
            phase: event.phase,
            error,
          }).pipe(Effect.as(true)),
        ),
      )
      : Effect.logWarning("压缩事件缺少实例身份，未能持久化", {
        threadId,
        providerThreadId: event.providerThreadId,
        phase: event.phase,
      }).pipe(Effect.as(true));

    return Effect.gen(function* () {
      const recorded = yield* recordEffect;
      if (recorded !== false) {
        const label = event.phase === "started" ? "上下文压缩已开始"
          : event.phase === "completed" ? "上下文压缩已完成"
          : event.phase === "cancelled" ? "上下文压缩已取消"
          : "上下文压缩失败";
        state.options.liveHub?.onNotice(threadId, {
          noticeId: JSON.stringify(["compaction", event.providerThreadId, event.compactionId ?? event.providerTurnId ?? event.at, event.phase]),
          source: "provider",
          level: event.phase === "failed" ? "warning" : "info",
          title: label,
          message: event.errorMessage ?? event.summary ?? (instanceId ? `${label} (${instanceId})` : label),
        });
      }
      yield* notifyStore(
        state,
        input,
        sessionMatchesEvent ? { runId: active.runId, attemptId: active.attemptId } : undefined,
      );
    });
  }
  if (!isTurnScopedEvent(event)) return notifyStore(state, input);
  const turn = { runId: event.runId, attemptId: event.attemptId };
  if (!active || !matchesTurn(active, event)) {
    // A final message can follow its terminal receipt on the same subscription.
    // Never reopen execution or accept a detached generation.
    const records = state.options.store.records;
    if (!input.owner && records && event.type === "message.updated" && event.threadId === threadId &&
        input.providerThreadId === event.providerThreadId && input.providerSessionId === event.providerSessionId &&
        (event.lifecycle?.complete ?? event.message.complete)) {
      return storeOperation(() => recordMessage(records, { threadId, attemptId: event.attemptId,
        providerSessionId: input.providerSessionId }, event, true)).pipe(Effect.andThen(notifyStore(state, input, turn)));
    }
    return notifyStore(state, input, turn);
  }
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
