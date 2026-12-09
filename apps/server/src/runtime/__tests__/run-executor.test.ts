import { describe, expect, it } from "@effect/vitest";
import type {
  Attempt,
  AttemptId,
  FirstExecutionContext,
  ModelSelection,
  ProviderInstanceId,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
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
import { eq } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import { openSqliteDatabaseScoped } from "../../persistence/sqlite.ts";
import { createRuntimeExecutionStore } from "../../persistence/runtime/execution-store.ts";
import { createCancellationStore } from "../../persistence/runtime/cancellation-store.ts";
import { rowToAttempt } from "../../persistence/runtime/attempt-row.ts";
import { attempts, runs, threadInputs, threads, threadProviderBindings } from "../../persistence/runtime/schema.ts";
import { makeProviderSessionManager } from "../session-manager.ts";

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

function isSettledAttempt(attempt: Attempt | undefined): attempt is Attempt {
  return (
    attempt !== undefined &&
    (attempt.native.kind === "terminal" ||
      attempt.dispatch.kind !== "possiblyDelivered" ||
      attempt.dispatch.loss !== null)
  );
}

function makeLeaseReleaseTracker() {
  const released = new Set<AttemptId>();
  const waiters = new Map<AttemptId, Deferred.Deferred<void>>();

  const createSessionManager: typeof makeProviderSessionManager = (options) => {
    const inner = makeProviderSessionManager(options);
    return {
      ...inner,
      acquireForAttempt: (input) =>
        inner.acquireForAttempt(input).pipe(
          Effect.map((lease) => ({
            ...lease,
            release: lease.release.pipe(
              Effect.tap(() =>
                Effect.sync(() => {
                  released.add(input.attemptId);
                  const waiter = waiters.get(input.attemptId);
                  if (waiter) {
                    Effect.runSync(Deferred.succeed(waiter, undefined));
                    waiters.delete(input.attemptId);
                  }
                }),
              ),
            ),
          })),
        ),
    };
  };

  const awaitLeaseRelease = (attemptId: AttemptId): Effect.Effect<void> =>
    Effect.gen(function* () {
      if (released.has(attemptId)) {
        return;
      }
      let waiter = waiters.get(attemptId);
      if (!waiter) {
        waiter = yield* Deferred.make<void>();
        waiters.set(attemptId, waiter);
      }
      yield* Deferred.await(waiter);
    });

  return { createSessionManager, awaitLeaseRelease };
}

const makeStore = Effect.gen(function* () {
  const db = yield* openSqliteDatabaseScoped({
    dbPath: ":memory:",
    migrationsFolder: fileURLToPath(new URL("../../../drizzle/", import.meta.url)),
  });
  const store = createRuntimeExecutionStore(db);
  const at = "2026-11-26T00:00:00.000Z";
  function claim(threadId: string, runId: string, prompt: string, selection = TEST_SELECTION) {
    const firstContext: FirstExecutionContext = { projectId: null, worktreeId: null, checkout: null, selection, policy: TEST_POLICY };
    db.insert(threads).values({ id: threadId, title: threadId, createdAt: at, updatedAt: at }).onConflictDoNothing().run();
    db.insert(threadInputs).values({ id: runId, threadId, sourceKind: "user", deliveryMode: "auto", status: "queued",
      createdAt: at, updatedAt: at, position: 0, prompt, attachmentsJson: [] }).run();
    db.insert(runs).values({ id: runId, inputId: runId, threadId, status: "queued", firstContextJson: firstContext, createdAt: at }).run();
    const claimed = store.claimNext(at);
    if (claimed?.runId !== runId) throw new Error("Expected queued run to be claimed");
    return claimed;
  }
  function attempt(id: string) {
    const row = db.select().from(attempts).where(eq(attempts.id, id)).get();
    return row && rowToAttempt(row);
  }
  const waiters = new Map<string, Deferred.Deferred<Attempt>>();
  const recordFact = store.recordFact;
  const observedStore = { ...store, recordFact(input: Parameters<typeof recordFact>[0]) {
    recordFact(input);
    const waiter = waiters.get(input.attemptId);
    const current = attempt(input.attemptId);
    if (waiter && isSettledAttempt(current)) Effect.runSync(Deferred.succeed(waiter, current));
  }};
  function awaitAttemptSettled(id: string) {
    return Effect.gen(function* () {
      const current = attempt(id);
      if (isSettledAttempt(current)) return current;
      const waiter = yield* Deferred.make<Attempt>();
      waiters.set(id, waiter);
      return yield* Deferred.await(waiter);
    });
  }
  return { store: observedStore, claim, attempt, awaitAttemptSettled, cancellation: createCancellationStore(db),
    run: (id: string) => db.select().from(runs).where(eq(runs.id, id)).get(),
    binding: (id: string) => db.select().from(threadProviderBindings).where(eq(threadProviderBindings.threadId, id)).get()?.providerThreadId };
});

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
  readonly steerTurn?: NonNullable<ProviderSessionRuntime["steerTurn"]>;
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
          supportsSteer: !!options?.steerTurn,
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
            ...(options?.steerTurn && { steerTurn: options.steerTurn }),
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
  it.effect("steers the identified turn of the matching provider only and forwards AbortSignal", () =>
    Effect.gen(function* () {
      const prompts: string[] = [];
      const gate = yield* Deferred.make<void>();
      const harness = yield* makeFakeAdapter({
        steerTurn: input => Effect.gen(function* () {
          if (input.prompt === "hang") yield* Deferred.await(gate);
          prompts.push(input.prompt);
        }),
      });
      const { store, claim } = yield* makeStore;
      const executor = makeRunExecutor({ store, resolveAdapter: () => Effect.succeed(harness.adapter) });
      yield* executor.dispatchClaimed(claim("t", "r", "start"));
      expect(executor.steerTarget("t", "different")).toBeUndefined();
      expect(executor.steerTarget("t", TEST_INSTANCE_ID)).toBe("r");
      yield* Effect.promise(() => executor.steer("r", "adjust"));
      expect(prompts).toEqual(["adjust"]);

      const controller = new AbortController();
      const pendingSteer = executor.steer("r", "hang", controller.signal);
      controller.abort();
      yield* Effect.promise(() => expect(pendingSteer).rejects.toMatchObject({ code: "Runtime:SteerUnavailable" }));
      yield* executor.closeAll;
    }));
  it.effect("completes a run, releases the lease, and reuses the native session for the next run", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, claim, awaitAttemptSettled, attempt, run, binding } = yield* makeStore;
      const { createSessionManager, awaitLeaseRelease } = makeLeaseReleaseTracker();
      const attemptIds = ["att-1", "att-2"];
      const executor = makeRunExecutor({
        makeAttemptId: () => attemptIds.shift()!,
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        createSessionManager,
        now: () => "2026-11-26T00:00:00.000Z",
      });

      const first = yield* executor.dispatchClaimed(claim("thread-1", "run-1", "hello"));

      expect(first.providerThreadId).toBe(harness.providerThreadId);
      expect(attempt("att-1")?.native).toStrictEqual({
        kind: "identified",
        turnId: first.providerTurnId,
        startedAt: null,
      });
      expect(run("run-1")?.status).toBe("running");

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

      const settledFirst = yield* awaitAttemptSettled("att-1");
      yield* awaitLeaseRelease("att-1");
      expect(settledFirst.native).toMatchObject({
        kind: "terminal",
        turnId: first.providerTurnId,
        outcome: "completed",
        endedAt: null,
      });
      expect(run("run-1")?.status).toBe("succeeded");

      const boundProviderThreadId = binding("thread-1");
      const second = yield* executor.dispatchClaimed(claim("thread-1", "run-2", "follow-up"), boundProviderThreadId);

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
      const { store, claim, awaitAttemptSettled, attempt, run } = yield* makeStore;
      const executor = makeRunExecutor({
        makeAttemptId: () => "att-fast",
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        now: () => "2026-11-26T00:00:00.000Z",
      });

      const dispatchFiber = yield* Effect.forkChild(
        executor.dispatchClaimed(claim("thread-1", "run-fast", "fast")),
      );

      yield* Effect.yieldNow;
      yield* Deferred.succeed(startTurnGate, undefined);
      const dispatched = yield* Fiber.join(dispatchFiber);

      const settled = yield* awaitAttemptSettled("att-fast");
      expect(dispatched.providerTurnId).toBe("pturn-fast");
      expect(settled.native).toMatchObject({
        kind: "terminal",
        turnId: "pturn-fast",
        outcome: "completed",
      });
      expect(attempt("att-fast")?.native).toMatchObject({
        kind: "terminal",
        turnId: "pturn-fast",
        outcome: "completed",
      });
      expect(run("run-fast")?.status).toBe("succeeded");

      yield* executor.closeAll;
    }),
  );

  it.effect("fails a claimed run on SESSION_BUSY and marks prepare failure on missing provider", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, claim, run, attempt } = yield* makeStore;
      const attemptIds = ["att-b", "att-missing"];
      const executor = makeRunExecutor({
        makeAttemptId: () => attemptIds.shift()!,
        createSessionManager: options => ({ ...makeProviderSessionManager(options),
          acquireForAttempt: () => Effect.fail(new ProviderSessionError({ code: "SESSION_BUSY", message: "busy" })),
        }),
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

      const busyExit = yield* Effect.exit(
        executor.dispatchClaimed(claim("thread-1", "run-b", "concurrent")),
      );
      expect(Exit.isFailure(busyExit)).toBe(true);
      expect(run("run-b")).toMatchObject({ status: "failed", errorCode: "Runtime:SessionBusy" });
      expect(attempt("att-b")).toBeUndefined();

      const missingExit = yield* Effect.exit(
        executor.dispatchClaimed(claim("thread-2", "run-missing", "missing provider", { instanceId: "unknown", model: "x", options: [] })),
      );
      expect(Exit.isFailure(missingExit)).toBe(true);
      expect(run("run-missing")?.status).toBe("failed");
      expect(run("run-missing")?.startedAt).toBeNull();

      yield* executor.closeAll;
    }),
  );

  it.effect("isolates late events from a settled attempt so they never affect the next attempt", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, claim, awaitAttemptSettled, attempt, run } = yield* makeStore;
      const { createSessionManager, awaitLeaseRelease } = makeLeaseReleaseTracker();
      const attemptIds = ["att-a", "att-b"];
      const executor = makeRunExecutor({
        makeAttemptId: () => attemptIds.shift()!,
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        createSessionManager,
      });

      const first = yield* executor.dispatchClaimed(claim("thread-1", "run-a", "A"));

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
      yield* awaitAttemptSettled("att-a");
      yield* awaitLeaseRelease("att-a");

      yield* executor.dispatchClaimed(claim("thread-1", "run-b", "B"));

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
      expect(attempt("att-a")?.native).toMatchObject({
        kind: "terminal",
        outcome: "completed",
      });
      expect(attempt("att-b")?.native.kind).toBe("identified");
      expect(run("run-b")?.status).toBe("running");

      yield* executor.closeAll;
    }),
  );

  it.effect("rejects cancellation before identification and cancels only upon turn.terminal", () =>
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
      const { store, claim, awaitAttemptSettled, attempt, run, cancellation } = yield* makeStore;
      const executor = makeRunExecutor({
        makeAttemptId: () => "att-cancel",
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
      });

      const dispatchFiber = yield* Effect.forkChild(
        executor.dispatchClaimed(claim("thread-1", "run-cancel", "cancel me")),
      );

      yield* Deferred.await(startTurnEntered);
      yield* Effect.promise(() => expect(executor.cancelRun(cancellation, "thread-1", "run-cancel")).rejects.toMatchObject({ code: "Runtime:RunNotCancellable" }));
      expect(harness.interrupts).toHaveLength(0);
      expect(attempt("att-cancel")?.dispatch).toStrictEqual({
        kind: "possiblyDelivered",
        loss: null,
      });
      expect(attempt("att-cancel")?.native).toStrictEqual({ kind: "unobserved" });

      yield* Deferred.succeed(startTurnGate, undefined);
      yield* Fiber.join(dispatchFiber);
      yield* Effect.promise(() => executor.cancelRun(cancellation, "thread-1", "run-cancel"));

      yield* harness.emit({ type: "turn.started", providerSessionId: harness.providerSessionId,
        at: "2026-11-26T00:00:03.000Z", threadId: "thread-1", providerThreadId: harness.providerThreadId,
        runId: "run-cancel", attemptId: "att-cancel", providerTurnId: "pturn-cancel" });
      yield* Effect.yieldNow;
      expect(harness.interrupts).toStrictEqual([
        { attemptId: "att-cancel", providerTurnId: "pturn-cancel" },
      ]);
      expect(attempt("att-cancel")?.native).toStrictEqual({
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

      const settled = yield* awaitAttemptSettled("att-cancel");
      expect(settled.native).toMatchObject({
        kind: "terminal",
        turnId: "pturn-cancel",
        outcome: "interrupted",
      });
      expect(run("run-cancel")?.status).toBe("cancelled");

      yield* executor.closeAll;
    }),
  );

  it.effect("marks running attempt with streamLost and reads snapshot on active lease", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeAdapter();
      const { store, claim, awaitAttemptSettled, run } = yield* makeStore;
      const executor = makeRunExecutor({
        makeAttemptId: () => "att-live",
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
      });

      yield* executor.dispatchClaimed(claim("thread-1", "run-live", "live"));

      const snapshot = yield* executor.readThreadSnapshot({
        threadId: "thread-1",
        attemptId: "att-live",
      });
      expect(snapshot.providerThreadId).toBe(harness.providerThreadId);

      yield* harness.breakSession(
        new ProviderSessionError({ code: "PROCESS_CRASH", message: "codex exited" }),
      );

      const settled = yield* awaitAttemptSettled("att-live");
      expect(settled.dispatch).toMatchObject({
        kind: "possiblyDelivered",
        loss: { reason: "streamLost" },
      });
      expect(settled.native.kind).toBe("identified");
      expect(run("run-live")?.status).toBe("failed");
      expect(run("run-live")?.errorCode).toBe("streamLost");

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
      const timeline: Array<{ kind: string; refId: string; finishedAt?: string }> = [];
      const awaitingUpdates: boolean[] = [];
      const { store, claim } = yield* makeStore;
      store.recordTimelineItem = (_runId, entry) => {
        timeline.push({ kind: entry.kind, refId: entry.refId, ...(entry.finishedAt ? { finishedAt: entry.finishedAt } : {}) });
        return entry;
      };
      store.setAwaitingRequest = ({ awaiting }) => { awaitingUpdates.push(awaiting); };
      const liveHub = new LiveStreamHub();
      const liveEvents: Array<{ readonly type: string }> = [];
      const requestSeen = yield* Deferred.make<void>();
      const terminalSeen = yield* Deferred.make<void>();
      liveHub.subscribe("thread-1", (event) => {
        liveEvents.push(event);
        if (event.type === "live.request") {
          Effect.runSync(Deferred.succeed(requestSeen, undefined));
        }
        if (event.type === "live.terminal") {
          Effect.runSync(Deferred.succeed(terminalSeen, undefined));
        }
      });

      const executor = makeRunExecutor({
        makeAttemptId: () => "att-v2",
        resolveAdapter: () => Effect.succeed(harness.adapter),
        store,
        liveHub,
        now: () => "2026-11-29T08:00:00.000Z",
      });

      yield* executor.dispatchClaimed(claim("thread-1", "run-v2", "check runtime", {
          instanceId: TEST_INSTANCE_ID,
          model: "gpt-6.2-astra",
          options: [{ id: "reasoningEffort", value: "medium" }],
        }));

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
      expect(awaitingUpdates).toEqual([true]);
      expect(liveEvents.some((e) => e.type === "live.notice")).toBe(true);
      expect(liveEvents.some((e) => e.type === "live.request")).toBe(true);

      yield* Effect.promise(() => executor.respondToRuntimeRequest("thread-1", "req-approve", { kind: "approval", decision: "accept" }));
      expect(harness.responses).toEqual([{ requestId: "req-approve", kind: "approval", decision: "accept" }]);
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

      yield* Deferred.await(terminalSeen);
      expect(executor.listPendingRequests("thread-1")).toStrictEqual([]);
      expect(timeline.some(item => item.kind === "request" && item.refId === "req-approve" && item.finishedAt === "2026-11-29T08:00:00.000Z")).toBe(true);
      yield* executor.closeAll;
      liveHub.closeAll();
    }),
  );
});
