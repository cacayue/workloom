import { describe, expect, it } from "@effect/vitest";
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
  RunId,
  ThreadId,
} from "@workloom/contracts";
import {
  ProviderSessionError,
  type ProviderAdapter,
  type ProviderRuntimePolicy,
  type ProviderRuntimeRequestResponseInput,
  type ProviderSessionEvent,
  type ProviderSessionRuntime,
  type ProviderThreadSnapshot,
  type ProviderTurnInput,
} from "@workloom/provider-core";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import {
  makeRunExecutor,
  RunExecutorError,
  type RunExecutionStore,
} from "../run-executor.ts";

const TEST_INSTANCE_ID: ProviderInstanceId = "codex";
const TEST_SELECTION: ModelSelection = {
  instanceId: TEST_INSTANCE_ID,
  model: "gpt-5.4",
  options: [],
};
const TEST_POLICY: ProviderRuntimePolicy = {
  runtimeMode: "auto",
  interactionMode: "default",
  cwd: "/tmp/workloom-test",
};

interface MemoryStoreState {
  readonly attempts: Map<AttemptId, Attempt>;
  readonly runStates: Map<
    RunId,
    { readonly status: string; readonly startedAt?: IsoDateTime; readonly error?: ErrorInfo }
  >;
  readonly threadBindings: Map<ThreadId, ProviderThreadId>;
  readonly events: Array<{
    readonly threadId: ThreadId;
    readonly runId?: RunId;
    readonly attemptId?: AttemptId;
    readonly event: ProviderSessionEvent;
  }>;
}

function makeMemoryStore(): { readonly store: RunExecutionStore; readonly state: MemoryStoreState } {
  const state: MemoryStoreState = {
    attempts: new Map(),
    runStates: new Map(),
    threadBindings: new Map(),
    events: [],
  };

  const store: RunExecutionStore = {
    recordAttemptDispatching: ({ attempt }) =>
      Effect.sync(() => {
        state.attempts.set(attempt.id, attempt);
      }),
    bindThreadProvider: ({ threadId, providerThreadId }) =>
      Effect.sync(() => {
        state.threadBindings.set(threadId, providerThreadId);
      }),
    markAttemptRunning: ({
      runId,
      attemptId,
      providerSessionId,
      providerThreadId,
      providerTurnId,
      startedAt,
    }) =>
      Effect.sync(() => {
        const existing = state.attempts.get(attemptId);
        if (existing && existing.status === "dispatching") {
          state.attempts.set(attemptId, {
            ...existing,
            providerSessionId,
            providerThreadId,
            providerTurnId,
            status: "running",
            startedAt,
          });
        }
        state.runStates.set(runId, { status: "running", startedAt });
      }),
    markAttemptTerminal: ({ runId, attemptId, attempt, runStatus, error }) =>
      Effect.sync(() => {
        state.attempts.set(attemptId, attempt);
        const existingRun = state.runStates.get(runId);
        state.runStates.set(runId, {
          status: runStatus,
          ...(existingRun?.startedAt !== undefined ? { startedAt: existingRun.startedAt } : {}),
          ...(error !== undefined ? { error } : {}),
        });
      }),
    markRunPrepareFailed: ({ runId, error }) =>
      Effect.sync(() => {
        state.runStates.set(runId, { status: "failed", error });
      }),
    onSessionEvent: (eventInput) =>
      Effect.sync(() => {
        state.events.push(eventInput);
      }),
  };

  return { store, state };
}

interface FakeSessionHarness {
  readonly adapter: ProviderAdapter;
  readonly emit: (event: ProviderSessionEvent) => Effect.Effect<void>;
  readonly breakSession: (error: ProviderSessionError) => Effect.Effect<void>;
  readonly openSessionCount: () => number;
  readonly interrupts: Array<{ readonly attemptId: AttemptId; readonly providerTurnId: ProviderTurnId }>;
  readonly responses: Array<ProviderRuntimeRequestResponseInput>;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
}

function makeFakeAdapter(options?: {
  readonly onStartTurn?: (
    input: ProviderTurnInput,
    emit: (event: ProviderSessionEvent) => Effect.Effect<void>,
  ) => Effect.Effect<ProviderTurnId, ProviderSessionError>;
}): Effect.Effect<FakeSessionHarness> {
  return Effect.gen(function* () {
    const eventQueue = yield* Queue.unbounded<ProviderSessionEvent, ProviderSessionError>();
    let openCount = 0;
    let turnSeq = 0;
    const providerSessionId: ProviderSessionId = "psess-1";
    const providerThreadId: ProviderThreadId = "pthread-1";
    const interrupts: Array<{ readonly attemptId: AttemptId; readonly providerTurnId: ProviderTurnId }> = [];
    const responses: Array<ProviderRuntimeRequestResponseInput> = [];

    const emit = (event: ProviderSessionEvent) => Queue.offer(eventQueue, event).pipe(Effect.asVoid);
    const breakSession = (error: ProviderSessionError) =>
      Queue.fail(eventQueue, error).pipe(Effect.asVoid);

    const adapter: ProviderAdapter = {
      instanceId: TEST_INSTANCE_ID,
      driverKind: "codex",
      getCapabilities: () =>
        Effect.succeed({
          supportsResume: true,
          supportsInterrupt: true,
          supportsSteer: false,
          supportsRollback: false,
          supportsFork: false,
          supportsModelSelection: false,
          supportsUnload: false,
          supportsEventSubscription: true,
          supportedRuntimeModes: ["auto"],
        }),
      openSession: () =>
        Effect.sync(() => {
          openCount += 1;
          const runtime: ProviderSessionRuntime = {
            instanceId: TEST_INSTANCE_ID,
            driverKind: "codex",
            providerSessionId,
            events: Stream.fromQueue(eventQueue),
            subscribeEvents: () =>
              Effect.succeed({
                events: Stream.fromQueue(eventQueue),
              }),
            ensureThread: () => Effect.succeed(providerThreadId),
            resumeThread: () => Effect.void,
            startTurn: (input) => {
              if (options?.onStartTurn) {
                return options.onStartTurn(input, emit);
              }
              turnSeq += 1;
              return Effect.succeed(`pturn-${turnSeq}`);
            },
            interruptTurn: (input) =>
              Effect.sync(() => {
                interrupts.push({
                  attemptId: input.attemptId,
                  providerTurnId: input.providerTurnId,
                });
              }),
            respondToRuntimeRequest: (response) =>
              Effect.sync(() => {
                responses.push(response);
              }),
            readThreadSnapshot: (input) =>
              Effect.succeed({
                threadId: input.threadId,
                providerThreadId: input.providerThreadId,
                capturedAt: "2026-11-26T00:00:00.000Z",
                title: "Test thread",
                latestTurn: null,
                messages: [],
                toolCalls: [],
                pendingRequests: [],
              } satisfies ProviderThreadSnapshot),
          };
          return runtime;
        }),
    };

    return {
      adapter,
      emit,
      breakSession,
      openSessionCount: () => openCount,
      interrupts,
      responses,
      providerSessionId,
      providerThreadId,
    };
  });
}

describe("RunExecutor", () => {
  it.effect("completes a run, releases the lease, and reuses the native session for the next run", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, state } = makeMemoryStore();
      const executor = makeRunExecutor({
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        now: () => "2026-11-26T00:00:00.000Z",
      });

      const first = yield* executor.dispatch({
        threadId: "thread-1",
        runId: "run-1",
        attemptId: "att-1",
        prompt: "hello",
        selection: TEST_SELECTION,
        policy: TEST_POLICY,
      });

      expect(first.providerThreadId).toBe(harness.providerThreadId);
      expect(state.attempts.get("att-1")?.status).toBe("running");
      expect(state.runStates.get("run-1")?.status).toBe("running");

      yield* harness.emit({
        type: "turn.terminal",
        providerSessionId: harness.providerSessionId,
        at: "2026-11-26T00:00:05.000Z",
        threadId: "thread-1",
        providerThreadId: harness.providerThreadId,
        runId: "run-1",
        attemptId: "att-1",
        providerTurnId: first.providerTurnId,
        status: "completed",
      });

      const settledFirst = yield* executor.waitForAttempt("att-1");
      expect(settledFirst.status).toBe("succeeded");
      expect(state.runStates.get("run-1")?.status).toBe("succeeded");

      const boundProviderThreadId = state.threadBindings.get("thread-1");
      const second = yield* executor.dispatch({
        threadId: "thread-1",
        runId: "run-2",
        attemptId: "att-2",
        prompt: "follow-up",
        selection: TEST_SELECTION,
        policy: TEST_POLICY,
        ...(boundProviderThreadId !== undefined
          ? { providerThreadId: boundProviderThreadId }
          : {}),
      });

      expect(second.providerThreadId).toBe(harness.providerThreadId);
      expect(second.providerTurnId).not.toBe(first.providerTurnId);
      expect(harness.openSessionCount()).toBe(1);

      yield* executor.closeAll;
    }),
  );

  it.effect("keeps state monotonic when turn.terminal arrives before startTurn resolves", () =>
    Effect.gen(function* () {
      const startTurnGate = yield* Deferred.make<void>();
      const harness = yield* makeFakeAdapter({
        onStartTurn: (input, emit) =>
          Effect.gen(function* () {
            const turnId: ProviderTurnId = "pturn-fast";
            yield* emit({
              type: "turn.started",
              providerSessionId: "psess-1",
              at: "2026-11-26T00:00:01.000Z",
              threadId: input.threadId,
              providerThreadId: input.providerThreadId,
              runId: input.runId,
              attemptId: input.attemptId,
              providerTurnId: turnId,
            });
            yield* emit({
              type: "turn.terminal",
              providerSessionId: "psess-1",
              at: "2026-11-26T00:00:02.000Z",
              threadId: input.threadId,
              providerThreadId: input.providerThreadId,
              runId: input.runId,
              attemptId: input.attemptId,
              providerTurnId: turnId,
              status: "completed",
            });
            yield* Deferred.await(startTurnGate);
            return turnId;
          }),
      });
      const { store, state } = makeMemoryStore();
      const executor = makeRunExecutor({
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        now: () => "2026-11-26T00:00:00.000Z",
      });

      const dispatchFiber = yield* Effect.forkChild(
        executor.dispatch({
          threadId: "thread-1",
          runId: "run-fast",
          attemptId: "att-fast",
          prompt: "fast",
          selection: TEST_SELECTION,
          policy: TEST_POLICY,
        }),
      );

      yield* Effect.yieldNow;
      yield* Deferred.succeed(startTurnGate, undefined);
      const dispatched = yield* Fiber.join(dispatchFiber);

      const settled = yield* executor.waitForAttempt("att-fast");
      expect(dispatched.providerTurnId).toBe("pturn-fast");
      expect(settled.status).toBe("succeeded");
      expect(state.attempts.get("att-fast")?.status).toBe("succeeded");
      expect(state.runStates.get("run-fast")?.status).toBe("succeeded");

      yield* executor.closeAll;
    }),
  );

  it.effect("keeps Run queued on SESSION_BUSY and marks prepare failure on missing provider", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, state } = makeMemoryStore();
      const executor = makeRunExecutor({
        resolveAdapter: (instanceId) =>
          instanceId === TEST_INSTANCE_ID
            ? Effect.succeed(harness.adapter)
            : Effect.fail(
                new RunExecutorError({
                  code: "Runtime:ProviderNotFound",
                  message: `unknown provider ${instanceId}`,
                }),
              ),
        store,
      });

      yield* executor.dispatch({
        threadId: "thread-1",
        runId: "run-a",
        attemptId: "att-a",
        prompt: "first",
        selection: TEST_SELECTION,
        policy: TEST_POLICY,
      });

      const busyExit = yield* Effect.exit(
        executor.dispatch({
          threadId: "thread-1",
          runId: "run-b",
          attemptId: "att-b",
          prompt: "concurrent",
          selection: TEST_SELECTION,
          policy: TEST_POLICY,
        }),
      );
      expect(Exit.isFailure(busyExit)).toBe(true);
      expect(state.runStates.get("run-b")).toBeUndefined();
      expect(state.attempts.get("att-b")).toBeUndefined();

      const missingExit = yield* Effect.exit(
        executor.dispatch({
          threadId: "thread-2",
          runId: "run-missing",
          prompt: "missing provider",
          selection: { instanceId: "unknown", model: "x", options: [] },
          policy: TEST_POLICY,
        }),
      );
      expect(Exit.isFailure(missingExit)).toBe(true);
      expect(state.runStates.get("run-missing")?.status).toBe("failed");
      expect(state.runStates.get("run-missing")?.startedAt).toBeUndefined();

      yield* executor.closeAll;
    }),
  );

  it.effect("isolates late events from a settled attempt so they never affect the next attempt", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, state } = makeMemoryStore();
      const executor = makeRunExecutor({
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
      });

      const first = yield* executor.dispatch({
        threadId: "thread-1",
        runId: "run-a",
        attemptId: "att-a",
        prompt: "A",
        selection: TEST_SELECTION,
        policy: TEST_POLICY,
      });

      yield* harness.emit({
        type: "turn.terminal",
        providerSessionId: harness.providerSessionId,
        at: "2026-11-26T00:00:01.000Z",
        threadId: "thread-1",
        providerThreadId: harness.providerThreadId,
        runId: "run-a",
        attemptId: "att-a",
        providerTurnId: first.providerTurnId,
        status: "completed",
      });
      yield* executor.waitForAttempt("att-a");

      yield* executor.dispatch({
        threadId: "thread-1",
        runId: "run-b",
        attemptId: "att-b",
        prompt: "B",
        selection: TEST_SELECTION,
        policy: TEST_POLICY,
      });

      // Late terminal failure belonging to attempt A must not touch attempt B.
      yield* harness.emit({
        type: "turn.terminal",
        providerSessionId: harness.providerSessionId,
        at: "2026-11-26T00:00:03.000Z",
        threadId: "thread-1",
        providerThreadId: harness.providerThreadId,
        runId: "run-a",
        attemptId: "att-a",
        providerTurnId: first.providerTurnId,
        status: "failed",
        error: { code: "Provider:LateError", message: "late" },
      });

      yield* Effect.yieldNow;
      expect(state.attempts.get("att-a")?.status).toBe("succeeded");
      expect(state.attempts.get("att-b")?.status).toBe("running");
      expect(state.runStates.get("run-b")?.status).toBe("running");

      yield* executor.closeAll;
    }),
  );

  it.effect("defers interrupt requested during dispatching and cancels only upon turn.terminal", () =>
    Effect.gen(function* () {
      const startTurnGate = yield* Deferred.make<void>();
      const startTurnEntered = yield* Deferred.make<void>();
      const harness = yield* makeFakeAdapter({
        onStartTurn: () =>
          Effect.gen(function* () {
            yield* Deferred.succeed(startTurnEntered, undefined);
            yield* Deferred.await(startTurnGate);
            return "pturn-cancel";
          }),
      });
      const { store, state } = makeMemoryStore();
      const executor = makeRunExecutor({
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
      });

      const dispatchFiber = yield* Effect.forkChild(
        executor.dispatch({
          threadId: "thread-1",
          runId: "run-cancel",
          attemptId: "att-cancel",
          prompt: "cancel me",
          selection: TEST_SELECTION,
          policy: TEST_POLICY,
        }),
      );

      yield* Deferred.await(startTurnEntered);
      yield* executor.interrupt({ threadId: "thread-1", attemptId: "att-cancel" });
      expect(harness.interrupts).toHaveLength(0);
      expect(state.attempts.get("att-cancel")?.status).toBe("dispatching");

      yield* Deferred.succeed(startTurnGate, undefined);
      yield* Fiber.join(dispatchFiber);

      expect(harness.interrupts).toStrictEqual([
        { attemptId: "att-cancel", providerTurnId: "pturn-cancel" },
      ]);
      expect(state.attempts.get("att-cancel")?.status).toBe("running");

      yield* harness.emit({
        type: "turn.terminal",
        providerSessionId: harness.providerSessionId,
        at: "2026-11-26T00:00:04.000Z",
        threadId: "thread-1",
        providerThreadId: harness.providerThreadId,
        runId: "run-cancel",
        attemptId: "att-cancel",
        providerTurnId: "pturn-cancel",
        status: "interrupted",
      });

      const settled = yield* executor.waitForAttempt("att-cancel");
      expect(settled.status).toBe("cancelled");
      expect(state.runStates.get("run-cancel")?.status).toBe("cancelled");

      yield* executor.closeAll;
    }),
  );

  it.effect("marks running attempt as unknown and forwards approval/snapshot on active lease", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, state } = makeMemoryStore();
      const executor = makeRunExecutor({
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
      });

      yield* executor.dispatch({
        threadId: "thread-1",
        runId: "run-live",
        attemptId: "att-live",
        prompt: "live",
        selection: TEST_SELECTION,
        policy: TEST_POLICY,
      });

      yield* executor.respondToRequest({
        threadId: "thread-1",
        attemptId: "att-live",
        response: { requestId: "req-1", kind: "approval", decision: "accept" },
      });
      expect(harness.responses).toHaveLength(1);

      const snapshot = yield* executor.readThreadSnapshot({
        threadId: "thread-1",
        attemptId: "att-live",
      });
      expect(snapshot.providerThreadId).toBe(harness.providerThreadId);

      yield* harness.breakSession(
        new ProviderSessionError({ code: "PROCESS_CRASH", message: "codex exited" }),
      );

      const settled = yield* executor.waitForAttempt("att-live");
      expect(settled.status).toBe("unknown");
      expect(state.runStates.get("run-live")?.status).toBe("failed");
      expect(state.runStates.get("run-live")?.error?.code).toBe("Runtime:OutcomeUnknown");

      yield* executor.closeAll;
    }),
  );
});
