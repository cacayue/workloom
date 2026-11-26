import type {
  Attempt,
  AttemptId,
  ErrorInfo,
  IsoDateTime,
  ModelSelection,
  ProviderInstanceId,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
  Run,
  RunId,
  ThreadId,
} from "@workloom/contracts";
import type {
  ProviderAdapter,
  ProviderRuntimePolicy,
  ProviderRuntimeRequestResponseInput,
  ProviderSessionError,
  ProviderSessionEvent,
  ProviderThreadSnapshot,
  ProviderTurnRef,
} from "@workloom/provider-core";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Semaphore from "effect/Semaphore";
import { randomUUID } from "node:crypto";
import {
  makeProviderSessionManager,
  type AttemptLease,
  type AttemptOwner,
  type ProviderSessionManagerShape,
} from "./session-manager.ts";

const MAX_COMPLETED_ATTEMPTS = 1024;

export type RunExecutorErrorCode =
  | "Runtime:ProviderNotFound"
  | "Runtime:SessionBusy"
  | "Runtime:AttemptNotActive"
  | "Runtime:ControlRejected"
  | "Runtime:DispatchFailed"
  | "Runtime:OutcomeUnknown";

export class RunExecutorError extends Error {
  readonly code: string;

  constructor(input: {
    readonly code: string;
    readonly message: string;
    readonly cause?: unknown;
  }) {
    super(input.message, input.cause !== undefined ? { cause: input.cause } : undefined);
    this.name = "RunExecutorError";
    this.code = input.code;
  }
}

export type TerminalAttempt = Exclude<
  Attempt,
  { readonly status: "dispatching" | "running" }
>;

export type TerminalRunStatus = Exclude<Run["status"], "queued" | "running">;

export interface RunExecutionStore {
  /** 拿到租约、调用 startTurn 之前写入派发意图。 */
  readonly recordAttemptDispatching: (input: {
    readonly attempt: Extract<Attempt, { readonly status: "dispatching" }>;
  }) => Effect.Effect<void>;

  /** 记录或更新 Thread 与原生对话的绑定，供跨进程恢复与快照读取使用。 */
  readonly bindThreadProvider: (input: {
    readonly threadId: ThreadId;
    readonly instanceId: ProviderInstanceId;
    readonly providerThreadId: ProviderThreadId;
  }) => Effect.Effect<void>;

  /** 收到 turn.started 或 startTurn 返回时，单调推进 Attempt 与 Run 为 running。 */
  readonly markAttemptRunning: (input: {
    readonly runId: RunId;
    readonly attemptId: AttemptId;
    readonly providerSessionId: ProviderSessionId;
    readonly providerThreadId: ProviderThreadId;
    readonly providerTurnId: ProviderTurnId;
    readonly startedAt: IsoDateTime;
  }) => Effect.Effect<void>;

  /** 终态落盘；对已终态记录保持幂等。 */
  readonly markAttemptTerminal: (input: {
    readonly runId: RunId;
    readonly attemptId: AttemptId;
    readonly attempt: TerminalAttempt;
    readonly runStatus: TerminalRunStatus;
    readonly finishedAt: IsoDateTime;
    readonly error?: ErrorInfo;
  }) => Effect.Effect<void>;

  /** 准备阶段确定失败（未拿到租约、未创建 Attempt）时直接标记 Run 失败。 */
  readonly markRunPrepareFailed: (input: {
    readonly runId: RunId;
    readonly finishedAt: IsoDateTime;
    readonly error: ErrorInfo;
  }) => Effect.Effect<void>;

  /** 透传已归属的会话事件，供上层 outbox / 实时订阅消费。 */
  readonly onSessionEvent?: (input: {
    readonly threadId: ThreadId;
    readonly runId?: RunId;
    readonly attemptId?: AttemptId;
    readonly event: ProviderSessionEvent;
  }) => Effect.Effect<void>;
}

export interface DispatchRunInput {
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly prompt: string;
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
  readonly providerThreadId?: ProviderThreadId;
  readonly attemptId?: AttemptId;
}

export interface DispatchRunResult {
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
  readonly providerTurnId: ProviderTurnId;
}

export interface RunExecutorOptions {
  readonly resolveAdapter: (
    instanceId: ProviderInstanceId,
  ) => Effect.Effect<ProviderAdapter, RunExecutorError>;
  readonly store: RunExecutionStore;
  readonly createSessionManager?: typeof makeProviderSessionManager;
  readonly now?: () => IsoDateTime;
  readonly makeAttemptId?: () => AttemptId;
}

export interface RunExecutorShape {
  readonly dispatch: (
    input: DispatchRunInput,
  ) => Effect.Effect<DispatchRunResult, RunExecutorError>;
  readonly interrupt: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
  }) => Effect.Effect<void, RunExecutorError>;
  readonly respondToRequest: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
    readonly response: ProviderRuntimeRequestResponseInput;
  }) => Effect.Effect<void, RunExecutorError>;
  readonly readThreadSnapshot: (input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
  }) => Effect.Effect<ProviderThreadSnapshot, RunExecutorError>;
  readonly waitForAttempt: (
    attemptId: AttemptId,
  ) => Effect.Effect<Attempt, RunExecutorError>;
  readonly closeSession: (threadId: ThreadId) => Effect.Effect<void, ProviderSessionError>;
  readonly closeAll: Effect.Effect<void, ProviderSessionError>;
}

interface ActiveAttempt {
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerId: ProviderInstanceId;
  readonly dispatchedAt: IsoDateTime;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
  readonly lease: AttemptLease;
  readonly lock: Semaphore.Semaphore;
  readonly settled: Deferred.Deferred<Attempt>;
  providerTurnId?: ProviderTurnId;
  startedAt?: IsoDateTime;
  status: "dispatching" | "running" | "terminal";
  cancelRequested: boolean;
  interruptSent: boolean;
}

interface ExecutorState {
  readonly options: RunExecutorOptions;
  readonly now: () => IsoDateTime;
  readonly makeAttemptId: () => AttemptId;
  readonly activeAttempts: Map<AttemptId, ActiveAttempt>;
  readonly completedAttempts: Map<AttemptId, Attempt>;
  sessionManager: ProviderSessionManagerShape;
}

type TurnScopedSessionEvent = ProviderSessionEvent & ProviderTurnRef;

function isTurnScopedEvent(event: ProviderSessionEvent): event is TurnScopedSessionEvent {
  if (event.type === "session.updated" || event.type === "thread.updated") {
    return false;
  }
  if (event.type === "runtime_request.updated") {
    return event.scope === "turn";
  }
  return true;
}

function toErrorInfo(error: { readonly code?: string; readonly message: string }): ErrorInfo {
  return error.code !== undefined
    ? { code: error.code, message: error.message }
    : { message: error.message };
}

function mapSessionError(
  error: ProviderSessionError,
  fallbackCode: RunExecutorErrorCode,
): RunExecutorError {
  if (error.code === "SESSION_BUSY") {
    return new RunExecutorError({
      code: "Runtime:SessionBusy",
      message: error.message,
      cause: error,
    });
  }
  return new RunExecutorError({
    code: error.code.includes(":") ? error.code : `${fallbackCode}:${error.code}`,
    message: error.message,
    cause: error,
  });
}

function recordCompletedAttempt(state: ExecutorState, attempt: Attempt): void {
  state.completedAttempts.set(attempt.id, attempt);
  if (state.completedAttempts.size <= MAX_COMPLETED_ATTEMPTS) {
    return;
  }
  const oldestKey = state.completedAttempts.keys().next().value;
  if (oldestKey !== undefined) {
    state.completedAttempts.delete(oldestKey);
  }
}

function buildAttemptBase(active: ActiveAttempt) {
  return {
    id: active.attemptId,
    runId: active.runId,
    providerId: active.providerId,
    dispatchedAt: active.dispatchedAt,
    providerThreadId: active.providerThreadId,
    providerSessionId: active.providerSessionId,
    ...(active.providerTurnId !== undefined
      ? { providerTurnId: active.providerTurnId }
      : {}),
  };
}

function promoteToRunningLocked(
  state: ExecutorState,
  active: ActiveAttempt,
  providerTurnId: ProviderTurnId,
  startedAt: IsoDateTime,
): Effect.Effect<void> {
  if (active.providerTurnId === undefined) {
    active.providerTurnId = providerTurnId;
  }
  if (active.status !== "dispatching") {
    return Effect.void;
  }

  active.status = "running";
  active.startedAt = startedAt;

  return state.options.store.markAttemptRunning({
    runId: active.runId,
    attemptId: active.attemptId,
    providerSessionId: active.providerSessionId,
    providerThreadId: active.providerThreadId,
    providerTurnId: active.providerTurnId,
    startedAt,
  });
}

function settleAttemptLocked(
  state: ExecutorState,
  active: ActiveAttempt,
  input: {
    readonly attempt: TerminalAttempt;
    readonly runStatus: TerminalRunStatus;
    readonly finishedAt: IsoDateTime;
    readonly error?: ErrorInfo;
    /** onSessionBroken 回调触发时 session-manager 已持锁移除条目并关闭 Scope，不可再重入 lease.release。 */
    readonly releaseLease?: boolean;
  },
): Effect.Effect<void> {
  if (active.status === "terminal") {
    return Effect.void;
  }

  active.status = "terminal";

  return Effect.gen(function* () {
    yield* state.options.store.markAttemptTerminal({
      runId: active.runId,
      attemptId: active.attemptId,
      attempt: input.attempt,
      runStatus: input.runStatus,
      finishedAt: input.finishedAt,
      ...(input.error !== undefined ? { error: input.error } : {}),
    });

    state.activeAttempts.delete(active.attemptId);
    recordCompletedAttempt(state, input.attempt);
    if (input.releaseLease !== false) {
      yield* active.lease.release;
    }
    yield* Deferred.succeed(active.settled, input.attempt);
  });
}

function sendInterruptRpc(
  state: ExecutorState,
  active: ActiveAttempt,
  providerTurnId: ProviderTurnId,
): Effect.Effect<void, RunExecutorError> {
  return Effect.gen(function* () {
    const runtime = yield* state.sessionManager
      .getActiveForControl(active.threadId, active.attemptId)
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));

    yield* runtime
      .interruptTurn({
        threadId: active.threadId,
        providerThreadId: active.providerThreadId,
        runId: active.runId,
        attemptId: active.attemptId,
        providerTurnId,
      })
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));
  });
}

function handleSessionEvent(
  state: ExecutorState,
  input: {
    readonly threadId: ThreadId;
    readonly providerSessionId: ProviderSessionId;
    readonly owner: AttemptOwner | undefined;
    readonly event: ProviderSessionEvent;
  },
): Effect.Effect<void> {
  const { threadId, event } = input;
  const notifyStore = (extra?: { readonly runId: RunId; readonly attemptId: AttemptId }) =>
    state.options.store.onSessionEvent
      ? state.options.store.onSessionEvent({
          threadId,
          ...(extra !== undefined ? extra : {}),
          event,
        })
      : Effect.void;

  if (!isTurnScopedEvent(event)) {
    return notifyStore();
  }

  const active = state.activeAttempts.get(event.attemptId);
  if (!active || active.threadId !== threadId || active.runId !== event.runId) {
    return notifyStore({ runId: event.runId, attemptId: event.attemptId });
  }

  return Effect.gen(function* () {
    yield* notifyStore({ runId: event.runId, attemptId: event.attemptId });

    yield* Semaphore.withPermit(
      active.lock,
      Effect.gen(function* () {
        if (active.status === "terminal") {
          return;
        }
        if (
          active.providerTurnId !== undefined &&
          active.providerTurnId !== event.providerTurnId
        ) {
          return;
        }

        if (event.type === "turn.started") {
          yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at);
          return;
        }

        if (event.type === "turn.terminal") {
          if (active.providerTurnId === undefined) {
            active.providerTurnId = event.providerTurnId;
          }
          const startedAt = active.startedAt ?? event.at;
          const base = buildAttemptBase(active);

          if (event.status === "completed") {
            yield* settleAttemptLocked(state, active, {
              attempt: {
                ...base,
                status: "succeeded",
                startedAt,
                finishedAt: event.at,
              },
              runStatus: "succeeded",
              finishedAt: event.at,
            });
            return;
          }

          if (event.status === "interrupted" || event.status === "cancelled") {
            yield* settleAttemptLocked(state, active, {
              attempt: {
                ...base,
                status: "cancelled",
                startedAt,
                finishedAt: event.at,
              },
              runStatus: "cancelled",
              finishedAt: event.at,
            });
            return;
          }

          if (event.status === "failed") {
            yield* settleAttemptLocked(state, active, {
              attempt: {
                ...base,
                status: "failed",
                ...(active.startedAt !== undefined ? { startedAt: active.startedAt } : {}),
                finishedAt: event.at,
                error: event.error,
              },
              runStatus: "failed",
              finishedAt: event.at,
              error: event.error,
            });
          }
          return;
        }

        if (active.status === "dispatching") {
          yield* promoteToRunningLocked(state, active, event.providerTurnId, event.at);
        }
      }),
    );
  });
}

function handleSessionBroken(
  state: ExecutorState,
  input: {
    readonly threadId: ThreadId;
    readonly providerSessionId: ProviderSessionId;
    readonly owner: AttemptOwner | undefined;
    readonly cause: Cause.Cause<ProviderSessionError> | undefined;
  },
): Effect.Effect<void> {
  if (!input.owner) {
    return Effect.void;
  }

  const active = state.activeAttempts.get(input.owner.attemptId);
  if (
    !active ||
    active.threadId !== input.threadId ||
    active.providerSessionId !== input.providerSessionId
  ) {
    return Effect.void;
  }

  return Semaphore.withPermit(
    active.lock,
    Effect.gen(function* () {
      if (active.status === "terminal") {
        return;
      }

      const finishedAt = state.now();
      const base = buildAttemptBase(active);

      if (active.status === "dispatching") {
        const error: ErrorInfo = {
          code: "Provider:SessionBroken",
          message: input.cause
            ? `Provider 会话在回合启动前意外断开：${Cause.pretty(input.cause)}`
            : "Provider 会话在回合启动前意外断开",
        };
        yield* settleAttemptLocked(state, active, {
          attempt: {
            ...base,
            status: "failed",
            finishedAt,
            error,
          },
          runStatus: "failed",
          finishedAt,
          error,
          releaseLease: false,
        });
        return;
      }

      const error: ErrorInfo = {
        code: "Runtime:OutcomeUnknown",
        message: "Provider 会话在回合完成前意外断开，执行结果待对账",
      };
      yield* settleAttemptLocked(state, active, {
        attempt: {
          ...base,
          status: "unknown",
          ...(active.startedAt !== undefined ? { startedAt: active.startedAt } : {}),
        },
        runStatus: "failed",
        finishedAt,
        error,
        releaseLease: false,
      });
    }),
  );
}

function dispatchRun(
  state: ExecutorState,
  input: DispatchRunInput,
): Effect.Effect<DispatchRunResult, RunExecutorError> {
  return Effect.gen(function* () {
    const attemptId = input.attemptId ?? state.makeAttemptId();

    const adapter = yield* state.options.resolveAdapter(input.selection.instanceId).pipe(
      Effect.tapError((error) =>
        state.options.store.markRunPrepareFailed({
          runId: input.runId,
          finishedAt: state.now(),
          error: toErrorInfo(error),
        }),
      ),
    );

    const lease = yield* state.sessionManager
      .acquireForAttempt({
        adapter,
        threadId: input.threadId,
        runId: input.runId,
        attemptId,
        selection: input.selection,
        policy: input.policy,
        ...(input.providerThreadId !== undefined
          ? { providerThreadId: input.providerThreadId }
          : {}),
      })
      .pipe(
        Effect.mapError((error) => mapSessionError(error, "Runtime:DispatchFailed")),
        Effect.tapError((error) =>
          error.code === "Runtime:SessionBusy"
            ? Effect.void
            : state.options.store.markRunPrepareFailed({
                runId: input.runId,
                finishedAt: state.now(),
                error: toErrorInfo(error),
              }),
        ),
      );

    const dispatchedAt = state.now();
    const settled = yield* Deferred.make<Attempt>();
    const active: ActiveAttempt = {
      threadId: input.threadId,
      runId: input.runId,
      attemptId,
      providerId: input.selection.instanceId,
      dispatchedAt,
      providerSessionId: lease.providerSessionId,
      providerThreadId: lease.providerThreadId,
      lease,
      lock: Semaphore.makeUnsafe(1),
      settled,
      status: "dispatching",
      cancelRequested: false,
      interruptSent: false,
    };

    const recordIntent = Effect.gen(function* () {
      yield* state.options.store.bindThreadProvider({
        threadId: input.threadId,
        instanceId: input.selection.instanceId,
        providerThreadId: lease.providerThreadId,
      });
      yield* state.options.store.recordAttemptDispatching({
        attempt: {
          id: attemptId,
          runId: input.runId,
          providerId: input.selection.instanceId,
          dispatchedAt,
          providerThreadId: lease.providerThreadId,
          providerSessionId: lease.providerSessionId,
          status: "dispatching",
        },
      });
    });

    yield* recordIntent.pipe(
      Effect.onExit((exit) => (Exit.isFailure(exit) ? lease.release : Effect.void)),
    );

    state.activeAttempts.set(attemptId, active);

    const startTurnResult = yield* Effect.exit(
      lease.runtime
        .startTurn({
          threadId: input.threadId,
          providerThreadId: lease.providerThreadId,
          runId: input.runId,
          attemptId,
          prompt: input.prompt,
        })
        .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:DispatchFailed"))),
    );

    if (Exit.isFailure(startTurnResult)) {
      const error = Cause.hasInterruptsOnly(startTurnResult.cause)
        ? new RunExecutorError({
            code: "Runtime:DispatchFailed",
            message: "派发回合在启动前被中断",
          })
        : (() => {
            const squashed = Cause.squash(startTurnResult.cause);
            if (squashed instanceof RunExecutorError) {
              return squashed;
            }
            return new RunExecutorError({
              code: "Runtime:DispatchFailed",
              message: squashed instanceof Error ? squashed.message : String(squashed),
              cause: squashed,
            });
          })();

      yield* Semaphore.withPermit(
        active.lock,
        Effect.gen(function* () {
          if (active.status === "terminal") {
            return;
          }
          const finishedAt = state.now();
          const errorInfo = toErrorInfo(error);
          yield* settleAttemptLocked(state, active, {
            attempt: {
              ...buildAttemptBase(active),
              status: "failed",
              finishedAt,
              error: errorInfo,
            },
            runStatus: "failed",
            finishedAt,
            error: errorInfo,
          });
        }),
      );

      return yield* Effect.fail(error);
    }

    const providerTurnId = startTurnResult.value;
    let shouldInterruptNow = false;

    yield* Semaphore.withPermit(
      active.lock,
      Effect.gen(function* () {
        yield* promoteToRunningLocked(state, active, providerTurnId, state.now());
        if (active.cancelRequested && !active.interruptSent && active.status !== "terminal") {
          active.interruptSent = true;
          shouldInterruptNow = true;
        }
      }),
    );

    if (shouldInterruptNow) {
      yield* sendInterruptRpc(state, active, providerTurnId).pipe(Effect.ignore);
    }

    return {
      runId: input.runId,
      attemptId,
      providerSessionId: lease.providerSessionId,
      providerThreadId: lease.providerThreadId,
      providerTurnId,
    };
  });
}

function interruptAttempt(
  state: ExecutorState,
  input: { readonly threadId: ThreadId; readonly attemptId: AttemptId },
): Effect.Effect<void, RunExecutorError> {
  return Effect.gen(function* () {
    const active = state.activeAttempts.get(input.attemptId);
    if (!active || active.threadId !== input.threadId) {
      return yield* Effect.fail(
        new RunExecutorError({
          code: "Runtime:AttemptNotActive",
          message: `Attempt ${input.attemptId} 当前不在活动状态，无法中断`,
        }),
      );
    }

    const turnIdToInterrupt = yield* Semaphore.withPermit(
      active.lock,
      Effect.gen(function* () {
        if (active.status === "terminal") {
          return yield* Effect.fail(
            new RunExecutorError({
              code: "Runtime:AttemptNotActive",
              message: `Attempt ${input.attemptId} 已结束，无法中断`,
            }),
          );
        }

        active.cancelRequested = true;
        if (active.providerTurnId === undefined) {
          return undefined;
        }

        active.interruptSent = true;
        return active.providerTurnId;
      }),
    );

    if (turnIdToInterrupt === undefined) {
      return;
    }

    yield* sendInterruptRpc(state, active, turnIdToInterrupt);
  });
}

function respondToRuntimeRequest(
  state: ExecutorState,
  input: {
    readonly threadId: ThreadId;
    readonly attemptId: AttemptId;
    readonly response: ProviderRuntimeRequestResponseInput;
  },
): Effect.Effect<void, RunExecutorError> {
  return Effect.gen(function* () {
    const runtime = yield* state.sessionManager
      .getActiveForControl(input.threadId, input.attemptId)
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));

    yield* runtime
      .respondToRuntimeRequest(input.response)
      .pipe(Effect.mapError((error) => mapSessionError(error, "Runtime:ControlRejected")));
  });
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

function waitForAttempt(
  state: ExecutorState,
  attemptId: AttemptId,
): Effect.Effect<Attempt, RunExecutorError> {
  const active = state.activeAttempts.get(attemptId);
  if (active) {
    return Deferred.await(active.settled);
  }

  const completed = state.completedAttempts.get(attemptId);
  if (completed) {
    return Effect.succeed(completed);
  }

  return Effect.fail(
    new RunExecutorError({
      code: "Runtime:AttemptNotActive",
      message: `未找到 Attempt ${attemptId}`,
    }),
  );
}

export function makeRunExecutor(options: RunExecutorOptions): RunExecutorShape {
  const createSessionManager = options.createSessionManager ?? makeProviderSessionManager;
  const state: ExecutorState = {
    options,
    now: options.now ?? (() => new Date().toISOString()),
    makeAttemptId: options.makeAttemptId ?? (() => randomUUID()),
    activeAttempts: new Map(),
    completedAttempts: new Map(),
    sessionManager: undefined as unknown as ProviderSessionManagerShape,
  };

  state.sessionManager = createSessionManager({
    onEvent: (eventInput) => handleSessionEvent(state, eventInput),
    onSessionBroken: (brokenInput) => handleSessionBroken(state, brokenInput),
  });

  return {
    dispatch: (input) => dispatchRun(state, input),
    interrupt: (input) => interruptAttempt(state, input),
    respondToRequest: (input) => respondToRuntimeRequest(state, input),
    readThreadSnapshot: (input) => readThreadSnapshot(state, input),
    waitForAttempt: (attemptId) => waitForAttempt(state, attemptId),
    closeSession: (threadId) => state.sessionManager.closeSession(threadId),
    closeAll: state.sessionManager.closeAll,
  };
}
