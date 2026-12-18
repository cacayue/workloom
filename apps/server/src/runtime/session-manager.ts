import { type AcquireInput, type ManagerState, fail, withThreadLock, prepareEntry } from "./session-entry.ts";
import * as Scope from "effect/Scope";
import {
  type ProviderSessionRuntime,
  type ProviderSessionEvent,
  SESSION_ERROR_CODES,
  type ProviderSessionError,
  type ProviderThreadSnapshot,
} from "@workloom/provider-core";
import type { ProviderSessionId, ProviderThreadId, ThreadId, AttemptId, ThreadProviderBinding, CompactionObservationCapability } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import type * as Cause from "effect/Cause";
import type { CancelTarget } from "../shared/ports/runtime-stores.ts";
import * as Exit from "effect/Exit";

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
  readonly hasActiveDelegations?: (threadId: ThreadId) => boolean;
  /** 消费回调不应抛 ProviderSessionError 打断整条会话泵，业务错误在回调内自行处理。 */
  readonly onEvent: (input: {
    readonly threadId: ThreadId;
    readonly instanceId?: string;
    readonly providerSessionId: ProviderSessionId;
    readonly providerThreadId?: ProviderThreadId;
    readonly compactionObservation?: CompactionObservationCapability;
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

  /** 会话 Scope 完整关闭并释放底层资源后的通知。 */
  readonly onSessionClosed?: (threadId: ThreadId) => void;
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
  readonly hasOpenSession: (threadId: ThreadId) => boolean;
  readonly activeLockCount: () => number;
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
        return yield* fail(SESSION_ERROR_CODES.SessionManagerClosed, "ProviderSessionManager 已关闭，无法创建或获取会话");
      }

      const current = state.entries.get(threadId);
      if (current?.owner) {
        return yield* fail(SESSION_ERROR_CODES.SessionBusy, `Thread ${threadId} is held by attempt ${current.owner.attemptId}`);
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
      return fail(SESSION_ERROR_CODES.SessionNotFound, `Thread ${threadId} 当前没有活动的 Provider 会话`);
    }

    if (current.owner?.attemptId !== attemptId || (target &&
      (current.owner.runId !== target.runId || current.runtime.providerSessionId !== target.providerSessionId ||
        current.providerThreadId !== target.providerThreadId))) {
      return fail(SESSION_ERROR_CODES.SessionOwnerMismatch, `Thread ${threadId} 当前活动会话不属于 attempt ${attemptId}`);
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
        if (!current || (idleOnly && (current.owner || state.options.hasActiveDelegations?.(threadId)))) return;

        state.entries.delete(threadId);
        yield* Scope.close(current.scope, Exit.succeed(undefined));
        state.options.onSessionClosed?.(threadId);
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
    hasOpenSession: (threadId) => state.entries.has(threadId),
    activeLockCount: () => state.locks.size,
  };
}
