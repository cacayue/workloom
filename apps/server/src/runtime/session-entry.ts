import { acceptsBinding, rememberBinding } from "../shared/native-bindings.ts";
import { attemptLinks, measureRun } from "./run-measurement.ts";
import type { MeasurementRecorder } from "../shared/measurement-context.ts";
import type { PrepareMount, SessionMount } from "../shared/ports/session-mount.ts";
import { SESSION_ERROR_CODES, type SessionErrorCode, type ProviderOpenSessionInput, type ProviderAdapter, type ProviderSessionRuntime, ProviderSessionError } from "@workloom/provider-core";
import type { ThreadId, RunId, AttemptId, ProviderThreadId, CompactionObservationCapability } from "@workloom/contracts";
import * as Scope from "effect/Scope";
import type { AttemptOwner, ProviderSessionManagerOptions } from "./session-manager.ts";
import * as Semaphore from "effect/Semaphore";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Cause from "effect/Cause";
import * as Stream from "effect/Stream";
import { isDeepStrictEqual } from "node:util";

export type AcquireInput = Omit<ProviderOpenSessionInput, "orchestrationMcp"> & {
  readonly measurement?: MeasurementRecorder;
  readonly toolMount?: PrepareMount;
  readonly adapter: ProviderAdapter;
  readonly compactionObservation?: CompactionObservationCapability;
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerThreadId?: ProviderThreadId;
};

interface LiveEntry {
  readonly toolMount: SessionMount | undefined;
  readonly adapter: ProviderAdapter;
  readonly compactionObservation?: CompactionObservationCapability;
  readonly runtime: ProviderSessionRuntime;
  readonly scope: Scope.Closeable;
  readonly providerThreadId: ProviderThreadId;
  readonly policy: ProviderOpenSessionInput["policy"];
  selection: ProviderOpenSessionInput["selection"];
  owner: AttemptOwner | undefined;
}

interface ThreadLock {
  readonly semaphore: Semaphore.Semaphore;
  users: number;
}

export interface ManagerState {
  readonly entries: Map<ThreadId, LiveEntry>;
  readonly locks: Map<ThreadId, ThreadLock>;
  readonly options: ProviderSessionManagerOptions;
  closed: boolean;
}

/** 按 threadId 串行化操作，并按持有者/等待者引用计数安全回收锁条目。 */
export function withThreadLock<A, E, R>(
  state: Pick<ManagerState, "locks">,
  threadId: ThreadId,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> {
  return Effect.acquireUseRelease(
    Effect.sync(() => {
      let lock = state.locks.get(threadId);
      if (!lock) {
        lock = { semaphore: Semaphore.makeUnsafe(1), users: 0 };
        state.locks.set(threadId, lock);
      }
      lock.users += 1;
      return lock;
    }),
    (lock) => Semaphore.withPermit(lock.semaphore, effect),
    (lock) =>
      Effect.sync(() => {
        lock.users -= 1;
        if (lock.users === 0 && state.locks.get(threadId) === lock) {
          state.locks.delete(threadId);
        }
      }),
  );
}

function handlePumpExit(
  state: ManagerState,
  threadId: ThreadId,
  runtime: ProviderSessionRuntime,
  exit: Exit.Exit<void, ProviderSessionError>,
): Effect.Effect<void> {
  // Scope.close 触发的主动中断无需清理。
  if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) {
    return Effect.void;
  }

  const cause = Exit.isFailure(exit) ? exit.cause : undefined;

  // 脱离当前 Scope 异步拿锁清理，避免与持锁调用 Scope.close 形成死锁。
  return withThreadLock(
    state,
    threadId,
    Effect.gen(function*() {
      const current = state.entries.get(threadId);
      if (current?.runtime !== runtime) return;

      const owner = current.owner;
      state.entries.delete(threadId);
      yield* Scope.close(current.scope, Exit.succeed(undefined));
      state.options.onSessionClosed?.(threadId);

      return { threadId, providerSessionId: runtime.providerSessionId, owner, cause };
    }),
  ).pipe(
    // Settlement takes the Attempt lock and may release a lease under the Thread lock.
    Effect.flatMap(broken => broken ? state.options.onSessionBroken?.(broken) ?? Effect.void : Effect.void),
    Effect.forkDetach,
    Effect.asVoid,
  );
}

function startEventPump(
  state: ManagerState,
  threadId: ThreadId,
  runtime: ProviderSessionRuntime,
): Effect.Effect<void, ProviderSessionError, Scope.Scope> {
  return Effect.gen(function*() {
    if (!runtime.subscribeEvents) {
      return yield* fail(SESSION_ERROR_CODES.SessionSubscriptionUnavailable, "当前 runtime 未提供可确认就绪的事件订阅");
    }

    const subscription = yield* runtime.subscribeEvents();

    const consume = Stream.runForEach(subscription.events, (event) => {
      if (event.providerSessionId !== runtime.providerSessionId) {
        return fail(SESSION_ERROR_CODES.SessionEventMismatch, "收到不属于当前 Provider Session 的事件");
      }

      const current = state.entries.get(threadId);
      const owner = current?.runtime === runtime ? current.owner : undefined;

      return state.options.onEvent({
        threadId,
        instanceId: runtime.instanceId,
        providerSessionId: runtime.providerSessionId,
        ...(current?.runtime === runtime && {
          providerThreadId: current.providerThreadId,
          ...(current.compactionObservation && { compactionObservation: current.compactionObservation }),
        }),
        owner,
        event,
      });
    });

    yield* consume.pipe(
      Effect.onExit((exit) => handlePumpExit(state, threadId, runtime, exit)),
      Effect.forkScoped,
    );
  });
}

function openEntry(
  state: ManagerState,
  input: AcquireInput,
  resumeId?: ProviderThreadId,
): Effect.Effect<LiveEntry, ProviderSessionError> {
  return Effect.uninterruptibleMask((restore) =>
    Effect.gen(function*() {
      if (resumeId !== undefined && !acceptsBinding(input.adapter, input.threadId, resumeId))
        return yield* fail(SESSION_ERROR_CODES.InstanceMismatch, "Provider 实例已替换，无法恢复原生对话");
      const scope = yield* Scope.make();

      const mountResource = input.toolMount?.(input.threadId, input.selection.instanceId, resumeId);
      const setup = Effect.gen(function*() {
        const links = attemptLinks(input);
        const runtime = yield* measureRun(input.measurement, "session_open", links, input.adapter.openSession({
          ...(resumeId && resumeId === input.providerThreadId && input.readOnlyWindows && {
            readOnlyWindows: input.readOnlyWindows,
          }),
          ...(mountResource && { orchestrationMcp: mountResource.mount }),
          selection: input.selection,
          policy: input.policy,
        }));

        if (mountResource) {
          yield* Effect.addFinalizer(() => Effect.sync(mountResource.revoke));
          mountResource.bind(runtime.providerSessionId);
        }
        yield* startEventPump(state, input.threadId, runtime);

        const threadId = input.threadId;
        let providerThreadId: ProviderThreadId;
        if (resumeId === undefined) {
          providerThreadId = yield* runtime.ensureThread({ threadId });
          rememberBinding(input.adapter, threadId, providerThreadId);
        } else {
          yield* measureRun(input.measurement, "session_resume", links, runtime.resumeThread({ threadId, providerThreadId: resumeId }));
          providerThreadId = resumeId;
        }

        mountResource?.remember(providerThreadId);
        return {
          toolMount: mountResource,
          runtime,
          adapter: input.adapter,
          ...(input.compactionObservation && { compactionObservation: input.compactionObservation }),
          scope,
          providerThreadId,
          policy: input.policy,
          selection: input.selection,
          owner: undefined,
        } satisfies LiveEntry;
      });

      return yield* restore(setup.pipe(Scope.provide(scope))).pipe(
        Effect.onExit((exit) => {
          if (Exit.isSuccess(exit)) return Effect.void;
          // openSession can fail before the normal scope finalizer is registered.
          mountResource?.revoke();
          return Scope.close(scope, exit);
        }),
      );
    }),
  );
}

export function fail(code: SessionErrorCode, message: string) {
  return Effect.fail(new ProviderSessionError({ code, message }));
}

function transitionSelection({ adapter, selection, threadId }: AcquireInput, current: LiveEntry) {
  return Effect.gen(function* () {
    const planSelectionTransition = adapter.planSelectionTransition;
    if (!planSelectionTransition) {
      return yield* fail(SESSION_ERROR_CODES.SelectionChangeNotSupported, "Provider 未提供模型迁移计划");
    }

    const plan = yield* planSelectionTransition({
      current: current.selection,
      requested: selection,
    });

    switch (plan.kind) {
      case "unsupported":
        return yield* Effect.fail(new ProviderSessionError({
          code: plan.reason.code ?? SESSION_ERROR_CODES.ModelChangeUnsupported,
          message: plan.reason.message,
        }));

      case "unchanged":
        // adapter 已确认两种选择等效，无需修改原生会话。
        current.selection = selection;
        return current;

      case "apply-in-place": {
        const apply = current.runtime.applyModelSelection;
        if (!apply) {
          return yield* fail(SESSION_ERROR_CODES.ModelChangeUnsupported, "runtime 不支持原地切换");
        }
        yield* apply({ threadId, providerThreadId: current.providerThreadId, selection });
        current.selection = selection; // 原生操作成功后再改本地记录
        return current;
      }

      case "reopen-session":
        break;
    }
  });
}

export function prepareEntry(
  state: ManagerState,
  input: AcquireInput,
  current: LiveEntry | undefined,
): Effect.Effect<LiveEntry, ProviderSessionError> {
  return Effect.gen(function*() {
    const { adapter, selection, policy, threadId } = input;

    if (selection.instanceId !== adapter.instanceId) {
      return yield* fail(SESSION_ERROR_CODES.InstanceMismatch, "所选模型不属于当前 Provider 实例");
    }

    if (!current) {
      return yield* openEntry(state, input, input.providerThreadId);
    }

    if (current.runtime.instanceId !== adapter.instanceId) {
      state.entries.delete(threadId);
      yield* Scope.close(current.scope, Exit.succeed(undefined));
      return yield* openEntry(state, input, input.providerThreadId);
    }
    if (input.providerThreadId !== undefined && input.providerThreadId !== current.providerThreadId) {
      return yield* fail(SESSION_ERROR_CODES.ThreadMismatch, "请求恢复的原生对话与当前连接不一");
    }

    const sameMount = input.toolMount ? current.toolMount?.canReuse(input.toolMount, current.runtime.providerSessionId) : !current.toolMount;
    if (sameMount && !current.runtime.singleAttempt && current.adapter === adapter && isDeepStrictEqual(current.policy, policy) &&
        (!current.runtime.canReuse || (yield* current.runtime.canReuse))) {
      const entry = isDeepStrictEqual(current.selection, selection) ? current : yield* transitionSelection(input, current);
      if (entry) {
        input.measurement?.observe({ source: "runtime", stage: "session_reuse" }, attemptLinks(input));
        return entry;
      }
    }

    const resumeId = current.policy.cwd === policy.cwd ? current.providerThreadId : input.providerThreadId;
    state.entries.delete(threadId);
    yield* Scope.close(current.scope, Exit.succeed(undefined));
    return yield* openEntry(state, input, resumeId);
  });
}
