import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FirstExecutionContext } from "@workloom/contracts";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it } from "vitest";
import { openSqliteDatabaseScoped, type SqliteDb } from "../../sqlite.ts";
import { createRuntimeExecutionStore } from "../execution-store.ts";
import { createSendCommandStore } from "../runtime-store.ts";
import { outboxDispatches, runs } from "../schema.ts";
import { createThreadReadStore } from "../thread-read-store.ts";

const migrationsFolder = fileURLToPath(new URL("../../../../drizzle/", import.meta.url));
const generalBinding = { projectId: null, worktreeId: null } as const;
const checkedGeneral = { binding: generalBinding, project: null, slot: null } as const;

const firstContext: FirstExecutionContext = {
  projectId: null,
  worktreeId: null,
  checkout: null,
  selection: { instanceId: "codex-default", model: "gpt-5.4" },
  policy: { cwd: "/tmp/general", runtimeMode: "auto", interactionMode: "default" },
};

const tempDirs: string[] = [];

function createTempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function withDb<T>(dbPath: string, folder: string, fn: (db: SqliteDb) => T): Promise<T> {
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder: folder });
        return fn(db);
      }),
    ),
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("SQLite execution-store claims, crash recovery, timeline order, and schema invariants", () => {
  it("allows only one competitor to claim a pending outbox row across separate SQLite connections", async () => {
    const dir = createTempDir("workloom-claim-");
    const dbPath = join(dir, "host-state.sqlite");

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const dbA = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const dbB = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const commands = createSendCommandStore(dbA);
          const execA = createRuntimeExecutionStore(dbA);
          const execB = createRuntimeExecutionStore(dbB);

          const launch1 = commands.acceptLaunch({
            command: { scope: "local", commandId: "c1", threadId: "t1", binding: generalBinding, prompt: "first" },
            payloadFingerprint: "fp1",
            firstContext,
            checkedBinding: checkedGeneral,
            at: "2026-11-29T10:00:00.000Z",
          });
          const launch2 = commands.acceptLaunch({
            command: { scope: "local", commandId: "c2", threadId: "t2", binding: generalBinding, prompt: "second" },
            payloadFingerprint: "fp2",
            firstContext,
            checkedBinding: checkedGeneral,
            at: "2026-11-29T10:00:01.000Z",
          });
          if (launch1.kind !== "accepted" || launch2.kind !== "accepted") throw new Error("Expected accepted");

          // Competing claims on two connections never claim the same runId.
          const claimA = execA.claimNext("2026-11-29T10:00:02.000Z");
          const claimB = execB.claimNext("2026-11-29T10:00:02.000Z");
          const claimNone = execA.claimNext("2026-11-29T10:00:02.000Z");

          expect(claimA?.runId).toBe(launch1.receipt.runId);
          expect(claimB?.runId).toBe(launch2.receipt.runId);
          expect(claimNone).toBeNull();

          // Only the first recordIntent transitions outbox claimed -> done; a competing second attempt fails.
          const intent = {
            id: "att-1",
            runId: launch1.receipt.runId,
            instanceId: "codex-default",
            providerThreadId: "pt-1",
            dispatchedAt: "2026-11-29T10:00:03.000Z",
            dispatch: { kind: "possiblyDelivered" as const, loss: null },
            native: { kind: "unobserved" as const },
            release: null,
          };
          expect(execA.recordIntent({ threadId: "t1", attempt: intent, providerSessionId: "ps-1" })).toBe(true);
          expect(execB.recordIntent({
            threadId: "t1",
            attempt: { ...intent, id: "att-duplicate" },
            providerSessionId: "ps-2",
          })).toBe(false);
        }),
      ),
    );
  });

  it("advances run state machine and recovers crashed runs while preserving run_timeline_items order", async () => {
    const dir = createTempDir("workloom-recovery-");
    const dbPath = join(dir, "host-state.sqlite");

    const ids = await withDb(dbPath, migrationsFolder, db => {
      const commands = createSendCommandStore(db);
      const execution = createRuntimeExecutionStore(db);

      // Thread 1: in-flight running attempt with 4 ordered timeline items before crash.
      const t1 = commands.acceptLaunch({
        command: { scope: "local", commandId: "c-run", threadId: "t-running", binding: generalBinding, prompt: "work" },
        payloadFingerprint: "fp-run",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:00.000Z",
      });
      // Thread 2: queued run never claimed before crash.
      const t2 = commands.acceptLaunch({
        command: { scope: "local", commandId: "c-queued", threadId: "t-queued", binding: generalBinding, prompt: "wait" },
        payloadFingerprint: "fp-queued",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:01.000Z",
      });
      // Thread 3: completed run that must remain untouched by crash recovery.
      const t3 = commands.acceptLaunch({
        command: { scope: "local", commandId: "c-done", threadId: "t-done", binding: generalBinding, prompt: "done" },
        payloadFingerprint: "fp-done",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:02.000Z",
      });
      if (t1.kind !== "accepted" || t2.kind !== "accepted" || t3.kind !== "accepted") throw new Error("Expected accepted");

      // Claim t1 and dispatch it to running state.
      const claimed1 = execution.claimNext("2026-11-29T10:00:03.000Z");
      expect(claimed1?.runId).toBe(t1.receipt.runId);
      expect(execution.recordIntent({
        threadId: "t-running",
        providerSessionId: "ps-1",
        attempt: {
          id: "att-running",
          runId: t1.receipt.runId,
          instanceId: "codex-default",
          providerThreadId: "pt-running",
          dispatchedAt: "2026-11-29T10:00:04.000Z",
          dispatch: { kind: "possiblyDelivered", loss: null },
          native: { kind: "unobserved" },
          release: null,
        },
      })).toBe(true);
      execution.recordFact({
        runId: t1.receipt.runId,
        attemptId: "att-running",
        at: "2026-11-29T10:00:05.000Z",
        fact: { kind: "identified", turnId: "turn-1", startedAt: "2026-11-29T10:00:05.000Z" },
      });

      // Record timeline items in order and update one item's finishedAt idempotently.
      execution.recordTimelineItem!(t1.receipt.runId, {
        kind: "reasoning", refId: "r-1", seq: 1, startedAt: "2026-11-29T10:00:06.000Z",
      });
      execution.recordTimelineItem!(t1.receipt.runId, {
        kind: "tool_call", refId: "tc-1", seq: 2, startedAt: "2026-11-29T10:00:07.000Z",
      });
      execution.recordTimelineItem!(t1.receipt.runId, {
        kind: "reasoning", refId: "r-1", seq: 99, startedAt: "2026-11-29T10:00:99.000Z", finishedAt: "2026-11-29T10:00:08.000Z",
      });
      execution.recordTimelineItem!(t1.receipt.runId, {
        kind: "request", refId: "req-1", seq: 3, startedAt: "2026-11-29T10:00:09.000Z", finishedAt: "2026-11-29T10:00:10.000Z",
      });
      execution.recordTimelineItem!(t1.receipt.runId, {
        kind: "assistant_message", refId: "msg-1", seq: 4, startedAt: "2026-11-29T10:00:11.000Z",
      });

      // Claim t2 (leave it claimed without recordIntent) and t3 (advance all the way to succeeded).
      expect(execution.claimNext("2026-11-29T10:00:12.000Z")?.runId).toBe(t2.receipt.runId);
      expect(execution.claimNext("2026-11-29T10:00:13.000Z")?.runId).toBe(t3.receipt.runId);
      expect(execution.recordIntent({
        threadId: "t-done",
        providerSessionId: "ps-3",
        attempt: {
          id: "att-done",
          runId: t3.receipt.runId,
          instanceId: "codex-default",
          providerThreadId: "pt-done",
          dispatchedAt: "2026-11-29T10:00:14.000Z",
          dispatch: { kind: "possiblyDelivered", loss: null },
          native: { kind: "unobserved" },
          release: null,
        },
      })).toBe(true);
      execution.recordFact({
        runId: t3.receipt.runId,
        attemptId: "att-done",
        at: "2026-11-29T10:00:15.000Z",
        fact: { kind: "identified", turnId: "turn-3", startedAt: "2026-11-29T10:00:15.000Z" },
      });
      execution.recordFact({
        runId: t3.receipt.runId,
        attemptId: "att-done",
        at: "2026-11-29T10:00:16.000Z",
        fact: {
          kind: "terminal",
          turnId: "turn-3",
          startedAt: "2026-11-29T10:00:15.000Z",
          observedAt: "2026-11-29T10:00:16.000Z",
          endedAt: "2026-11-29T10:00:16.000Z",
          outcome: "completed",
        },
      });
      // Post-terminal facts are ignored.
      execution.recordFact({
        runId: t3.receipt.runId,
        attemptId: "att-done",
        at: "2026-11-29T10:00:17.000Z",
        fact: { kind: "possiblyDelivered", loss: { reason: "streamLost", at: "2026-11-29T10:00:17.000Z" } },
      });

      return { run1: t1.receipt.runId, run2: t2.receipt.runId, run3: t3.receipt.runId };
    });

    // Simulate process restart by opening a fresh connection to the same SQLite file.
    await withDb(dbPath, migrationsFolder, db => {
      const execution = createRuntimeExecutionStore(db);
      const readStore = createThreadReadStore(db);
      const restartAt = "2026-11-29T10:05:00.000Z";

      execution.recoverPreviousProcess(restartAt);

      const snap1 = readStore.snapshot("t-running");
      expect(snap1).not.toBeNull();
      expect(snap1?.runs).toEqual([
        expect.objectContaining({
          id: ids.run1,
          status: "failed",
          startedAt: "2026-11-29T10:00:05.000Z",
          finishedAt: restartAt,
          error: { code: "hostRestart", message: "Provider 回合结果待核对" },
        }),
      ]);
      expect(snap1?.attempts[0]?.dispatch).toEqual({
        kind: "possiblyDelivered",
        loss: { reason: "hostRestart", at: restartAt },
      });
      expect(snap1?.thread.block).toEqual(expect.objectContaining({ kind: "needsReconciliation", attemptId: "att-running" }));
      // Timeline items survive restart in their exact original sequence with preserved startedAt/finishedAt.
      expect(snap1?.timelineByRun?.[ids.run1]).toEqual([
        { kind: "reasoning", refId: "r-1", seq: 1, startedAt: "2026-11-29T10:00:06.000Z", finishedAt: "2026-11-29T10:00:08.000Z" },
        { kind: "tool_call", refId: "tc-1", seq: 2, startedAt: "2026-11-29T10:00:07.000Z" },
        { kind: "request", refId: "req-1", seq: 3, startedAt: "2026-11-29T10:00:09.000Z", finishedAt: "2026-11-29T10:00:10.000Z" },
        { kind: "assistant_message", refId: "msg-1", seq: 4, startedAt: "2026-11-29T10:00:11.000Z" },
      ]);

      const snap2 = readStore.snapshot("t-queued");
      expect(snap2?.runs).toEqual([
        expect.objectContaining({
          id: ids.run2,
          status: "failed",
          finishedAt: restartAt,
          error: { code: "Runtime:HostRestarted", message: "Host 重启前未派发，已终止本次运行" },
        }),
      ]);
      expect(db.select().from(outboxDispatches).where(eq(outboxDispatches.runId, ids.run2)).get()?.status).toBe("cancelled");

      const snap3 = readStore.snapshot("t-done");
      expect(snap3?.runs).toEqual([
        expect.objectContaining({
          id: ids.run3,
          status: "succeeded",
          startedAt: "2026-11-29T10:00:15.000Z",
          finishedAt: "2026-11-29T10:00:16.000Z",
          result: null,
        }),
      ]);
    });
  });

  it("upgrades a legacy SQLite DB with all valid run statuses and enforces runs CHECK constraints", async () => {
    const dir = createTempDir("workloom-upgrade-");
    const legacyMigrations = join(dir, "legacy-drizzle");
    const dbPath = join(dir, "legacy.sqlite");

    // Copy all migrations prior to runs_status_invariants to simulate an existing user database.
    for (const entry of readdirSync(migrationsFolder).sort()) {
      if (entry.includes("runs_status_invariants")) continue;
      cpSync(join(migrationsFolder, entry), join(legacyMigrations, entry), { recursive: true });
    }

    const legacyRunIds = await withDb(dbPath, legacyMigrations, db => {
      const commands = createSendCommandStore(db);
      const execution = createRuntimeExecutionStore(db);

      const launch = (id: string, cmd: string) => {
        const res = commands.acceptLaunch({
          command: { scope: "local", commandId: cmd, threadId: id, binding: generalBinding, prompt: id },
          payloadFingerprint: `fp-${cmd}`,
          firstContext,
          checkedBinding: checkedGeneral,
          at: "2026-11-29T09:00:00.000Z",
        });
        if (res.kind !== "accepted") throw new Error("Expected accepted");
        return res.receipt.runId;
      };

      const queuedId = launch("t-q", "c-q");
      const runningId = launch("t-r", "c-r");
      const succeededId = launch("t-s", "c-s");
      const failedPrepId = launch("t-fp", "c-fp");
      const cancelledId = launch("t-c", "c-c");

      // Advance running, succeeded, failed(prep), cancelled with child rows referencing runs(id).
      const advanceToRunning = (threadId: string, runId: string, suffix: string) => {
        db.update(outboxDispatches).set({ status: "claimed" }).where(eq(outboxDispatches.runId, runId)).run();
        execution.recordIntent({
          threadId,
          providerSessionId: `ps-${suffix}`,
          attempt: {
            id: `att-${suffix}`,
            runId,
            instanceId: "codex-default",
            providerThreadId: `pt-${suffix}`,
            dispatchedAt: "2026-11-29T09:00:01.000Z",
            dispatch: { kind: "possiblyDelivered", loss: null },
            native: { kind: "unobserved" },
            release: null,
          },
        });
        execution.recordFact({
          runId,
          attemptId: `att-${suffix}`,
          at: "2026-11-29T09:00:02.000Z",
          fact: { kind: "identified", turnId: `turn-${suffix}`, startedAt: "2026-11-29T09:00:02.000Z" },
        });
      };

      advanceToRunning("t-r", runningId, "r");
      execution.recordTimelineItem!(runningId, {
        kind: "assistant_message", refId: "m-1", seq: 1, startedAt: "2026-11-29T09:00:03.000Z",
      });

      advanceToRunning("t-s", succeededId, "s");
      execution.recordFact({
        runId: succeededId,
        attemptId: "att-s",
        at: "2026-11-29T09:00:04.000Z",
        fact: {
          kind: "terminal",
          turnId: "turn-s",
          startedAt: "2026-11-29T09:00:02.000Z",
          observedAt: "2026-11-29T09:00:04.000Z",
          endedAt: "2026-11-29T09:00:04.000Z",
          outcome: "completed",
        },
      });

      execution.failPreparation({
        runId: failedPrepId,
        at: "2026-11-29T09:00:05.000Z",
        error: { message: "prep failed without code" },
      });

      advanceToRunning("t-c", cancelledId, "c");
      execution.recordFact({
        runId: cancelledId,
        attemptId: "att-c",
        at: "2026-11-29T09:00:06.000Z",
        fact: {
          kind: "terminal",
          turnId: "turn-c",
          startedAt: "2026-11-29T09:00:02.000Z",
          observedAt: "2026-11-29T09:00:06.000Z",
          endedAt: "2026-11-29T09:00:06.000Z",
          outcome: "cancelled",
        },
      });

      return { queuedId, runningId, succeededId, failedPrepId, cancelledId };
    });

    // Upgrade legacy DB with the full migrations folder including runs_status_invariants.
    await withDb(dbPath, migrationsFolder, db => {
      expect(db.$client.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

      const readStore = createThreadReadStore(db);
      expect(readStore.snapshot("t-q")?.runs[0]?.status).toBe("queued");
      expect(readStore.snapshot("t-r")?.runs[0]?.status).toBe("running");
      expect(readStore.snapshot("t-r")?.timelineByRun?.[legacyRunIds.runningId]).toHaveLength(1);
      expect(readStore.snapshot("t-s")?.runs[0]?.status).toBe("succeeded");
      expect(readStore.snapshot("t-fp")?.runs[0]?.status).toBe("failed");
      expect(readStore.snapshot("t-c")?.runs[0]?.status).toBe("cancelled");

      // Invalid status-field combinations are rejected by SQLite CHECK constraints.
      const expectCheckFailure = (fn: () => void, constraintName: string) => {
        let caught: unknown;
        try {
          fn();
        } catch (error) {
          caught = error;
        }
        const cause = caught instanceof Error ? caught.cause : undefined;
        const detail = cause instanceof Error ? cause.message : String(caught);
        expect(detail).toMatch(new RegExp(`CHECK constraint failed: ${constraintName}`));
      };

      const base = { threadId: "t-s", firstContextJson: firstContext, createdAt: "2026-11-29T10:00:00.000Z" };
      expectCheckFailure(() => db.insert(runs).values({
        ...base, id: "bad-queued-started", status: "queued", startedAt: "2026-11-29T10:00:01.000Z",
      }).run(), "run_started");
      expectCheckFailure(() => db.insert(runs).values({
        ...base, id: "bad-running-nostart", status: "running", startedAt: null,
      }).run(), "run_started");
      expectCheckFailure(() => db.insert(runs).values({
        ...base, id: "bad-succeeded-nofinish", status: "succeeded", startedAt: "2026-11-29T10:00:01.000Z", finishedAt: null,
      }).run(), "run_finished");
      expectCheckFailure(() => db.insert(runs).values({
        ...base, id: "bad-failed-nomsg", status: "failed", finishedAt: "2026-11-29T10:00:02.000Z", errorMessage: null,
      }).run(), "run_error");
      expectCheckFailure(() => db.insert(runs).values({
        ...base, id: "bad-cancelled-err", status: "cancelled", finishedAt: "2026-11-29T10:00:02.000Z", errorCode: "E",
      }).run(), "run_error");
      expectCheckFailure(() => db.insert(runs).values({
        ...base, id: "bad-cancelled-result", status: "cancelled", finishedAt: "2026-11-29T10:00:02.000Z", resultJson: "null",
      }).run(), "run_result");
    });
  });

  it("throws a clear error instead of leaking null when reading a corrupt run row", async () => {
    const dir = createTempDir("workloom-corrupt-");
    const legacyMigrations = join(dir, "legacy-drizzle");
    const dbPath = join(dir, "corrupt.sqlite");

    for (const entry of readdirSync(migrationsFolder).sort()) {
      if (entry.includes("runs_status_invariants")) continue;
      cpSync(join(migrationsFolder, entry), join(legacyMigrations, entry), { recursive: true });
    }

    await withDb(dbPath, legacyMigrations, db => {
      const commands = createSendCommandStore(db);
      const readStore = createThreadReadStore(db);
      const res = commands.acceptLaunch({
        command: { scope: "local", commandId: "c-bad", threadId: "t-bad", binding: generalBinding, prompt: "bad" },
        payloadFingerprint: "fp-bad",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T09:00:00.000Z",
      });
      if (res.kind !== "accepted") throw new Error("Expected accepted");

      // Corrupt row: running with null started_at on an unconstrained legacy schema.
      db.update(runs).set({ status: "running", startedAt: null }).where(eq(runs.id, res.receipt.runId)).run();
      expect(() => readStore.snapshot("t-bad")).toThrow(/Corrupt run row .* missing started_at/);
    });
  });
});
