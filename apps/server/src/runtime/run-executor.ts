import type { ResolvedProviderAttachment } from "@workloom/provider-core";
import type { LiveStreamHub } from "./live-stream-hub.ts";
import type {
  ProviderInstanceId,
  ThreadId,
  RunId,
  AttemptId,
  IsoDateTime,
  PendingRequest,
  RespondRuntimeRequestBody,
  ProviderThreadId,
  CancelRunResult,
} from "@workloom/contracts";
import * as Effect from "effect/Effect";
import type {
  ProviderAdapter,
  ProviderSessionEvent,
  ProviderRuntimeRequestResponseInput,
  ProviderThreadSnapshot,
  ProviderSessionError,
} from "@workloom/provider-core";
import { RunExecutorError } from "../shared/runtime-errors.ts";
import type { RuntimeExecutionStore, CancellationStore } from "../shared/ports/runtime-stores.ts";
import { makeProviderSessionManager, type ProviderSessionManagerShape } from "./session-manager.ts";
import { type DispatchRunResult, type DispatchRunInput, dispatchRun } from "./run-dispatch.ts";
import { type ExecutorState, mapSessionError } from "./attempt-state.ts";
import { randomUUID } from "node:crypto";
import { handleSessionEvent, handleSessionBroken } from "./attempt-events.ts";
import { respondToRuntimeRequest, interruptAttempt, cancelRun, respondToPendingRequest, steer, steerTarget } from "./attempt-control.ts";

export { RunExecutorError } from "../shared/runtime-errors.ts";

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
  readonly steer: (runId: string, prompt: string, signal?: AbortSignal, attachments?: readonly ResolvedProviderAttachment[]) => Promise<void>;
  readonly listPendingRequests: (threadId: ThreadId) => readonly PendingRequest[];
  readonly respondToRuntimeRequest: (threadId: ThreadId, requestId: string, body: RespondRuntimeRequestBody, signal?: AbortSignal) => Promise<void>;
  readonly readLiveHistory: ProviderSessionManagerShape["readLiveHistory"];
  readonly dispatchClaimed: (claim: NonNullable<ReturnType<RuntimeExecutionStore["claimNext"]>>, providerThreadId?: ProviderThreadId, attachments?: readonly ResolvedProviderAttachment[]) => Effect.Effect<DispatchRunResult, RunExecutorError>;
  /** @deprecated pending 4B test-migration authorization */
  readonly dispatch: (
    input: DispatchRunInput,
  ) => Effect.Effect<DispatchRunResult, RunExecutorError>;
  readonly cancelRun: (store: CancellationStore, threadId: ThreadId, runId: RunId) => Promise<CancelRunResult>;
  /** @deprecated pending 4B test-migration authorization */
  readonly interrupt: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
  }) => Effect.Effect<void, RunExecutorError>;
  /** @deprecated pending 4B test-migration authorization */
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
    onEvent: eventInput => handleSessionEvent(state, eventInput),
    onSessionBroken: brokenInput => handleSessionBroken(state, brokenInput),
  });

  return {
    steerTarget: (threadId, instanceId) => steerTarget(state, threadId, instanceId),
    steer: (runId, prompt, signal, attachments) => steer(state, runId, prompt, signal, attachments),
    listPendingRequests: threadId => [...state.activeAttempts.values()].filter(a => a.threadId === threadId).flatMap(a => [...a.requests.values()]),
    respondToRuntimeRequest: (threadId, requestId, body, signal) => respondToPendingRequest(state, threadId, requestId, body, signal),
    readLiveHistory: state.sessionManager.readLiveHistory,
    dispatchClaimed: (claim, providerThreadId, attachments) => dispatchRun(state, { ...claim, ...(attachments?.length && { attachments }), selection: claim.firstContext.selection, policy: claim.firstContext.policy, ...(providerThreadId === undefined ? {} : { providerThreadId }) }, true),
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
