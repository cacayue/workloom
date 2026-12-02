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
import { createWorkspaceStore } from "../workspace-store.ts";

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

function withTempDb<T>(dbPath: string, fn: (db: SqliteDb) => T): Promise<T> {
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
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
      expect(db.select().from(threadEvents).all()).toHaveLength(2);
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

      // While first run is still queued, a new commandId is blocked as threadBusy.
      const busy = commands.accept({
        command: { scope: "local", commandId: "cmd-2", threadId: "thread-blank", prompt: "follow up" },
        payloadFingerprint: "fp-2",
        firstContext,
        checkedBinding: checkedGeneral,
        at: "2026-11-29T10:00:01.000Z",
      });
      expect(busy).toEqual({ kind: "threadBusy", runId: launched.receipt.runId, status: "queued" });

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
