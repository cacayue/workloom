import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import type { ModelSelection, ProviderSessionId, ProviderThreadId } from "@workloom/contracts";
import type {
  ProviderAdapter,
  ProviderRuntimePolicy,
  ProviderSessionError,
  ProviderSessionEvent,
  ProviderSessionRuntime,
  ProviderThreadSnapshot,
} from "@workloom/provider-core";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { makeRunExecutor } from "../../runtime/run-executor.ts";
import { makeSqliteRuntimeStore, PersistenceError } from "../runtime-store.ts";
import { openSqliteDatabase, openSqliteDatabaseScoped } from "../sqlite.ts";

const TEST_SELECTION: ModelSelection = {
  instanceId: "codex",
  model: "gpt-5.4",
  options: [],
};

const TEST_POLICY: ProviderRuntimePolicy = {
  runtimeMode: "auto",
  interactionMode: "default",
  cwd: "/tmp/workloom-sqlite-test",
};

function makeSimpleAdapter() {
  return Effect.gen(function* () {
    const queue = yield* Queue.unbounded<ProviderSessionEvent, ProviderSessionError>();
    const providerSessionId: ProviderSessionId = "psess-sql-1";
    const providerThreadId: ProviderThreadId = "pthread-sql-1";

    const adapter: ProviderAdapter = {
      instanceId: "codex",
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
        Effect.succeed({
          instanceId: "codex",
          driverKind: "codex",
          providerSessionId,
          events: Stream.fromQueue(queue),
          subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(queue) }),
          ensureThread: () => Effect.succeed(providerThreadId),
          resumeThread: () => Effect.void,
          startTurn: () => Effect.succeed("pturn-sql-1"),
          interruptTurn: () => Effect.void,
          respondToRuntimeRequest: () => Effect.void,
          readThreadSnapshot: (input) =>
            Effect.succeed({
              threadId: input.threadId,
              providerThreadId: input.providerThreadId,
              capturedAt: "2026-11-26T00:00:00.000Z",
              title: null,
              latestTurn: null,
              messages: [],
              toolCalls: [],
              pendingRequests: [],
            } satisfies ProviderThreadSnapshot),
        } satisfies ProviderSessionRuntime),
    };

    const emit = (event: ProviderSessionEvent) => Queue.offer(queue, event).pipe(Effect.asVoid);

    return { adapter, emit, providerSessionId, providerThreadId };
  });
}

describe("SqliteRuntimeStore", () => {
  it.effect("enforces idempotent command acceptance, detects payload conflict, and claims outbox once", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped(":memory:");
        const store = makeSqliteRuntimeStore(db, { now: () => "2026-11-26T00:00:00.000Z" });

        const thread = yield* store.createThread({ id: "thread-1", title: "SQLite test" });
        expect(thread.status).toBe("active");

        const first = yield* store.acceptSendMessageCommand({
          scope: "local",
          commandId: "cmd-1",
          threadId: "thread-1",
          prompt: "hello",
          selection: TEST_SELECTION,
          policy: TEST_POLICY,
        });
        expect(first.created).toBe(true);

        const retry = yield* store.acceptSendMessageCommand({
          scope: "local",
          commandId: "cmd-1",
          threadId: "thread-1",
          prompt: "hello",
          selection: TEST_SELECTION,
          policy: TEST_POLICY,
        });
        expect(retry.created).toBe(false);
        expect(retry.runId).toBe(first.runId);

        const conflictExit = yield* Effect.exit(
          store.acceptSendMessageCommand({
            scope: "local",
            commandId: "cmd-1",
            threadId: "thread-1",
            prompt: "different payload",
            selection: TEST_SELECTION,
            policy: TEST_POLICY,
          }),
        );
        expect(Exit.isFailure(conflictExit)).toBe(true);
        if (Exit.isFailure(conflictExit)) {
          const squashed = Cause.squash(conflictExit.cause);
          expect(squashed).toBeInstanceOf(PersistenceError);
          expect((squashed as PersistenceError).code).toBe("Runtime:CommandConflict");
        }

        const claimed = yield* store.claimPendingDispatches();
        expect(claimed).toHaveLength(1);
        expect(claimed[0]?.runId).toBe(first.runId);

        const claimedAgain = yield* store.claimPendingDispatches();
        expect(claimedAgain).toHaveLength(0);
      }),
    ),
  );

  it.effect("persists RunExecutor lifecycle to a real WAL SQLite file and recovers across reopen", () =>
    Effect.gen(function* () {
      const tempDir = mkdtempSync(join(tmpdir(), "workloom-sqlite-"));
      const dbPath = join(tempDir, "runtime.db");

      try {
        const harness = yield* makeSimpleAdapter();
        const db1 = openSqliteDatabase(dbPath);
        try {
          const store1 = makeSqliteRuntimeStore(db1, { now: () => "2026-11-26T00:00:00.000Z" });
          yield* store1.createThread({ id: "thread-wal" });
          const accepted = yield* store1.acceptSendMessageCommand({
            scope: "local",
            commandId: "cmd-wal-1",
            threadId: "thread-wal",
            prompt: "summarize repo",
            selection: TEST_SELECTION,
            policy: TEST_POLICY,
          });

          const [dispatch] = yield* store1.claimPendingDispatches();
          expect(dispatch?.runId).toBe(accepted.runId);

          const executor = makeRunExecutor({
            resolveAdapter: () => Effect.succeed(harness.adapter),
            store: store1,
            now: () => "2026-11-26T00:00:01.000Z",
          });

          const dispatched = yield* executor.dispatch({
            threadId: dispatch!.threadId,
            runId: dispatch!.runId,
            attemptId: "att-wal-1",
            prompt: dispatch!.prompt,
            selection: dispatch!.selection,
            policy: dispatch!.policy,
          });

          yield* harness.emit({
            type: "message.updated",
            providerSessionId: harness.providerSessionId,
            at: "2026-11-26T00:00:02.000Z",
            threadId: "thread-wal",
            providerThreadId: harness.providerThreadId,
            runId: accepted.runId,
            attemptId: "att-wal-1",
            providerTurnId: dispatched.providerTurnId,
            message: {
              messageId: "msg-1",
              providerTurnId: dispatched.providerTurnId,
              role: "assistant",
              text: "Done.",
            },
          });

          yield* harness.emit({
            type: "turn.terminal",
            providerSessionId: harness.providerSessionId,
            at: "2026-11-26T00:00:03.000Z",
            threadId: "thread-wal",
            providerThreadId: harness.providerThreadId,
            runId: accepted.runId,
            attemptId: "att-wal-1",
            providerTurnId: dispatched.providerTurnId,
            status: "completed",
          });

          const settled = yield* executor.waitForAttempt("att-wal-1");
          expect(settled.status).toBe("succeeded");
          yield* executor.closeAll;
        } finally {
          db1.close();
        }

        const db2 = openSqliteDatabase(dbPath);
        try {
          const store2 = makeSqliteRuntimeStore(db2);
          const runs = yield* store2.listRunsByThread("thread-wal");
          expect(runs).toHaveLength(1);
          expect(runs[0]?.status).toBe("succeeded");

          const attempts = yield* store2.listAttemptsByRun(runs[0]!.id);
          expect(attempts).toHaveLength(1);
          expect(attempts[0]?.status).toBe("succeeded");
          expect(attempts[0]?.providerThreadId).toBe(harness.providerThreadId);
          expect(attempts[0]?.providerTurnId).toBe("pturn-sql-1");

          const binding = yield* store2.getThreadProviderBinding({
            threadId: "thread-wal",
            instanceId: "codex",
          });
          expect(binding).toBe(harness.providerThreadId);

          const allEvents = yield* store2.listThreadEventsAfter({
            threadId: "thread-wal",
            afterSeq: 0,
          });
          expect(allEvents.map((entry) => entry.eventType)).toStrictEqual([
            "message.updated",
            "turn.terminal",
          ]);

          const tailEvents = yield* store2.listThreadEventsAfter({
            threadId: "thread-wal",
            afterSeq: allEvents[0]!.seq,
          });
          expect(tailEvents).toHaveLength(1);
          expect(tailEvents[0]?.eventType).toBe("turn.terminal");
        } finally {
          db2.close();
        }
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    }),
  );

  it.effect("guards terminal rows against regression and persists prepare-failed and unknown outcomes", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped(":memory:");
        const store = makeSqliteRuntimeStore(db, { now: () => "2026-11-26T00:00:00.000Z" });

        yield* store.createThread({ id: "thread-guard" });

        const run1 = yield* store.acceptSendMessageCommand({
          scope: "local",
          commandId: "cmd-guard-1",
          threadId: "thread-guard",
          prompt: "p1",
          selection: TEST_SELECTION,
          policy: TEST_POLICY,
        });
        yield* store.markRunPrepareFailed({
          runId: run1.runId,
          finishedAt: "2026-11-26T00:00:01.000Z",
          error: { code: "Runtime:ProviderNotFound", message: "missing" },
        });
        const failedRun = yield* store.getRun(run1.runId);
        expect(failedRun?.status).toBe("failed");
        if (failedRun?.status === "failed") {
          expect(failedRun.startedAt).toBeUndefined();
          expect(failedRun.error.code).toBe("Runtime:ProviderNotFound");
        }
        expect(yield* store.listAttemptsByRun(run1.runId)).toHaveLength(0);

        const run2 = yield* store.acceptSendMessageCommand({
          scope: "local",
          commandId: "cmd-guard-2",
          threadId: "thread-guard",
          prompt: "p2",
          selection: TEST_SELECTION,
          policy: TEST_POLICY,
        });
        yield* store.recordAttemptDispatching({
          attempt: {
            id: "att-guard-2",
            runId: run2.runId,
            providerId: "codex",
            dispatchedAt: "2026-11-26T00:00:02.000Z",
            status: "dispatching",
          },
        });
        yield* store.markAttemptRunning({
          runId: run2.runId,
          attemptId: "att-guard-2",
          providerSessionId: "ps-1",
          providerThreadId: "pt-1",
          providerTurnId: "pturn-1",
          startedAt: "2026-11-26T00:00:03.000Z",
        });
        yield* store.markAttemptTerminal({
          runId: run2.runId,
          attemptId: "att-guard-2",
          attempt: {
            id: "att-guard-2",
            runId: run2.runId,
            providerId: "codex",
            dispatchedAt: "2026-11-26T00:00:02.000Z",
            providerSessionId: "ps-1",
            providerThreadId: "pt-1",
            providerTurnId: "pturn-1",
            status: "unknown",
            startedAt: "2026-11-26T00:00:03.000Z",
          },
          runStatus: "failed",
          finishedAt: "2026-11-26T00:00:04.000Z",
          error: { code: "Runtime:OutcomeUnknown", message: "session broken" },
        });

        // Attempt to regress terminal row must be ignored.
        yield* store.markAttemptRunning({
          runId: run2.runId,
          attemptId: "att-guard-2",
          providerSessionId: "ps-1",
          providerThreadId: "pt-1",
          providerTurnId: "pturn-1",
          startedAt: "2026-11-26T00:00:05.000Z",
        });

        const [attempt2] = yield* store.listAttemptsByRun(run2.runId);
        expect(attempt2?.status).toBe("unknown");
        const fetchedRun2 = yield* store.getRun(run2.runId);
        expect(fetchedRun2?.status).toBe("failed");
      }),
    ),
  );
});
