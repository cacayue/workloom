import type { AttemptId, ProviderSessionId, ProviderThreadId, RunId, ThreadId, ThreadProviderBinding } from "@workloom/contracts";
import {
  ProviderSessionError,
  type ProviderAdapter,
  type ProviderOpenSessionInput,
  type ProviderSessionEvent,
  type ProviderSessionRuntime,
  type ProviderThreadSnapshot,
} from "@workloom/provider-core";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { isDeepStrictEqual } from "node:util";
import type { CancelTarget } from "./runtime-ports.ts";

type AcquireInput = ProviderOpenSessionInput & {
  readonly adapter: ProviderAdapter;
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerThreadId?: ProviderThreadId;
};

export type AttemptOwner = Pick<AcquireInput, "runId" | "attemptId">;

export interface AttemptLease {
  readonly scope: Scope.Scope;
  readonly runtime: ProviderSessionRuntime;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
  /** 只解除本次 Attempt 的占用，不关闭底层会话。 */
  readonly release: Effect.Effect<void>;
}

export interface ProviderSessionManagerOptions {
  /** 消费回调不应抛 ProviderSessionError 打断整条会话泵，业务错误在回调内自行处理。 */
  readonly onEvent: (input: {
    readonly threadId: ThreadId;
    readonly providerSessionId: ProviderSessionId;
    readonly owner: AttemptOwner | undefined;
    readonly event: ProviderSessionEvent;
  }) => Effect.Effect<void>;

  /** 运行期事件泵意外停止（流出错或未关闭前 EOF）后的通知。 */
  readonly onSessionBroken?: (input: {
    readonly threadId: ThreadId;
    readonly providerSessionId: ProviderSessionId;
    readonly owner: AttemptOwner | undefined;
    readonly cause: Cause.Cause<ProviderSessionError> | undefined;
  }) => Effect.Effect<void>;
}

export interface ProviderSessionManagerShape {
  // 执行器：取得已挂接原生对话的 runtime，并独占本次派发权。
  readonly acquireForAttempt: (
    input: AcquireInput,
  ) => Effect.Effect<AttemptLease, ProviderSessionError>;

  // 审批 / 中断：只找已有的活动连接；不匹配就失败，绝不新开。
  readonly getActiveForControl: (
    threadId: ThreadId,
    attemptId: AttemptId,
    target?: Pick<CancelTarget, "runId" | "providerSessionId" | "providerThreadId">,
  ) => Effect.Effect<ProviderSessionRuntime, ProviderSessionError>;

  readonly readLiveHistory: (
    threadId: ThreadId, binding: ThreadProviderBinding,
  ) => Effect.Effect<ProviderThreadSnapshot | null, ProviderSessionError>;

  // 主动回收与 Host 停机。
  readonly closeSession: (
    threadId: ThreadId,
  ) => Effect.Effect<void, ProviderSessionError>;
  /** Close only if no Attempt owns the session when the thread lock is held. */
  readonly closeIdleSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly closeAll: Effect.Effect<void, ProviderSessionError>;
  readonly activeLockCount: () => number;
}

interface LiveEntry {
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

interface ManagerState {
  readonly entries: Map<ThreadId, LiveEntry>;
  readonly locks: Map<ThreadId, ThreadLock>;
  readonly options: ProviderSessionManagerOptions;
  closed: boolean;
}

/** 按 threadId 串行化会话生命周期操作，并按持有者/等待者引用计数安全回收锁条目。 */
function withThreadLock<A, E, R>(
  state: ManagerState,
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
      return yield* Effect.fail(new ProviderSessionError({
        code: "SESSION_SUBSCRIPTION_UNAVAILABLE",
        message: "当前 runtime 未提供可确认就绪的事件订阅",
      }));
    }

    const subscription = yield* runtime.subscribeEvents();

    const consume = Stream.runForEach(subscription.events, (event) => {
      if (event.providerSessionId !== runtime.providerSessionId) {
        return Effect.fail(new ProviderSessionError({
          code: "SESSION_EVENT_MISMATCH",
          message: "收到不属于当前 Provider Session 的事件",
        }));
      }

      const current = state.entries.get(threadId);
      const owner = current?.runtime === runtime ? current.owner : undefined;

      return state.options.onEvent({
        threadId,
        providerSessionId: runtime.providerSessionId,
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
      const scope = yield* Scope.make();

      const setup = Effect.gen(function*() {
        const runtime = yield* input.adapter.openSession({
          selection: input.selection,
          policy: input.policy,
        });

        yield* startEventPump(state, input.threadId, runtime);

        const threadId = input.threadId;
        let providerThreadId: ProviderThreadId;
        if (resumeId === undefined) {
          providerThreadId = yield* runtime.ensureThread({ threadId });
        } else {
          yield* runtime.resumeThread({ threadId, providerThreadId: resumeId });
          providerThreadId = resumeId;
        }

        return {
          runtime,
          scope,
          providerThreadId,
          policy: input.policy,
          selection: input.selection,
          owner: undefined,
        } satisfies LiveEntry;
      });

      return yield* restore(setup.pipe(Scope.provide(scope))).pipe(
        Effect.onExit((exit) =>
          Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void,
        ),
      );
    }),
  );
}

function prepareEntry(
  state: ManagerState,
  input: AcquireInput,
  current: LiveEntry | undefined,
): Effect.Effect<LiveEntry, ProviderSessionError> {
  return Effect.gen(function*() {
    const { adapter, selection, policy, threadId } = input;
    const fail = (code: string, message: string) =>
      Effect.fail(new ProviderSessionError({ code, message }));

    if (selection.instanceId !== adapter.instanceId) {
      return yield* fail("INSTANCE_MISMATCH", "所选模型不属于当前 Provider 实例");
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
      return yield* fail("THREAD_MISMATCH", "请求恢复的原生对话与当前连接不一");
    }

    const samePolicy = isDeepStrictEqual(current.policy, policy);
    if (samePolicy && isDeepStrictEqual(current.selection, selection)) {
      return current;
    }

    if (samePolicy) {
      const planSelectionTransition = adapter.planSelectionTransition;
      if (!planSelectionTransition) {
        return yield* fail("SELECTION_CHANGE_NOT_SUPPORTED", "Provider 未提供模型迁移计划");
      }

      const plan = yield* planSelectionTransition({
        current: current.selection,
        requested: selection,
      });

      switch (plan.kind) {
        case "unsupported":
          return yield* fail(
            plan.reason.code ?? "MODEL_CHANGE_UNSUPPORTED",
            plan.reason.message,
          );

        case "unchanged":
          // adapter 已确认两种选择等效，无需修改原生会话。
          current.selection = selection;
          return current;

        case "apply-in-place": {
          const apply = current.runtime.applyModelSelection;
          if (!apply) {
            return yield* fail("MODEL_CHANGE_UNSUPPORTED", "runtime 不支持原地切换");
          }
          yield* apply({ threadId, providerThreadId: current.providerThreadId, selection });
          current.selection = selection; // 原生操作成功后再改本地记录
          return current;
        }

        case "reopen-session":
          break;
      }
    }

    const resumeId = current.providerThreadId;
    state.entries.delete(threadId);
    yield* Scope.close(current.scope, Exit.succeed(undefined));
    return yield* openEntry(state, input, resumeId);
  });
}

function acquireForAttempt(
  state: ManagerState,
  input: AcquireInput,
): Effect.Effect<AttemptLease, ProviderSessionError> {
  const { threadId, runId, attemptId } = input;

  return withThreadLock(
    state,
    threadId,
    Effect.gen(function*() {
      if (state.closed) {
        return yield* Effect.fail(new ProviderSessionError({
          code: "SESSION_MANAGER_CLOSED",
          message: "ProviderSessionManager 已关闭，无法创建或获取会话",
        }));
      }

      const current = state.entries.get(threadId);
      if (current?.owner) {
        return yield* Effect.fail(new ProviderSessionError({
          code: "SESSION_BUSY",
          message: `Thread ${threadId} is held by attempt ${current.owner.attemptId}`,
        }));
      }

      const entry = yield* prepareEntry(state, input, current);
      const owner: AttemptOwner = { runId, attemptId };

      entry.owner = owner;
      state.entries.set(threadId, entry);

      return {
        scope: entry.scope,
        runtime: entry.runtime,
        providerSessionId: entry.runtime.providerSessionId,
        providerThreadId: entry.providerThreadId,
        release: withThreadLock(
          state,
          threadId,
          Effect.sync(() => {
            if (state.entries.get(threadId) === entry && entry.owner === owner) {
              entry.owner = undefined;
            }
          }),
        ),
      };
    }),
  );
}

function getActiveForControl(
  state: ManagerState,
  threadId: ThreadId,
  attemptId: AttemptId,
  target?: Pick<CancelTarget, "runId" | "providerSessionId" | "providerThreadId">,
): Effect.Effect<ProviderSessionRuntime, ProviderSessionError> {
  return Effect.suspend(() => {
    const current = state.entries.get(threadId);
    if (!current) {
      return Effect.fail(new ProviderSessionError({
        code: "SESSION_NOT_FOUND",
        message: `Thread ${threadId} 当前没有活动的 Provider 会话`,
      }));
    }

    if (current.owner?.attemptId !== attemptId || (target &&
      (current.owner.runId !== target.runId || current.runtime.providerSessionId !== target.providerSessionId ||
        current.providerThreadId !== target.providerThreadId))) {
      return Effect.fail(new ProviderSessionError({
        code: "SESSION_OWNER_MISMATCH",
        message: `Thread ${threadId} 当前活动会话不属于 attempt ${attemptId}`,
      }));
    }

    return Effect.succeed(current.runtime);
  });
}

function closeSession(
  state: ManagerState,
  threadId: ThreadId,
  idleOnly = false,
): Effect.Effect<void, ProviderSessionError> {
  return Effect.suspend(() => {
    if (!state.entries.has(threadId) && !state.locks.has(threadId)) {
      return Effect.void;
    }

    return withThreadLock(
      state,
      threadId,
      Effect.gen(function*() {
        const current = state.entries.get(threadId);
        if (!current || (idleOnly && current.owner)) return;

        state.entries.delete(threadId);
        yield* Scope.close(current.scope, Exit.succeed(undefined));
      }),
    );
  });
}

function closeAll(state: ManagerState): Effect.Effect<void, ProviderSessionError> {
  return Effect.gen(function*() {
    state.closed = true;
    const threadIds = Array.from(new Set([...state.entries.keys(), ...state.locks.keys()]));
    yield* Effect.forEach(threadIds, (threadId) => closeSession(state, threadId), {
      concurrency: "unbounded",
      discard: true,
    });
  });
}

export function makeProviderSessionManager(
  options: ProviderSessionManagerOptions,
): ProviderSessionManagerShape {
  const state: ManagerState = {
    entries: new Map(),
    locks: new Map(),
    options,
    closed: false,
  };

  return {
    acquireForAttempt: (input) => acquireForAttempt(state, input),
    getActiveForControl: (threadId, attemptId, target) =>
      getActiveForControl(state, threadId, attemptId, target),
    readLiveHistory: (threadId, binding) =>
      Effect.suspend(() => {
        const candidate = state.entries.get(threadId);
        if (
          !candidate ||
          candidate.runtime.instanceId !== binding.instanceId ||
          candidate.providerThreadId !== binding.providerThreadId
        ) {
          return Effect.succeed(null);
        }

        return withThreadLock(
          state,
          threadId,
          Effect.suspend(() => {
            const entry = state.entries.get(threadId);
            return entry?.runtime.instanceId === binding.instanceId && entry.providerThreadId === binding.providerThreadId
              ? entry.runtime.readThreadSnapshot({ threadId, providerThreadId: binding.providerThreadId })
              : Effect.succeed(null);
          }),
        );
      }),
    closeSession: (threadId) => closeSession(state, threadId),
    closeIdleSession: (threadId) => closeSession(state, threadId, true),
    closeAll: closeAll(state),
    activeLockCount: () => state.locks.size,
  };
}
