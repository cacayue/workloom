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
  RuntimeRequestAnswer,
  RuntimeRequestDecisionRecord,
  ProviderThreadId,
  CancelRunResult,
} from "@workloom/contracts";
import * as Effect from "effect/Effect";
import type {
  ProviderAdapter,
  ProviderSessionEvent,
  ProviderThreadSnapshot,
  ProviderSessionError,
} from "@workloom/provider-core";
import { RunExecutorError } from "../shared/runtime-errors.ts";
import type { RuntimeExecutionStore, CancellationStore } from "../shared/ports/runtime-stores.ts";
import { makeProviderSessionManager, type ProviderSessionManagerShape } from "./session-manager.ts";
import type { ContinuityIntentMeta } from "./context-continuity.ts";
import { type DispatchRunResult, dispatchRun } from "./run-dispatch.ts";
import { type ExecutorState, mapSessionError } from "./attempt-state.ts";
import { randomUUID } from "node:crypto";
import { handleSessionEvent, handleSessionBroken } from "./attempt-events.ts";
import { cancelRun, respondToPendingRequest, steer, steerTarget } from "./attempt-control.ts";


export interface RunExecutorOptions {
  readonly measurement?: MeasurementRecorder;
  readonly mountSelector?: Effect.Effect<SelectMount>;
  readonly delegations?: DelegationStore;
  readonly onPendingRequestsChanged?: (threadId: ThreadId) => void;
  readonly resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string;
  readonly isHostClosing?: () => boolean;
  readonly onSettled?: (threadId: ThreadId, exitConfirmed?: boolean) => void;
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
  readonly respondToRuntimeRequest: (threadId: ThreadId, requestId: string, body: RuntimeRequestAnswer & { readonly attemptId?: AttemptId }, signal?: AbortSignal, validateAgent?: () => void) => Promise<RuntimeRequestDecisionRecord | undefined>;
  readonly readLiveHistory: ProviderSessionManagerShape["readLiveHistory"];
  readonly dispatchClaimed: (claim: NonNullable<ReturnType<RuntimeExecutionStore["claimNext"]>> & Pick<ProviderTurnInput, "skills"> & { blocks: Effect.Effect<readonly HostInstructionBlock[]>; continuity?: ContinuityIntentMeta }, providerThreadId?: ProviderThreadId, attachments?: readonly ResolvedProviderAttachment[]) => Effect.Effect<DispatchRunResult, RunExecutorError>;
  readonly cancelRun: (store: CancellationStore, threadId: ThreadId, runId: RunId) => Promise<CancelRunResult>;
  readonly readThreadSnapshot: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
  }) => Effect.Effect<ProviderThreadSnapshot, RunExecutorError>;
  readonly closeIdleSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly hasOpenSession: (threadId: ThreadId) => boolean;
  readonly reclaimThread: (threadId: string) => Effect.Effect<void, ProviderSessionError>;
  readonly closeSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly closeAll: Effect.Effect<void, ProviderSessionError>;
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
    ...(options.delegations && { hasActiveDelegations: (id: string) => options.delegations!.hasActiveDelegations(id) }),
    onEvent: eventInput => handleSessionEvent(state, eventInput),
    onSessionBroken: brokenInput => handleSessionBroken(state, brokenInput),
    ...(options.onSessionClosed && { onSessionClosed: options.onSessionClosed }),
  });

  return {
    steerTarget: (threadId, target, expectedRunId) => steerTarget(state, threadId, target, expectedRunId),
    steer: (runId, prompt, signal, attachments, skills) => steer(state, runId, prompt, signal, attachments, skills),
    listPendingRequests: threadId => [...state.activeAttempts.values()].filter(a => a.threadId === threadId).flatMap(a => [...a.requests.values()]),
    respondToRuntimeRequest: (threadId, requestId, body, signal, validateAgent) => respondToPendingRequest(state, threadId, requestId, body, signal, validateAgent),
    readLiveHistory: state.sessionManager.readLiveHistory,
    dispatchClaimed: (claim, providerThreadId, attachments) => dispatchRun(state, { ...claim, ...(claim.firstContext.checkout && claim.firstContext.policy.runtimeMode !== "read-only" && { checkpointRoot: claim.firstContext.checkout.root }), ...(attachments?.length && { attachments }), selection: claim.firstContext.selection, policy: claim.firstContext.policy, ...(providerThreadId === undefined ? {} : { providerThreadId }) }),
    cancelRun: (store, threadId, runId) => cancelRun(state, store, threadId, runId),
    readThreadSnapshot: (input) => readThreadSnapshot(state, input),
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
