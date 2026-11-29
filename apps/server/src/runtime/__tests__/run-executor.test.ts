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
import { LiveStreamHub } from "../live-stream-hub.ts";
import { makeRunExecutor, RunExecutorError } from "../run-executor.ts";
import type { RuntimeExecutionStore } from "../runtime-ports.ts";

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

function makeMemoryStore(): {
  readonly store: RuntimeExecutionStore;
  readonly onSessionEvent: (input: {
    readonly threadId: ThreadId;
    readonly runId?: RunId;
    readonly attemptId?: AttemptId;
    readonly event: ProviderSessionEvent;
  }) => Effect.Effect<void>;
  readonly state: MemoryStoreState;
} {
  const state: MemoryStoreState = {
    attempts: new Map(),
    runStates: new Map(),
    threadBindings: new Map(),
    events: [],
  };

  const isTerminalRun = (status: string | undefined) =>
    status === "succeeded" || status === "failed" || status === "cancelled";

  const store: RuntimeExecutionStore = {
    claimNext: () => null,
    failPreparation: ({ runId, error }) => {
      state.runStates.set(runId, { status: "failed", error });
    },
    recordIntent: ({ threadId, attempt }) => {
      state.threadBindings.set(threadId, attempt.providerThreadId);
      state.attempts.set(attempt.id, attempt);
      return true;
    },
    recordFact: ({ runId, attemptId, at, fact }) => {
      const existing = state.attempts.get(attemptId);
      if (
        !existing ||
        existing.runId !== runId ||
        existing.dispatch.kind !== "possiblyDelivered" ||
        existing.native.kind === "terminal"
      ) {
        return;
      }

      const existingRun = state.runStates.get(runId);
      const existingStartedAt =
        existing.native.kind === "identified" ? existing.native.startedAt : null;

      if (fact.kind === "identified" || fact.kind === "terminal") {
        const nextNative = {
          ...fact,
          startedAt: existingStartedAt ?? fact.startedAt,
        };
        state.attempts.set(attemptId, { ...existing, native: nextNative });
        if (!isTerminalRun(existingRun?.status)) {
          const nextStatus =
            fact.kind === "identified"
              ? "running"
              : fact.outcome === "completed"
                ? "succeeded"
                : fact.outcome === "failed"
                  ? "failed"
                  : "cancelled";
          const startedAt =
            existingRun?.startedAt ?? nextNative.startedAt ?? (nextStatus === "running" ? at : undefined);
          state.runStates.set(runId, {
            status: nextStatus,
            ...(startedAt !== undefined ? { startedAt } : {}),
            ...(fact.kind === "terminal" && fact.error !== undefined ? { error: fact.error } : {}),
          });
        }
        return;
      }

      state.attempts.set(attemptId, { ...existing, dispatch: fact });
      if (!isTerminalRun(existingRun?.status)) {
        const error: ErrorInfo =
          fact.kind === "possiblyDelivered"
            ? { code: fact.loss.reason, message: "Provider 回合结果待核对" }
            : fact.error;
        state.runStates.set(runId, {
          status: "failed",
          ...(existingRun?.startedAt !== undefined ? { startedAt: existingRun.startedAt } : {}),
          error,
        });
      }
    },
    recoverPreviousProcess: () => {},
  };

  const onSessionEvent = (eventInput: {
    readonly threadId: ThreadId;
    readonly runId?: RunId;
    readonly attemptId?: AttemptId;
    readonly event: ProviderSessionEvent;
  }) =>
    Effect.sync(() => {
      state.events.push(eventInput);
    });

  return { store, onSessionEvent, state };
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
      const { store, onSessionEvent, state } = makeMemoryStore();
      const executor = makeRunExecutor({
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        onSessionEvent,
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
      expect(state.attempts.get("att-1")?.native).toStrictEqual({
        kind: "identified",
        turnId: first.providerTurnId,
        startedAt: null,
      });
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
      expect(settledFirst.native).toMatchObject({
        kind: "terminal",
        turnId: first.providerTurnId,
        outcome: "completed",
        endedAt: null,
      });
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
      expect(settled.native).toMatchObject({
        kind: "terminal",
        turnId: "pturn-fast",
        outcome: "completed",
      });
      expect(state.attempts.get("att-fast")?.native).toMatchObject({
        kind: "terminal",
        turnId: "pturn-fast",
        outcome: "completed",
      });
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
      expect(state.attempts.get("att-a")?.native).toMatchObject({
        kind: "terminal",
        outcome: "completed",
      });
      expect(state.attempts.get("att-b")?.native.kind).toBe("identified");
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
      expect(state.attempts.get("att-cancel")?.dispatch).toStrictEqual({
        kind: "possiblyDelivered",
        loss: null,
      });
      expect(state.attempts.get("att-cancel")?.native).toStrictEqual({ kind: "unobserved" });

      yield* Deferred.succeed(startTurnGate, undefined);
      yield* Fiber.join(dispatchFiber);

      expect(harness.interrupts).toStrictEqual([
        { attemptId: "att-cancel", providerTurnId: "pturn-cancel" },
      ]);
      expect(state.attempts.get("att-cancel")?.native).toStrictEqual({
        kind: "identified",
        turnId: "pturn-cancel",
        startedAt: null,
      });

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
      expect(settled.native).toMatchObject({
        kind: "terminal",
        turnId: "pturn-cancel",
        outcome: "interrupted",
      });
      expect(state.runStates.get("run-cancel")?.status).toBe("cancelled");

      yield* executor.closeAll;
    }),
  );

  it.effect("marks running attempt with streamLost and forwards approval/snapshot on active lease", () =>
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
      expect(settled.dispatch).toMatchObject({
        kind: "possiblyDelivered",
        loss: { reason: "streamLost" },
      });
      expect(settled.native.kind).toBe("identified");
      expect(settled.release).toBeNull();
      expect(state.runStates.get("run-live")?.status).toBe("failed");
      expect(state.runStates.get("run-live")?.error?.code).toBe("streamLost");

      yield* executor.closeAll;
    }),
  );

  it.effect("injects <runtime_info> hostInstructions, tracks pendingRequests, and forwards session.notice to LiveStreamHub", () =>
    Effect.gen(function* () {
      let capturedTurnInput: ProviderTurnInput | undefined;
      const harness = yield* makeFakeAdapter({
        onStartTurn: (input) => {
          capturedTurnInput = input;
          return Effect.succeed("pturn-v2");
        },
      });
      const { store } = makeMemoryStore();
      const liveHub = new LiveStreamHub();
      const liveEvents: Array<{ readonly type: string }> = [];
      const requestSeen = yield* Deferred.make<void>();
      liveHub.subscribe("thread-1", (event) => {
        liveEvents.push(event);
        if (event.type === "live.request") {
          Effect.runSync(Deferred.succeed(requestSeen, undefined));
        }
      });

      const executor = makeRunExecutor({
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        liveHub,
        now: () => "2026-11-29T08:00:00.000Z",
      });

      yield* executor.dispatch({
        threadId: "thread-1",
        runId: "run-v2",
        attemptId: "att-v2",
        prompt: "check runtime",
        selection: {
          instanceId: TEST_INSTANCE_ID,
          model: "gpt-6.2-astra",
          options: [{ id: "reasoningEffort", value: "medium" }],
        },
        policy: TEST_POLICY,
      });

      expect(capturedTurnInput?.prompt).toBe("check runtime");
      expect(capturedTurnInput?.hostInstructions).toHaveLength(1);
      expect(capturedTurnInput?.hostInstructions?.[0]?.text).toContain("gpt-6.2-astra");
      expect(capturedTurnInput?.hostInstructions?.[0]?.text).toContain("medium reasoning effort");
      expect(capturedTurnInput?.hostInstructions?.[0]?.text).toContain("auto runtime mode");

      yield* harness.emit({
        type: "session.notice",
        providerSessionId: harness.providerSessionId,
        at: "2026-11-29T08:00:01.000Z",
        notice: {
          noticeId: "mcp:broken",
          level: "warning",
          source: "mcp",
          title: "MCP 服务启动失败",
          message: "broken：failed",
        },
      });

      yield* harness.emit({
        type: "runtime_request.updated",
        scope: "turn",
        providerSessionId: harness.providerSessionId,
        at: "2026-11-29T08:00:02.000Z",
        threadId: "thread-1",
        providerThreadId: harness.providerThreadId,
        runId: "run-v2",
        attemptId: "att-v2",
        providerTurnId: "pturn-v2",
        request: {
          id: "req-approve",
          providerSessionId: harness.providerSessionId,
          providerTurnId: "pturn-v2",
          status: "pending",
          kind: "approval",
          prompt: "rm -rf nope",
          allowedDecisions: ["accept", "decline"],
        },
      });

      yield* Deferred.await(requestSeen);

      expect(executor.listPendingRequests("thread-1")).toHaveLength(1);
      expect(liveEvents.some((e) => e.type === "live.notice")).toBe(true);
      expect(liveEvents.some((e) => e.type === "live.request")).toBe(true);

      yield* harness.emit({
        type: "turn.terminal",
        providerSessionId: harness.providerSessionId,
        at: "2026-11-29T08:00:03.000Z",
        threadId: "thread-1",
        providerThreadId: harness.providerThreadId,
        runId: "run-v2",
        attemptId: "att-v2",
        providerTurnId: "pturn-v2",
        status: "completed",
      });

      yield* executor.waitForAttempt("att-v2");
      expect(executor.listPendingRequests("thread-1")).toStrictEqual([]);
      yield* executor.closeAll;
      liveHub.closeAll();
    }),
  );
});
