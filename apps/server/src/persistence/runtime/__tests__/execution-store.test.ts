import { mkdtempSync, rmSync } from "node:fs";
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
import { attempts, threads, threadInputs, runs } from "../schema.ts";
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
  it("allows only one competitor to claim a queued input across separate SQLite connections", async () => {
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
          if (launch1.kind !== "accepted" || !launch1.receipt.runId || launch2.kind !== "accepted") throw new Error("Expected accepted");

          // Competing claims on two connections never claim the same runId.
          const claimA = execA.claimNext("2026-11-29T10:00:02.000Z");
          const claimB = execB.claimNext("2026-11-29T10:00:02.000Z");
          const claimNone = execA.claimNext("2026-11-29T10:00:02.000Z");

          expect(claimA?.runId).toBe(launch1.receipt.runId);
          expect(claimB?.runId).toBe(launch2.receipt.runId);
          expect(claimNone).toBeNull();

          // Only one attempt may take the dispatch intent.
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

  it("advances run state machine and recovers crashed runs while preserving causal timeline order", async () => {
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
      if (t1.kind !== "accepted" || !t1.receipt.runId || t2.kind !== "accepted" || !t2.receipt.runId || t3.kind !== "accepted" || !t3.receipt.runId) throw new Error("Expected accepted");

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
          status: "cancelled",
          startedAt: "2026-11-29T10:00:05.000Z",
          finishedAt: restartAt,
        }),
      ]);
      expect(snap1?.attempts[0]?.dispatch).toEqual({
        kind: "possiblyDelivered",
        loss: { reason: "hostRestart", at: restartAt },
      });
      expect(snap1?.thread.activeRun).toBeNull();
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
          status: "cancelled",
          finishedAt: restartAt,
        }),
      ]);
      expect(db.select().from(threadInputs).where(eq(threadInputs.id, snap2!.runs[0]!.inputId)).get()?.status).toBe("dispatched");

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

  it("throws a clear error instead of leaking null when reading a corrupt run row", async () => {
    const dir = createTempDir("workloom-corrupt-");
    const dbPath = join(dir, "corrupt.sqlite");

    await withDb(dbPath, migrationsFolder, db => {
      const commands = createSendCommandStore(db);
      const readStore = createThreadReadStore(db);
      const res = commands.acceptLaunch({
        command: { scope: "local", commandId: "c-bad", threadId: "t-bad", binding: generalBinding, prompt: "bad" },
        payloadFingerprint: "fp-bad",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T09:00:00.000Z",
      });
      if (res.kind !== "accepted" || !res.receipt.runId) throw new Error("Expected accepted");

      db.$client.exec("PRAGMA ignore_check_constraints = ON");
      db.update(runs).set({ status: "running", startedAt: null }).where(eq(runs.id, res.receipt.runId)).run();
      expect(() => readStore.snapshot("t-bad")).toThrow(/Corrupt run row .* missing started_at/);
    });
  });
});

it("releases paused input once and limits only consecutive automatic continuations", async () => {
  await withDb(join(createTempDir("workloom-resume-"), "host.sqlite"), migrationsFolder, db => {
    const exec = createRuntimeExecutionStore(db);
    const at = "2026-11-29T10:05:00.000Z";
    const cutoff = "2026-11-29T10:00:00.000Z";
    const threadId = "resume";
    createSendCommandStore(db).acceptLaunch({ command: { scope: "local", commandId: "launch", threadId, binding: generalBinding, prompt: "/clear" },
      firstContext, checkedBinding: checkedGeneral, payloadFingerprint: "launch", at });
    let claim = exec.claimNext(at)!;
    const resume = (commandId: string, pending = false) => exec.resumeThread(threadId, commandId, "continue", at, pending);
    expect(resume("m")).toEqual({ kind: "blocked", reason: "busy" });
    for (let i = 0; i < 8; i++) {
      const id = "attempt-" + i;
      exec.recordIntent({ threadId, providerSessionId: "session", attempt: { id, runId: claim.runId, instanceId: firstContext.selection.instanceId,
        providerThreadId: "provider", dispatchedAt: at, dispatch: { kind: "possiblyDelivered", loss: null }, native: { kind: "unobserved" } } });
      exec.recordFact({ runId: claim.runId, attemptId: id, fact: { kind: "identified", turnId: id, startedAt: at }, at });
      const [candidate] = exec.recoverPreviousProcess(at);
      const restart = (window = cutoff, enabled = true) => exec.enqueueRestart(candidate!, "continue", window, 3, enabled);
      if (i === 0) {
        expect(restart()).toBe("skipped"); // /clear
        db.update(threadInputs).set({ prompt: "/compact now" }).run();
        expect(restart()).toBe("skipped");
        db.update(threadInputs).set({ prompt: "work" }).run();
        expect(restart(cutoff, false)).toBe("skipped");
        db.update(attempts).set({ cancelRequestedAt: at, cancelDelivery: "acknowledged" }).run();
        expect(restart()).toBe("skipped");
        db.update(attempts).set({ cancelRequestedAt: null, cancelDelivery: null }).run();
        db.update(threads).set({ settledAt: at }).run();
        expect(restart()).toBe("skipped");
        expect(resume("m").kind).toBe("blocked");
        db.update(threads).set({ settledAt: null }).run();
        expect(resume("m", true)).toEqual({ kind: "blocked", reason: "pending_request" });
      }
      if (i === 3) {
        expect(restart()).toBe("limited");
        // Unclosed request items in thread_events must not block manual resumeThread or preflight.
        exec.recordTimelineItem!(claim.runId, { kind: "request", refId: "approval", startedAt: at, seq: 1 });
        const manual = resume("m");
        expect(manual.kind).toBe("manual_resume");
        expect(resume("m")).toEqual(manual);
        expect(exec.resumeThread("other-thread", "m", "continue", at, false)).toEqual({ kind: "commandConflict" });
        exec.recordTimelineItem!(claim.runId, { kind: "request", refId: "approval", startedAt: at, finishedAt: at, seq: 1 });
      } else if (i === 7) {
        expect(restart()).toBe("limited");
        expect(restart("2026-11-29T10:05:00.001Z")).toBe("queued");
      } else expect(restart()).toBe("queued");
      const head = exec.nextInput()!;
      expect(head.continuation).toEqual({ sourceRunId: claim.runId, kind: i === 3 ? "manual_resume" : "restart_auto" });
      if (i === 1) {
        expect(resume("release")).toEqual({ kind: "blocked", reason: "queue_active" });
        exec.finishPreflight(head, { error: { message: "unavailable" } }, at);
        expect(exec.nextInput()).toBeNull();
        expect(resume("release")).toEqual({ kind: "resumed_queue", inputId: head.id });
        expect(resume("release")).toEqual({ kind: "resumed_queue", inputId: head.id });
        expect(exec.nextInput()?.lastPreflightError).toBeNull();
      }
      claim = exec.finishPreflight(exec.nextInput()!, { firstContext, binding: checkedGeneral }, at)!;
    }
    const store = createThreadReadStore(db);
    const { throughSeq } = store.snapshot(threadId)!;
    const events = [];
    let cursor = 0;
    while (cursor < throughSeq) {
      const page = store.changes({ threadId, afterSeq: cursor, limit: 3 });
      if (page.resyncRequired || page.nextAfterSeq <= cursor) throw new Error("cursor did not advance");
      events.push(...page.events);
      cursor = page.nextAfterSeq;
    }
    expect(events.map(event => event.seq)).toEqual(Array.from({ length: throughSeq }, (_, i) => i + 1));
    expect(new Set(events.map(event => event.change.kind))).toEqual(new Set(["threadUpdated", "inputUpdated", "runUpdated",
      "bindingUpdated", "attemptUpdated", "timelineItemRecorded", "systemMarkerRecorded"]));
    expect(JSON.stringify(events)).not.toContain("/compact now");
    expect(store.changes({ threadId, afterSeq: throughSeq, limit: 1 })).toEqual({ resyncRequired: false, events: [], nextAfterSeq: throughSeq });
  });
});

it("does not claim queued runs while thread queue_state is paused", async () => {
  await withDb(join(createTempDir("workloom-claim-paused-"), "host.sqlite"), migrationsFolder, db => {
    const commands = createSendCommandStore(db);
    const exec = createRuntimeExecutionStore(db);
    const at = "2026-12-02T00:00:00.000Z";
    commands.acceptLaunch({
      command: { scope: "local", commandId: "c1", threadId: "t-paused", binding: generalBinding, prompt: "first" },
      payloadFingerprint: "fp1", firstContext, checkedBinding: checkedGeneral, at,
    });
    db.update(threads).set({ queueState: "paused", queuePauseReason: "user_stop" }).where(eq(threads.id, "t-paused")).run();
    expect(exec.claimNext(at)).toBeNull();
    db.update(threads).set({ queueState: "active", queuePauseReason: null }).where(eq(threads.id, "t-paused")).run();
    expect(exec.claimNext(at)?.threadId).toBe("t-paused");
  });
});

it("skips restart_auto when awaitingRequest was set before crash without blocking manual resumeThread", async () => {
  await withDb(join(createTempDir("workloom-awaiting-"), "host.sqlite"), migrationsFolder, db => {
    const commands = createSendCommandStore(db);
    const exec = createRuntimeExecutionStore(db);
    const at = "2026-12-02T00:00:00.000Z";
    const cutoff = "2026-12-01T23:55:00.000Z";
    const launched = commands.acceptLaunch({
      command: { scope: "local", commandId: "c1", threadId: "t-await", binding: generalBinding, prompt: "work" },
      payloadFingerprint: "fp1", firstContext, checkedBinding: checkedGeneral, at,
    });
    if (launched.kind !== "accepted" || !launched.receipt.runId) throw Error("Expected accepted");
    const runId = launched.receipt.runId;
    exec.claimNext(at);
    exec.recordIntent({
      threadId: "t-await",
      providerSessionId: "ps-1",
      attempt: {
        id: "att-1", runId, instanceId: firstContext.selection.instanceId, providerThreadId: "pt-1",
        dispatchedAt: at, dispatch: { kind: "possiblyDelivered", loss: null }, native: { kind: "unobserved" },
      },
    });
    exec.recordFact({ runId, attemptId: "att-1", fact: { kind: "identified", turnId: "turn-1", startedAt: at }, at });
    exec.setAwaitingRequest?.({ runId, awaiting: true });
    expect(db.select().from(runs).where(eq(runs.id, runId)).get()?.awaitingRequest).toBe(true);

    const [candidate] = exec.recoverPreviousProcess(at);
    expect(candidate?.awaitingRequest).toBe(true);
    expect(db.select().from(runs).where(eq(runs.id, runId)).get()?.awaitingRequest).toBe(false);
    expect(exec.enqueueRestart(candidate!, "continue", cutoff, 3, true)).toBe("skipped");
    expect(exec.resumeThread("t-await", "manual-1", "continue", at, false)).toMatchObject({ kind: "manual_resume" });
  });
});
