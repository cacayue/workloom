import type { InsightObservation } from "../shared/ports/conversation-insights.ts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { MeasurementRecorder } from "../shared/measurement-context.ts";
import type { SelectMount } from "../shared/ports/session-mount.ts";
import type { DelegationStore } from "../shared/ports/delegations.ts";
import type { ProviderTurnInput, HostInstructionBlock, ResolvedProviderAttachment } from "@workloom/provider-core";
import type { LiveStreamHub } from "./live-stream-hub.ts";
import type {
  ProviderDriverKind,
  ProviderInstanceId,
  ModelSelection,
  ThreadId,
  RunId,
  AttemptId,
  IsoDateTime,
  PendingRequest,
  RespondRuntimeRequestBody,
  RuntimeRequestDecisionRecord,
  ProviderThreadId,
  CancelRunResult,
} from "@workloom/contracts";
import * as Effect from "effect/Effect";
import type {
  ProviderAdapter,
  ProviderSessionEvent,
  ProviderSessionError,
} from "@workloom/provider-core";
import type { RunExecutorError } from "../shared/runtime-errors.ts";
import type { RuntimeExecutionStore, CancellationStore } from "../shared/ports/runtime-stores.ts";
import { makeProviderSessionManager, type ProviderSessionManagerShape } from "./session-manager.ts";
import type { ContinuityIntentMeta } from "./context-continuity.ts";
import { type DispatchRunResult, dispatchRun } from "./run-dispatch.ts";
import type { ActiveAttempt, ExecutorState } from "./attempt-state.ts";
import { randomUUID } from "node:crypto";
import { handleSessionEvent, handleSessionBroken } from "./attempt-events.ts";
import { type AnswerAuthority, cancelRun, respondToPendingRequest, steer, steerTarget } from "./attempt-control.ts";


export interface RunExecutorOptions {
  readonly measurement?: MeasurementRecorder;
  readonly mountSelector?: Effect.Effect<SelectMount>;
  readonly delegations?: DelegationStore;
  readonly onPendingRequestsChanged?: (threadId: ThreadId) => void;
  readonly resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string;
  readonly isHostClosing?: () => boolean;
  readonly onSettled?: (threadId: ThreadId, exitConfirmed: boolean, keepWarm?: boolean) => void;
  readonly onSessionClosed?: (threadId: ThreadId) => void;
  readonly liveHub?: LiveStreamHub;
  readonly resolveModel?: (typeof ProviderRegistry.Service)["resolveModel"];
  readonly resolveAdapter: (
    instanceId: ProviderInstanceId,
  ) => Effect.Effect<ProviderAdapter, RunExecutorError>;
  readonly store: RuntimeExecutionStore;
  readonly observeInsight?: (observation: InsightObservation) => void;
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
  readonly steerTarget: (threadId: string, target?: ModelSelection | string, expectedRunId?: RunId) => string | undefined;
  readonly steer: (runId: string, prompt: string, signal?: AbortSignal, attachments?: readonly ResolvedProviderAttachment[], skills?: ProviderTurnInput["skills"]) => Promise<void>;
  readonly listPendingRequests: (threadId: ThreadId) => readonly PendingRequest[];
  readonly respondToRuntimeRequest: (threadId: ThreadId, requestId: string, body: RespondRuntimeRequestBody, authority: AnswerAuthority, signal?: AbortSignal) => Promise<RuntimeRequestDecisionRecord>;
  readonly dispatchClaimed: (claim: NonNullable<ReturnType<RuntimeExecutionStore["claimNext"]>> & Pick<ProviderTurnInput, "skills"> & { blocks: Effect.Effect<readonly HostInstructionBlock[]>; continuity?: ContinuityIntentMeta }, providerThreadId?: ProviderThreadId, attachments?: readonly ResolvedProviderAttachment[]) => Effect.Effect<DispatchRunResult, RunExecutorError>;
  readonly cancelRun: (store: CancellationStore, threadId: ThreadId, runId: RunId) => Promise<CancelRunResult>;
  readonly closeIdleSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly hasOpenSession: (threadId: ThreadId) => boolean;
  readonly reclaimThread: (threadId: string) => Effect.Effect<void, ProviderSessionError>;
  readonly closeSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly closeAll: Effect.Effect<void, ProviderSessionError>;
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
  const nativeStarts = new WeakSet<ActiveAttempt>();
  state.sessionManager = createSessionManager({
    ...(options.delegations && { hasActiveDelegations: (id: string) => options.delegations!.hasActiveDelegations(id) }),
    onEvent: eventInput => Effect.suspend(() => {
      const { event, owner, threadId, providerSessionId } = eventInput;
      if (options.measurement && event.type === "turn.started" && event.native && owner) {
        const active = state.activeAttempts.get(owner.attemptId);
        if (active && active.status !== "terminal" && active.threadId === threadId && event.threadId === threadId &&
            active.runId === owner.runId && active.runId === event.runId && active.attemptId === event.attemptId &&
            active.providerSessionId === providerSessionId && active.providerSessionId === event.providerSessionId &&
            active.providerThreadId === event.providerThreadId &&
            (!active.providerTurnId || active.providerTurnId === event.providerTurnId) && !nativeStarts.has(active)) {
          nativeStarts.add(active);
          options.measurement.observe({ source: "provider", stage: "activity" },
            { threadId, runId: active.runId, attemptId: active.attemptId, reason: "started" }, Date.parse(event.startedAt ?? event.at));
        }
      }
      return handleSessionEvent(state, eventInput);
    }),
    onSessionBroken: brokenInput => handleSessionBroken(state, brokenInput),
    ...(options.onSessionClosed && { onSessionClosed: options.onSessionClosed }),
  });

  return {
    steerTarget: (threadId, target, expectedRunId) => steerTarget(state, threadId, target, expectedRunId),
    steer: (runId, prompt, signal, attachments, skills) => steer(state, runId, prompt, signal, attachments, skills),
    listPendingRequests: threadId => [...state.activeAttempts.values()].filter(a => a.threadId === threadId).flatMap(a => [...a.requests.values()]),
    respondToRuntimeRequest: (...args) => respondToPendingRequest(state, ...args),
    dispatchClaimed: (claim, providerThreadId, attachments) => dispatchRun(state, { ...claim, ...(claim.firstContext.checkout && claim.firstContext.policy.runtimeMode !== "read-only" && { checkpointRoot: claim.firstContext.checkout.root }), ...(attachments?.length && { attachments }), selection: claim.firstContext.selection, policy: claim.firstContext.policy, ...(providerThreadId === undefined ? {} : { providerThreadId }) }),
    cancelRun: (store, threadId, runId) => cancelRun(state, store, threadId, runId),
    reclaimThread: (threadId) => Effect.gen(function* () {
      yield* state.sessionManager.closeSession(threadId);
      const active = [...state.activeAttempts.values()].find(attempt => attempt.threadId === threadId);
      if (!active) return;
      active.status = "terminal";
      state.activeAttempts.delete(active.attemptId);
      if (active.requests.size) {
        active.requests.clear();
        options.onPendingRequestsChanged?.(threadId);
      }
      options.liveHub?.onAttemptSettled(active);
    }),
    closeSession: (threadId) => state.sessionManager.closeSession(threadId).pipe(Effect.ensuring(Effect.sync(() => {
      for (const a of state.activeAttempts.values()) if (a.threadId === threadId && a.requests.size) { a.requests.clear(); options.onPendingRequestsChanged?.(threadId); }
    }))),
    closeIdleSession: state.sessionManager.closeIdleSession,
    hasOpenSession: state.sessionManager.hasOpenSession,
    closeAll: state.sessionManager.closeAll.pipe(Effect.ensuring(Effect.sync(() => {
      for (const a of state.activeAttempts.values()) if (a.requests.size) { a.requests.clear(); options.onPendingRequestsChanged?.(a.threadId); }
    }))),
  };
}
