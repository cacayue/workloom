import { describe, expect, it } from "@effect/vitest";
import type {
  ModelSelection,
  ProviderInstanceId,
  ProviderSessionId,
  ProviderThreadId,
  ThreadId,
} from "@workloom/contracts";
import type {
  ProviderAdapter,
  ProviderRuntimePolicy,
  ProviderSessionError,
  ProviderSessionEvent,
  ProviderSessionRuntime,
  ProviderThreadSnapshot,
} from "@workloom/provider-core";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { makeProviderSessionManager } from "../session-manager.ts";

const INSTANCE_ID: ProviderInstanceId = "codex";
const SELECTION: ModelSelection = {
  instanceId: INSTANCE_ID,
  model: "gpt-5.4",
  options: [],
};
const POLICY: ProviderRuntimePolicy = {
  runtimeMode: "auto",
  interactionMode: "default",
  cwd: "/tmp/workloom-session-test",
};

function makeFakeAdapter(options?: {
  readonly onOpenSession?: (openSeq: number) => Effect.Effect<void, ProviderSessionError, Scope.Scope>;
  readonly onCloseScope?: (openSeq: number) => Effect.Effect<void>;
}) {
  let openCount = 0;
  let activeCritical = 0;
  let maxConcurrentCritical = 0;

  const enterCritical = Effect.sync(() => {
    activeCritical += 1;
    if (activeCritical > maxConcurrentCritical) {
      maxConcurrentCritical = activeCritical;
    }
  });
  const leaveCritical = Effect.sync(() => {
    activeCritical -= 1;
  });

  const adapter: ProviderAdapter = {
    instanceId: INSTANCE_ID,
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
      Effect.gen(function* () {
        openCount += 1;
        const seq = openCount;
        const providerSessionId: ProviderSessionId = `psess-${seq}`;
        const providerThreadId: ProviderThreadId = `pthread-${seq}`;
        const queue = yield* Queue.unbounded<ProviderSessionEvent, ProviderSessionError>();

        yield* enterCritical;
        yield* Effect.ensuring(
          options?.onOpenSession ? options.onOpenSession(seq) : Effect.void,
          leaveCritical,
        );

        if (options?.onCloseScope) {
          const onCloseScope = options.onCloseScope;
          yield* Effect.addFinalizer(() =>
            enterCritical.pipe(
              Effect.andThen(Effect.ensuring(onCloseScope(seq), leaveCritical)),
            ),
          );
        }

        const runtime: ProviderSessionRuntime = {
          instanceId: INSTANCE_ID,
          driverKind: "codex",
          providerSessionId,
          events: Stream.fromQueue(queue),
          subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(queue) }),
          ensureThread: () => Effect.succeed(providerThreadId),
          resumeThread: () => Effect.void,
          startTurn: () => Effect.succeed(`pturn-${seq}`),
          interruptTurn: () => Effect.void,
          respondToRuntimeRequest: () => Effect.void,
          readThreadSnapshot: (input) =>
            Effect.succeed({
              threadId: input.threadId,
              providerThreadId: input.providerThreadId,
              capturedAt: "2026-11-29T00:00:00.000Z",
              title: "Session snapshot",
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
    openSessionCount: () => openCount,
    maxConcurrentCritical: () => maxConcurrentCritical,
  };
}

describe("ProviderSessionManager lock table", () => {
  it.effect("does not create or leak lock entries on readLiveHistory misses or idle closes", () =>
    Effect.gen(function* () {
      const harness = makeFakeAdapter();
      const manager = makeProviderSessionManager({
        onEvent: () => Effect.void,
      });

      expect(manager.activeLockCount()).toBe(0);

      for (let i = 0; i < 20; i += 1) {
        const missing = yield* manager.readLiveHistory(`missing-${i}` as ThreadId, {
          instanceId: INSTANCE_ID,
          providerThreadId: "pthread-missing",
        });
        expect(missing).toBeNull();
      }
      expect(manager.activeLockCount()).toBe(0);

      yield* manager.closeSession("missing-close");
      yield* manager.closeIdleSession("missing-idle-close");
      expect(manager.activeLockCount()).toBe(0);

      const lease = yield* manager.acquireForAttempt({
        adapter: harness.adapter,
        threadId: "thread-1",
        runId: "run-1",
        attemptId: "att-1",
        selection: SELECTION,
        policy: POLICY,
      });
      expect(manager.activeLockCount()).toBe(0);

      const wrongInstance = yield* manager.readLiveHistory("thread-1", {
        instanceId: "other-provider",
        providerThreadId: lease.providerThreadId,
      });
      const wrongThread = yield* manager.readLiveHistory("thread-1", {
        instanceId: INSTANCE_ID,
        providerThreadId: "pthread-wrong",
      });
      expect(wrongInstance).toBeNull();
      expect(wrongThread).toBeNull();
      expect(manager.activeLockCount()).toBe(0);

      const hit = yield* manager.readLiveHistory("thread-1", {
        instanceId: INSTANCE_ID,
        providerThreadId: lease.providerThreadId,
      });
      expect(hit?.providerThreadId).toBe(lease.providerThreadId);
      expect(manager.activeLockCount()).toBe(0);

      yield* lease.release;
      expect(manager.activeLockCount()).toBe(0);

      yield* manager.closeAll;
      expect(manager.activeLockCount()).toBe(0);
    }),
  );

  it.effect("serializes concurrent session creation on the same thread and reclaims lock after waiters leave", () =>
    Effect.gen(function* () {
      const openEntered = yield* Deferred.make<void>();
      const openGate = yield* Deferred.make<void>();
      const harness = makeFakeAdapter({
        onOpenSession: () =>
          Deferred.succeed(openEntered, undefined).pipe(
            Effect.andThen(Deferred.await(openGate)),
          ),
      });
      const manager = makeProviderSessionManager({
        onEvent: () => Effect.void,
      });

      const fiber1 = yield* Effect.forkChild(
        manager.acquireForAttempt({
          adapter: harness.adapter,
          threadId: "thread-race",
          runId: "run-1",
          attemptId: "att-1",
          selection: SELECTION,
          policy: POLICY,
        }),
      );

      yield* Deferred.await(openEntered);
      expect(manager.activeLockCount()).toBe(1);

      const fiber2 = yield* Effect.forkChild(
        manager.acquireForAttempt({
          adapter: harness.adapter,
          threadId: "thread-race",
          runId: "run-2",
          attemptId: "att-2",
          selection: SELECTION,
          policy: POLICY,
        }),
      );

      yield* Effect.yieldNow;
      expect(harness.openSessionCount()).toBe(1);
      expect(manager.activeLockCount()).toBe(1);

      yield* Deferred.succeed(openGate, undefined);
      const lease1 = yield* Fiber.join(fiber1);
      const exit2 = yield* Fiber.await(fiber2);

      expect(Exit.isFailure(exit2)).toBe(true);
      if (Exit.isFailure(exit2)) {
        expect(Cause.squash(exit2.cause)).toMatchObject({ code: "SESSION_BUSY" });
      }
      expect(harness.openSessionCount()).toBe(1);
      expect(harness.maxConcurrentCritical()).toBe(1);
      expect(manager.activeLockCount()).toBe(0);

      yield* lease1.release;
      expect(manager.activeLockCount()).toBe(0);

      const lease3 = yield* manager.acquireForAttempt({
        adapter: harness.adapter,
        threadId: "thread-race",
        runId: "run-3",
        attemptId: "att-3",
        selection: SELECTION,
        policy: POLICY,
      });
      expect(lease3.providerSessionId).toBe(lease1.providerSessionId);
      expect(harness.openSessionCount()).toBe(1);
      expect(manager.activeLockCount()).toBe(0);

      yield* manager.closeAll;
      expect(manager.activeLockCount()).toBe(0);
    }),
  );

  it.effect("keeps lock entry while waiters remain so a third arrival cannot double-lock during handoff", () =>
    Effect.gen(function* () {
      const open1Entered = yield* Deferred.make<void>();
      const open1Gate = yield* Deferred.make<void>();
      const closeEntered = yield* Deferred.make<void>();
      const closeGate = yield* Deferred.make<void>();

      const harness = makeFakeAdapter({
        onOpenSession: (seq) =>
          seq === 1
            ? Deferred.succeed(open1Entered, undefined).pipe(
                Effect.andThen(Deferred.await(open1Gate)),
              )
            : Effect.void,
        onCloseScope: (seq) =>
          seq === 1
            ? Deferred.succeed(closeEntered, undefined).pipe(
                Effect.andThen(Deferred.await(closeGate)),
              )
            : Effect.void,
      });

      const manager = makeProviderSessionManager({
        onEvent: () => Effect.void,
      });

      // Fiber 1 enters openSession and holds the per-thread lock.
      const fiber1 = yield* Effect.forkChild(
        manager.acquireForAttempt({
          adapter: harness.adapter,
          threadId: "thread-handoff",
          runId: "run-1",
          attemptId: "att-1",
          selection: SELECTION,
          policy: POLICY,
        }),
      );
      yield* Deferred.await(open1Entered);

      // Fiber 2 queues on the same thread lock to close the session once Fiber 1 exits.
      const fiber2 = yield* Effect.forkChild(manager.closeSession("thread-handoff"));
      yield* Effect.yieldNow;
      expect(manager.activeLockCount()).toBe(1);

      // Fiber 1 finishes; because Fiber 2 is waiting, the lock must NOT be removed.
      yield* Deferred.succeed(open1Gate, undefined);
      yield* Fiber.join(fiber1);

      // Fiber 2 now holds the same lock inside Scope.close.
      yield* Deferred.await(closeEntered);
      expect(manager.activeLockCount()).toBe(1);

      // Fiber 3 arrives while Fiber 2 is still closing; it must queue behind Fiber 2, not create a second lock.
      const fiber3 = yield* Effect.forkChild(
        manager.acquireForAttempt({
          adapter: harness.adapter,
          threadId: "thread-handoff",
          runId: "run-3",
          attemptId: "att-3",
          selection: SELECTION,
          policy: POLICY,
        }),
      );
      yield* Effect.yieldNow;
      yield* Effect.yieldNow;

      expect(harness.openSessionCount()).toBe(1);
      expect(harness.maxConcurrentCritical()).toBe(1);
      expect(manager.activeLockCount()).toBe(1);

      // Allow Fiber 2 to finish Scope.close; Fiber 3 then acquires and opens session 2 sequentially.
      yield* Deferred.succeed(closeGate, undefined);
      yield* Fiber.join(fiber2);
      const lease3 = yield* Fiber.join(fiber3);

      expect(lease3.providerSessionId).toBe("psess-2");
      expect(harness.openSessionCount()).toBe(2);
      expect(harness.maxConcurrentCritical()).toBe(1);
      expect(manager.activeLockCount()).toBe(0);

      yield* manager.closeAll;
      expect(manager.activeLockCount()).toBe(0);
    }),
  );

  it.effect("reclaims the lock entry even when a queued waiter is interrupted", () =>
    Effect.gen(function* () {
      const openEntered = yield* Deferred.make<void>();
      const openGate = yield* Deferred.make<void>();
      const harness = makeFakeAdapter({
        onOpenSession: () =>
          Deferred.succeed(openEntered, undefined).pipe(
            Effect.andThen(Deferred.await(openGate)),
          ),
      });
      const manager = makeProviderSessionManager({
        onEvent: () => Effect.void,
      });

      const fiber1 = yield* Effect.forkChild(
        manager.acquireForAttempt({
          adapter: harness.adapter,
          threadId: "thread-interrupt",
          runId: "run-1",
          attemptId: "att-1",
          selection: SELECTION,
          policy: POLICY,
        }),
      );
      yield* Deferred.await(openEntered);

      const waiterFiber = yield* Effect.forkChild(
        manager.acquireForAttempt({
          adapter: harness.adapter,
          threadId: "thread-interrupt",
          runId: "run-2",
          attemptId: "att-2",
          selection: SELECTION,
          policy: POLICY,
        }),
      );
      yield* Effect.yieldNow;
      expect(manager.activeLockCount()).toBe(1);

      yield* Fiber.interrupt(waiterFiber);
      expect(manager.activeLockCount()).toBe(1);

      yield* Deferred.succeed(openGate, undefined);
      yield* Fiber.join(fiber1);
      expect(manager.activeLockCount()).toBe(0);

      yield* manager.closeAll;
      expect(manager.activeLockCount()).toBe(0);
    }),
  );
});
