import { providerExecutionReasonSchema } from "@workloom/contracts";
import { attemptLinks, measureRun, measureAttempt } from "./run-measurement.ts";
import { isMcpReachable } from "../shared/mcp-reachability.ts";
import { resolveDelegationPolicy, resolveExecutionPolicy } from "./policy-resolver.ts";
import { storeOperation } from "./retry-store.ts";
import { captureCheckpoint } from "./turn-checkpoint.ts";
import type { ProviderTurnInput, HostInstructionBlock, ResolvedProviderAttachment } from "@workloom/provider-core";
import type { ThreadId, RunId, ModelSelection, ProviderThreadId, AttemptId, ProviderSessionId, ProviderTurnId } from "@workloom/contracts";
import { type ProviderRuntimePolicy, buildRuntimeInfoBlock, selectionReasoningEffort, ProviderSessionError } from "@workloom/provider-core";
import {
  type ExecutorState,
  toErrorInfo,
  mapSessionError,
  type ActiveAttempt,
  settleAttemptLocked,
  promoteToRunningLocked,
} from "./attempt-state.ts";
import * as Effect from "effect/Effect";
import { RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
import type { ContinuityIntentMeta } from "./context-continuity.ts";
import type { DispatchIntent } from "../shared/ports/runtime-stores.ts";
import * as Semaphore from "effect/Semaphore";
import * as Deferred from "effect/Deferred";
import * as Exit from "effect/Exit";
import * as Cause from "effect/Cause";

interface DispatchRunInput {
  readonly blocks: Effect.Effect<readonly HostInstructionBlock[]>;
  readonly checkpointRoot?: string;
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly prompt: string;
  readonly skills?: ProviderTurnInput["skills"];
  readonly attachments?: readonly ResolvedProviderAttachment[];
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
  readonly providerThreadId?: ProviderThreadId;
  readonly continuity?: ContinuityIntentMeta;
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
) {
  return Effect.gen(function* () {
    const attemptId = state.makeAttemptId();
    const { measurement } = state.options;
    const links = { threadId: input.threadId, runId: input.runId, attemptId };

    const root = input.checkpointRoot;
    const checkpoint = root && (yield* measureRun(measurement, "checkpoint_before", links,
      Effect.promise(() => captureCheckpoint(root, input.threadId, input.runId, "before")))) ? root : undefined;
    const failPreparation = (error: RunExecutorError) => Effect.gen(function* () {
      if (checkpoint) yield* measureRun(measurement, "checkpoint_after", links,
        Effect.promise(() => captureCheckpoint(checkpoint, input.threadId, input.runId, "after", () => state.options.store.sharedCheckout(input.runId))));
      state.options.store.failPreparation({ runId: input.runId, at: state.now(), error: toErrorInfo(error) });
    });
    const adapter = yield* state.options.resolveAdapter(input.selection.instanceId).pipe(Effect.tapError(failPreparation));
    const resolveModel = state.options.resolveModel;
    const authorityChanged = () => new RunExecutorError({
      code: "Runtime:DispatchFailed", message: "实例能力或授权已变化，本次请求未发送。",
      params: { reasonCode: "Runtime:ModelUnavailable", reason: "instance_changed" },
    });
    const resolveAuthority = (refresh: boolean) => resolveModel ? Effect.tryPromise({
      try: async () => {
        const resolved = await resolveModel(input.selection, input.policy.interactionMode, refresh, { adapter });
        resolveExecutionPolicy({
          requestedMode: input.policy.runtimeMode,
          requestedInteraction: input.policy.interactionMode,
          supportedModes: resolved.supportedRuntimeModes, selectedOptions: resolved.selection.options,
          slotReadonly: false,
          ...(input.policy.maxRuntimeMode && { hostCeiling: input.policy.maxRuntimeMode }),
        });
        return resolved.authority;
      },
      catch: cause => {
        const reason = cause instanceof RuntimeError ? providerExecutionReasonSchema.safeParse(cause.params?.reason).data : undefined;
        return new RunExecutorError({
          code: "Runtime:DispatchFailed", message: "发送前校验失败，本轮未发出。", cause,
          ...(cause instanceof RuntimeError && { params: { reasonCode: cause.code, ...(reason && { reason }) } }),
        });
      },
    }).pipe(Effect.tap(authority => {
      if (authority) return authority.isCurrent() ? Effect.void : Effect.fail(authorityChanged());
      return state.options.resolveAdapter(input.selection.instanceId).pipe(Effect.flatMap(current => current === adapter
        ? Effect.void : Effect.fail(authorityChanged())));
    })) : Effect.succeed(undefined);
    const authority = yield* measureRun(measurement, "model_refresh", links, resolveAuthority(true)).pipe(Effect.tapError(failPreparation));
    const revalidate = authority ? Effect.suspend(() => authority.isCurrent() ? Effect.succeed(authority)
      : Effect.fail(authorityChanged())) : resolveAuthority(false);
    const capabilities = authority?.capabilities ?? (yield* adapter.getCapabilities().pipe(
      Effect.mapError(error => mapSessionError(error, "Runtime:DispatchFailed")), Effect.tapError(failPreparation),
    ));
    // Both claim paths may beat listen(). Wait only in this dispatch fiber, before reading live authority.
    const selectMount = isMcpReachable(capabilities) && state.options.mountSelector
      ? yield* state.options.mountSelector : undefined;
    const delegated = state.options.delegations?.activePolicyForRun(input.runId);
    const policy = delegated ? yield* Effect.try({
      try: () => resolveDelegationPolicy({
        ...delegated, requestedMode: input.policy.runtimeMode,
        requestedInteraction: input.policy.interactionMode, cwd: input.policy.cwd,
        capabilities, selectedOptions: input.selection.options,
      }),
      catch: cause => new RunExecutorError({ code: "Runtime:DispatchFailed:scope_not_enforceable", message: "无法落实成员的执行权限。",
        params: { reasonCode: "Runtime:PolicyNotAllowed", reason: "scope_not_enforceable" }, cause }),
    }).pipe(Effect.tapError(failPreparation)) : yield* Effect.try({
      try: () => resolveExecutionPolicy({ requestedMode: input.policy.runtimeMode, requestedInteraction: input.policy.interactionMode,
        supportedModes: capabilities.supportedRuntimeModes, capabilities, selectedOptions: input.selection.options,
        slotReadonly: false, cwd: input.policy.cwd,
        ...(input.policy.maxRuntimeMode && { hostCeiling: input.policy.maxRuntimeMode }) }),
      catch: cause => new RunExecutorError({ code: "Runtime:DispatchFailed:scope_not_enforceable", message: "无法落实本轮的执行权限。",
        params: { reasonCode: "Runtime:PolicyNotAllowed", reason: cause instanceof RuntimeError ? cause.params?.reason ?? "scope_not_enforceable" : "scope_not_enforceable" }, cause }),
    }).pipe(Effect.tapError(failPreparation));
    const isManagedChild = Boolean(delegated || state.options.delegations?.managedChild(input.threadId));
    const enabled = !isManagedChild && state.options.delegations?.rootCollaborationEnabled(input.threadId) === true;
    const mcpScope = isManagedChild ? "board" as const : enabled ? "parent" as const : "root" as const;
    const toolMount = selectMount?.(mcpScope);
    if (authority && !authority.isCurrent()) return yield* Effect.fail(authorityChanged()).pipe(Effect.tapError(failPreparation));
    const lease = yield* state.sessionManager
      .acquireForAttempt({
        adapter,
        ...(input.continuity?.readOnlyWindows && { readOnlyWindows: input.continuity.readOnlyWindows }),
        ...(measurement && { measurement }),
        ...(capabilities.compactionObservation && { compactionObservation: capabilities.compactionObservation }),
        ...(toolMount && { toolMount }),
        threadId: input.threadId,
        runId: input.runId,
        attemptId,
        selection: input.selection,
        policy,
        ...(input.providerThreadId !== undefined
          ? { providerThreadId: input.providerThreadId }
          : {}),
      })
      .pipe(Effect.mapError(error => mapSessionError(error, "Runtime:DispatchFailed")),
        Effect.tapError(failPreparation));

    // Opening a provider session may take time. Recheck references before recording dispatch intent.
    const blocks = yield* measureRun(measurement, "context", links, input.blocks).pipe(Effect.onExit(exit => Exit.isFailure(exit) ? lease.release : Effect.void));
    const dispatchedAt = state.now();
    const intent: DispatchIntent = { id: attemptId, runId: input.runId, instanceId: input.selection.instanceId,
      dispatchedAt, providerThreadId: lease.providerThreadId, dispatch: { kind: "possiblyDelivered", loss: null },
      native: { kind: "unobserved" } };
    const active: ActiveAttempt = {
      ...(isManagedChild && { managedMode: policy.runtimeMode }),
      ...(checkpoint && { checkpointRoot: checkpoint }),
      ...(measurement && { observation: measureAttempt(measurement, links) }),
      supportsSteer: !!lease.runtime.steerTurn && capabilities.supportsSteer,
      compactionObservation: capabilities.compactionObservation ?? "unknown",
      timeline: new Map(),
      threadId: input.threadId,
      runId: input.runId,
      attemptId,
      providerId: input.selection.instanceId,
      selection: input.selection,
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

    const recordIntent = storeOperation(() => state.options.store.recordIntent({
      threadId: input.threadId,
      attempt: intent,
      providerSessionId: lease.providerSessionId,
      ...(input.continuity && { continuity: input.continuity }),
    })).pipe(Effect.flatMap(recorded => recorded ? Effect.void : Effect.fail(
      new RunExecutorError({ code: "Runtime:DispatchFailed", message: "Run 未认领或已派发" }),
    )));
    yield* recordIntent.pipe(
      Effect.tapError(failPreparation),
      Effect.onExit((exit) => (Exit.isFailure(exit) ? lease.release : Effect.void)),
    );

    measurement?.observe({ source: "runtime", stage: "intent" }, links, Date.parse(dispatchedAt));
    state.activeAttempts.set(attemptId, active);
    state.options.liveHub?.onAttemptDispatched({ threadId: input.threadId, runId: input.runId, attemptId, providerId: active.providerId, startedAt: dispatchedAt });

    return { active, blocks, revalidate };
  });
}

function dispatchError(cause: Cause.Cause<RunExecutorError>) {
  if (Cause.hasInterruptsOnly(cause)) return new RunExecutorError({ code: "Runtime:DispatchFailed", message: "派发回合在启动前被中断" });
  const error = Cause.squash(cause);
  return error instanceof RunExecutorError ? error : new RunExecutorError({
    code: "Runtime:DispatchFailed", message: "派发回合时发生异常。", cause: error,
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
      const providerError = error.cause as ProviderSessionError | undefined;
      const decision = providerError?.dispatchDecision;
      if (!decision || active.providerTurnId || providerError?.code === "dispatch.authority_changed")
        yield* Effect.orDie(state.sessionManager.closeSession(active.threadId));
      yield* settleAttemptLocked(state, active, decision && !active.providerTurnId
        ? { kind: decision, at: finishedAt, error: errorInfo }
        : { kind: "possiblyDelivered", loss: { at: finishedAt, reason: active.providerTurnId ? "streamLost" : "ackLost" } }, finishedAt);
    }),
  ).pipe(Effect.andThen(Effect.fail(error)));
}

export function dispatchRun(state: ExecutorState, input: DispatchRunInput): Effect.Effect<DispatchRunResult, RunExecutorError> {
  return Effect.gen(function* () {
    const { active, blocks, revalidate } = yield* prepareAttempt(state, input);
    const { attemptId, lease } = active;
    // SQLite busy retries may have outlived the instance checked before session acquisition.
    const links = attemptLinks(active);
    const checked = yield* Effect.exit(measureRun(state.options.measurement, "model_snapshot", links, revalidate));
    if (Exit.isFailure(checked)) {
      const error = dispatchError(checked.cause);
      yield* Effect.orDie(state.sessionManager.closeSession(active.threadId));
      const at = state.now();
      yield* Semaphore.withPermit(active.lock, settleAttemptLocked(state, active,
        { kind: "notSent", at, error: toErrorInfo(error) }, at));
      return yield* Effect.fail(error);
    }
    const authority = checked.value;
    const authorizeStart = authority && (() => authority.isCurrent() ? undefined : new ProviderSessionError({
      code: "dispatch.authority_changed", message: "实例能力或授权已变化，本次请求未发送。", dispatchDecision: "notSent",
    }));
    const startTurnResult = yield* Effect.exit(measureRun(state.options.measurement, "dispatch", links,
      lease.runtime
        .startTurn({
          threadId: input.threadId,
          providerThreadId: lease.providerThreadId,
          runId: input.runId,
          attemptId,
          prompt: input.prompt,
          ...(authorizeStart && { authorizeStart }),
          ...(input.skills && { skills: input.skills }),
          ...(input.attachments && { attachments: input.attachments }),
          hostInstructions: [buildRuntimeInfoBlock({
            harness: state.options.resolveDriverDisplayName?.(lease.runtime.driverKind) ?? lease.runtime.driverKind,
            modelSlug: input.selection.model,
            reasoningEffort: selectionReasoningEffort(input.selection),
            runtimeMode: input.policy.runtimeMode,
          }), ...blocks],
        })
        .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:DispatchFailed"))),
    ));

    if (Exit.isFailure(startTurnResult)) return yield* rejectStart(state, active, startTurnResult.cause);

    const providerTurnId = startTurnResult.value;
    yield* Semaphore.withPermit(active.lock, promoteToRunningLocked(state, active, providerTurnId, state.now()));

    return {
      runId: input.runId,
      attemptId,
      providerSessionId: lease.providerSessionId,
      providerThreadId: lease.providerThreadId,
      providerTurnId,
    };
  });
}
