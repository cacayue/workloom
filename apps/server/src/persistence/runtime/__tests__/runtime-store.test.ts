import { createCancellationStore } from "../cancellation-store.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_THREAD_TITLE, type FirstExecutionContext } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it } from "vitest";
import { openSqliteDatabaseScoped, type SqliteDb } from "../../sqlite.ts";
import { createRuntimeExecutionStore } from "../execution-store.ts";
import { createSendCommandStore } from "../runtime-store.ts";
import { commandReceipts, threadInputs, runs, threadEvents, threads } from "../schema.ts";
import { createThreadReadStore } from "../thread-read-store.ts";
import { createWorkspaceStore, normalizeThreadBinding } from "../workspace-store.ts";
import { createSendMessageUseCase } from "../../../runtime/send-message.ts";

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

function createTempDbPath() {
  const dir = mkdtempSync(join(tmpdir(), "workloom-runtime-store-"));
  tempDirs.push(dir);
  return join(dir, "host-state.sqlite");
}

function withTempDb<T>(dbPath: string, fn: (db: SqliteDb) => T | Promise<T>): Promise<T> {
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
        return yield* Effect.promise(() => Promise.resolve(fn(db)));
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

describe("SQLite runtime-store transactional receipt replay", () => {
  it("replays identical acceptLaunch without duplicating rows and rejects conflicting payloads", async () => {
    const dbPath = createTempDbPath();
    const longFirstLine = `  ${"你".repeat(45)}   ${"好".repeat(45)}\nsecond line ignored`;

    const firstResult = await withTempDb(dbPath, db => {
      const commands = createSendCommandStore(db);
      const command = {
        scope: "local",
        commandId: "cmd-launch-1",
        threadId: "thread-1",
        binding: generalBinding,
        prompt: longFirstLine,
        selection: firstContext.selection,
        policy: firstContext.policy,
      };

      const accepted = commands.acceptLaunch({
        command,
        payloadFingerprint: "fp-launch-1",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:00.000Z",
      });
      expect(accepted.kind).toBe("accepted");
      if (accepted.kind !== "accepted") throw new Error("Expected accepted");

      // Expected title matches deriveThreadTitle: whitespace collapsed + 80 code points.
      expect(accepted.thread.title).toBe(`${"你".repeat(45)} ${"好".repeat(34)}`);

      // Replaying the exact same command returns the original receipt without duplicating DB rows.
      const replayed = commands.acceptLaunch({
        command,
        payloadFingerprint: "fp-launch-1",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:05.000Z",
      });
      expect(replayed).toEqual(accepted);

      // Reusing commandId with a different payload fingerprint reports commandConflict.
      const conflict = commands.acceptLaunch({
        command: { ...command, prompt: "different prompt" },
        payloadFingerprint: "fp-launch-different",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:06.000Z",
      });
      expect(conflict).toEqual({ kind: "commandConflict" });

      // Reusing commandId with a different threadId also reports commandConflict.
      const threadMismatch = commands.acceptLaunch({
        command: { ...command, threadId: "thread-other" },
        payloadFingerprint: "fp-launch-1",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:07.000Z",
      });
      expect(threadMismatch).toEqual({ kind: "commandConflict" });

      expect(db.select().from(threads).all()).toHaveLength(1);
      expect(db.select().from(runs).all()).toHaveLength(1);
      expect(db.select().from(commandReceipts).all()).toHaveLength(1);
      expect(db.select().from(threadInputs).all()).toHaveLength(1);
      expect(db.select().from(threadEvents).orderBy(threadEvents.seq).all().map(row => row.eventType))
        .toEqual(["inputUpdated", "threadUpdated", "runUpdated"]);
      return accepted;
    });

    // Reopening the SQLite file on disk preserves the receipt and replay behavior.
    await withTempDb(dbPath, db => {
      const commands = createSendCommandStore(db);
      const replayed = commands.replayLaunch(
        { scope: "local", commandId: "cmd-launch-1", threadId: "thread-1" },
        "fp-launch-1",
      );
      expect(replayed).toEqual(firstResult);
    });
  });

  it("falls back to DEFAULT_THREAD_TITLE for blank prompts and replays subsequent accept idempotently", async () => {
    const dbPath = createTempDbPath();

    await withTempDb(dbPath, db => {
      const commands = createSendCommandStore(db);
      const execution = createRuntimeExecutionStore(db);
      const workspace = createWorkspaceStore(db);
      const readStore = createThreadReadStore(db);

      const launched = commands.acceptLaunch({
        command: {
          scope: "local",
          commandId: "cmd-blank",
          threadId: "thread-blank",
          binding: generalBinding,
          prompt: "  \r\n\t\u2028  ",
        },
        payloadFingerprint: "fp-blank",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:00.000Z",
      });
      expect(launched.kind).toBe("accepted");
      if (launched.kind !== "accepted" || !launched.receipt.runId) throw new Error("Expected accepted");
      expect(launched.thread.title).toBe(DEFAULT_THREAD_TITLE);

      // Finish run 1 and settle the thread so follow-up send can proceed and unsettle it.
      execution.failPreparation({
        runId: launched.receipt.runId,
        at: "2026-11-29T10:00:02.000Z",
        error: { code: "Test:Done", message: "prep failed" },
      });
      workspace.settle("thread-blank", "2026-11-29T10:00:03.000Z");

      const second = commands.accept({
        command: { scope: "local", commandId: "cmd-2", threadId: "thread-blank", prompt: "follow up" },
        payloadFingerprint: "fp-2",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:04.000Z",
      });
      expect(second.kind).toBe("accepted");
      if (second.kind !== "accepted") throw new Error("Expected accepted");

      // Replaying cmd-2 does not insert a third run or input.
      const replaySecond = commands.accept({
        command: { scope: "local", commandId: "cmd-2", threadId: "thread-blank", prompt: "follow up" },
        payloadFingerprint: "fp-2",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:05.000Z",
      });
      expect(replaySecond).toEqual(second);

      // Conflicting payload for cmd-2 fails with commandConflict even while run 2 is queued.
      const conflictSecond = commands.accept({
        command: { scope: "local", commandId: "cmd-2", threadId: "thread-blank", prompt: "tampered" },
        payloadFingerprint: "fp-2-tampered",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:06.000Z",
      });
      expect(conflictSecond).toEqual({ kind: "commandConflict" });

      const snapshot = readStore.snapshot("thread-blank");
      expect(snapshot?.thread.settledAt).toBeNull();
      expect(snapshot?.runs).toHaveLength(2);
      expect(db.select().from(threadInputs).all()).toHaveLength(2);
    });
  });
});

it("preserves busy input across restart and pauses a rejected head until the last input is removed", async () => {
  await withTempDb(createTempDbPath(), db => {
    const commands = createSendCommandStore(db);
    const store = createRuntimeExecutionStore(db);
    const at = "2026-12-02T00:00:00.000Z";
    const threadId = "queue";
    const base = { checkedBinding: checkedGeneral, firstContext, at };
    commands.acceptLaunch({ ...base, payloadFingerprint: "launch", command: { threadId, commandId: "start",
      scope: "local", prompt: "start", binding: generalBinding } });
    const send = (id: string) => {
      const result = commands.accept({ ...base, payloadFingerprint: id, command: { threadId, commandId: id, scope: "local", prompt: id } });
      if (result.kind !== "accepted") throw Error(result.kind);
      expect(result.receipt.runId).toBeNull();
      return result.receipt.inputId;
    };
    const first = send("first");
    expect(send("first")).toBe(first);
    store.recoverPreviousProcess(at);
    const head = store.nextInput()!;
    expect(head.id).toBe(first);
    store.mutateInput(threadId, first, { kind: "edit", prompt: "updated" }, undefined, at);
    expect(store.finishPreflight(head, { firstContext, binding: checkedGeneral }, at)).toBeNull();
    store.finishPreflight(store.nextInput()!, { error: { message: "unavailable" } }, at);
    const second = send("second");
    expect(store.nextInput()).toBeNull();
    expect(db.select().from(runs).all()).toHaveLength(1);
    store.mutateInput(threadId, second, { kind: "edit", prompt: "changed" }, undefined, at);
    store.mutateInput(threadId, second, { kind: "reorder", position: 0 }, undefined, at);
    expect(db.select().from(threadInputs).all().find(row => row.id === second)).toMatchObject({ prompt: "changed", position: 0 });
    for (const id of [first, second]) store.mutateInput(threadId, id, { kind: "cancel" }, undefined, at);
    expect(db.select().from(threads).get()).toMatchObject({ queueState: "active", queuePauseReason: null });
    expect(() => store.mutateInput(threadId, second, { kind: "cancel" }, undefined, at)).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));
  });
});

it("claims a validated head once and records Stop and promotion atomically", async () => {
  await withTempDb(createTempDbPath(), db => {
    const commands = createSendCommandStore(db);
    const store = createRuntimeExecutionStore(db);
    const at = "2026-12-02T00:00:00.000Z";
    const base = { at, firstContext, checkedBinding: checkedGeneral };
    const command = { threadId: "t", scope: "local", prompt: "start", commandId: "launch" };
    commands.acceptLaunch({ ...base, command: { ...command, binding: generalBinding }, payloadFingerprint: "launch" });
    commands.accept({ ...base, command: { ...command, prompt: "drain", commandId: "queue" }, payloadFingerprint: "queue" });
    store.recoverPreviousProcess(at);
    const head = store.nextInput()!;
    const checked = { firstContext, binding: checkedGeneral };
    const claimed = store.finishPreflight(head, checked, at)!;
    expect(claimed.prompt).toBe("drain");
    expect(store.finishPreflight(head, checked, at)).toBeNull();
    expect(db.select().from(runs).all()).toHaveLength(2);
    const target = { runId: claimed.runId, threadId: "t", attemptId: "a", providerThreadId: "pt", providerTurnId: "turn", providerSessionId: "ps" };
    store.recordIntent({ threadId: "t", providerSessionId: "ps", attempt: { id: "a", runId: claimed.runId,
      instanceId: firstContext.selection.instanceId, providerThreadId: "pt", dispatchedAt: at,
      dispatch: { kind: "possiblyDelivered", loss: null }, native: { kind: "unobserved" } } });
    store.recordFact({ runId: claimed.runId, attemptId: "a", at, fact: { kind: "identified", turnId: "turn", startedAt: at } });
    const promoted = commands.accept({ ...base, command: { ...command, commandId: "promote" }, payloadFingerprint: "promote" });
    const accepted = commands.accept({ ...base, command: { ...command, commandId: "next" }, payloadFingerprint: "next" });
    if (promoted.kind !== "accepted" || accepted.kind !== "accepted") throw Error("Expected accepted");
    store.mutateInput("t", promoted.receipt.inputId, { kind: "promote_to_steer" }, claimed.runId, at);
    store.finishSteer(promoted.receipt.inputId, true, at);
    for (const action of [{ kind: "edit" }, { kind: "cancel" }, { kind: "reorder", position: 0 }, { kind: "promote_to_steer" }] as const)
      expect(() => store.mutateInput("t", promoted.receipt.inputId, action, claimed.runId, at)).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));
    expect(createCancellationStore(db).request(target, at)).toBe(true);
    expect(db.select().from(threads).get()).toMatchObject({ queueState: "paused", queuePauseReason: "user_stop" });
    expect(() => store.mutateInput("t", accepted.receipt.inputId, { kind: "promote_to_steer" }, claimed.runId, at)).toThrow(expect.objectContaining({ code: "Runtime:SteerUnavailable" }));
    expect(db.select().from(threadInputs).all().find(row => row.id === accepted.receipt.inputId)).toMatchObject({
      status: "queued",
      targetRunId: null,
    });
    expect(db.select().from(threads).get()).toMatchObject({ queueState: "paused", queuePauseReason: "user_stop" });
  });
});

it("keeps steer position separate from queued inputs and pauses when thread binding changes while queued", async () => {
  await withTempDb(createTempDbPath(), db => {
    const commands = createSendCommandStore(db);
    const store = createRuntimeExecutionStore(db);
    const workspace = createWorkspaceStore(db);
    const at = "2026-12-02T00:00:00.000Z";
    const project = workspace.registerProject({ name: "P1", workspaceRoot: "/tmp/p1", repositoryIdentity: null });
    const base = { at, firstContext, checkedBinding: checkedGeneral };
    const launched = commands.acceptLaunch({
      ...base,
      command: { threadId: "t", scope: "local", prompt: "start", commandId: "launch", binding: generalBinding },
      payloadFingerprint: "launch",
    });
    if (launched.kind !== "accepted" || !launched.receipt.runId) throw Error("Expected accepted");
    const activeRunId = launched.receipt.runId;
    store.claimNext(at);
    store.recordIntent({
      threadId: "t",
      providerSessionId: "ps",
      attempt: {
        id: "a",
        runId: activeRunId,
        instanceId: firstContext.selection.instanceId,
        providerThreadId: "pt",
        dispatchedAt: at,
        dispatch: { kind: "possiblyDelivered", loss: null },
        native: { kind: "unobserved" },
      },
    });
    store.recordFact({ runId: activeRunId, attemptId: "a", at, fact: { kind: "identified", turnId: "turn", startedAt: at } });

    const queued1 = commands.accept({ ...base, command: { threadId: "t", scope: "local", prompt: "q1", commandId: "q1", deliveryMode: "queue" }, payloadFingerprint: "q1" });
    const steer1 = commands.accept({ ...base, steerRunId: activeRunId, command: { threadId: "t", scope: "local", prompt: "s1", commandId: "s1", deliveryMode: "steer" }, payloadFingerprint: "s1" });
    const steer1Replay = commands.accept({ ...base, steerRunId: activeRunId, command: { threadId: "t", scope: "local", prompt: "s1", commandId: "s1", deliveryMode: "steer" }, payloadFingerprint: "s1" });
    const queued2 = commands.accept({ ...base, command: { threadId: "t", scope: "local", prompt: "q2", commandId: "q2", deliveryMode: "queue" }, payloadFingerprint: "q2" });
    if (queued1.kind !== "accepted" || steer1.kind !== "accepted" || steer1Replay.kind !== "accepted" || queued2.kind !== "accepted") throw Error("Expected accepted");
    expect(queued1.steerRunId).toBeUndefined();
    expect(steer1.steerRunId).toBe(activeRunId);
    expect(steer1Replay.steerRunId).toBeUndefined();
    expect(steer1Replay.receipt).toEqual(steer1.receipt);

    const rows = new Map(db.select().from(threadInputs).all().map(r => [r.id, r]));
    expect(rows.get(queued1.receipt.inputId)?.position).toBe(0);
    expect(rows.get(steer1.receipt.inputId)?.position).toBe(0);
    expect(rows.get(steer1.receipt.inputId)?.targetRunId).toBe(activeRunId);
    expect(rows.get(queued2.receipt.inputId)?.position).toBe(1);

    // Explicit steer without an active steerable run fails loudly instead of silently queueing.
    expect(() => commands.accept({ ...base, command: { threadId: "t", scope: "local", prompt: "s2", commandId: "s2", deliveryMode: "steer" }, payloadFingerprint: "s2" }))
      .toThrow(expect.objectContaining({ code: "Runtime:SteerUnavailable" }));

    // Finish active run, then change thread binding while queued1 is waiting.
    store.finishSteer(steer1.receipt.inputId, true, at);
    store.recordFact({
      runId: activeRunId,
      attemptId: "a",
      at,
      fact: { kind: "terminal", turnId: "turn", startedAt: at, observedAt: at, endedAt: at, outcome: "completed" },
    });
    workspace.setBinding("t", { projectId: project.id, worktreeId: null }, at);

    const head = store.nextInput()!;
    expect(head.id).toBe(queued1.receipt.inputId);
    const updatedBinding = workspace.readBinding("t");
    expect(store.finishPreflight(head, { firstContext: { ...firstContext, projectId: project.id }, binding: updatedBinding }, at)).toBeNull();
    expect(db.select().from(threads).get()).toMatchObject({ queueState: "paused", queuePauseReason: "preflight_failed" });
    expect(db.select().from(threadInputs).all().find(r => r.id === head.id)).toMatchObject({
      status: "queued",
      lastPreflightErrorJson: expect.objectContaining({ code: "Runtime:ThreadBindingChanged" }),
    });

    // Manual resume acknowledges the new binding and unpauses the queue.
    expect(store.resumeThread("t", "resume-1", "continue", at, false)).toEqual({ kind: "resumed_queue", inputId: head.id });
    expect(store.finishPreflight(store.nextInput()!, { firstContext: { ...firstContext, projectId: project.id }, binding: updatedBinding }, at)).not.toBeNull();
  });
});

it("delivers steer only on initial acceptance and normalizes thread bindings", async () => {
  expect(normalizeThreadBinding({ projectId: null, worktreeId: "stale-slot" })).toEqual({ projectId: null, worktreeId: null });
  expect(normalizeThreadBinding({ projectId: "proj-1", worktreeId: null })).toEqual({ projectId: "proj-1", worktreeId: null });
  expect(normalizeThreadBinding({ projectId: "proj-1", worktreeId: "slot-1" })).toEqual({ projectId: "proj-1", worktreeId: "slot-1" });

  await withTempDb(createTempDbPath(), async db => {
    const commands = createSendCommandStore(db);
    const store = createRuntimeExecutionStore(db);
    const at = "2026-12-03T00:00:00.000Z";
    const launched = commands.acceptLaunch({
      checkedBinding: checkedGeneral,
      firstContext,
      at,
      payloadFingerprint: "launch",
      command: { threadId: "t-replay", commandId: "launch", scope: "local", prompt: "start", binding: generalBinding },
    });
    if (launched.kind !== "accepted" || !launched.receipt.runId) throw Error("Expected launch");
    const activeRunId = launched.receipt.runId;
    store.claimNext(at);

    let deliverCount = 0;
    const send = createSendMessageUseCase({
      authorizeThreadAccess: () => undefined,
      prepare: async () => ({ checkedBinding: checkedGeneral, firstContext }),
      now: () => at,
      deliverSteer: async () => { deliverCount += 1; },
      store: {
        // Force outer lookup miss to exercise the in-transaction replay branch.
        lookup: () => null,
        accept: input => commands.accept({ ...input, steerRunId: activeRunId }),
      },
    });

    const command = { scope: "local" as const, commandId: "cmd-steer-once", threadId: "t-replay", prompt: "adjust", deliveryMode: "steer" as const };
    const first = await send(command);
    const replay = await send(command);
    expect(first.kind).toBe("accepted");
    expect(replay).toEqual(first);
    expect("steerRunId" in first).toBe(false);
    expect(deliverCount).toBe(1);
  });
});
