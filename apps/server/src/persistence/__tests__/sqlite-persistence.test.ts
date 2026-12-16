import { createCancellationStore } from "../runtime/cancellation-store.ts";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FirstExecutionContext } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it } from "vitest";
import { openSqliteDatabaseScoped, type SqliteDb } from "../sqlite.ts";
import { createRuntimeExecutionStore } from "../runtime/execution-store.ts";
import { createSendCommandStore } from "../runtime/runtime-store.ts";
import { threadInputs, runs, threads } from "../runtime/schema.ts";
import { createThreadEventSource } from "../runtime/thread-event-source.ts";
import { createThreadReadStore } from "../runtime/thread-read-store.ts";

import { createSendMessageUseCase } from "../../runtime/send-message.ts";

import { DatabaseSync } from "node:sqlite";
import { HOST_STATE_BASELINE_USER_VERSION, HostStateDb, makeHostStateDbLayer } from "../host-state-db.ts";
const migrationsFolder = fileURLToPath(new URL("../../../drizzle/", import.meta.url));
const tempDirs: string[] = [];

function createTempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("HostStateDb legacy archive and baseline schema guard", () => {
  it("archives legacy user_version=0 outbox databases (including WAL data) and rebuilds clean baseline", async () => {
    const dir = createTempDir("workloom-legacy-db-");
    const dbPath = join(dir, "host-state.db");

    const legacy = new DatabaseSync(dbPath);
    legacy.exec("PRAGMA journal_mode = WAL; CREATE TABLE outbox_dispatches (id TEXT PRIMARY KEY); INSERT INTO outbox_dispatches (id) VALUES ('old-row');");
    legacy.close();

    const tables = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* HostStateDb;
        const userVersion = db.$client.prepare("PRAGMA user_version").get()?.user_version;
        const names = db.$client.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(r => String(r.name));
        const runCols = db.$client.prepare("PRAGMA table_info('runs')").all().map(r => String(r.name));
        return { userVersion, names, runCols };
      }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, migrationsFolder))),
    );

    expect(tables.userVersion).toBe(HOST_STATE_BASELINE_USER_VERSION);
    expect(tables.names).toContain("thread_inputs");
    expect(tables.names).not.toContain("outbox_dispatches");
    expect(tables.names).not.toContain("run_timeline_items");
    expect(tables.runCols).toContain("awaiting_request");

    const backups = readdirSync(dir).filter(entry => entry.startsWith("host-state.db.backup-"));
    expect(backups).toHaveLength(1);
    const backupDbPath = join(dir, backups[0]!, "host-state.db");
    expect(existsSync(backupDbPath)).toBe(true);

    const archived = new DatabaseSync(backupDbPath);
    expect(archived.prepare("SELECT id FROM outbox_dispatches").all()).toEqual([{ id: "old-row" }]);
    archived.close();
  });

  it("refuses to delete or replace an unrecognized database", async () => {
    const dir = createTempDir("workloom-unknown-db-");
    const dbPath = join(dir, "host-state.db");

    const unknown = new DatabaseSync(dbPath);
    unknown.exec("CREATE TABLE mystery_table (id TEXT PRIMARY KEY); INSERT INTO mystery_table (id) VALUES ('keep');");
    unknown.close();

    await expect(
      Effect.runPromise(Effect.gen(function* () { yield* HostStateDb; }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, migrationsFolder)))),
    ).rejects.toThrow("Unrecognized host database; refusing to replace it");

    expect(existsSync(dbPath)).toBe(true);
    expect(readdirSync(dir).filter(entry => entry.startsWith("host-state.db.backup-"))).toHaveLength(0);
    const verify = new DatabaseSync(dbPath);
    expect(verify.prepare("SELECT id FROM mystery_table").all()).toEqual([{ id: "keep" }]);
    verify.close();
  });

  it("archives pre-consolidation user_version=1 dev databases and keeps current baseline untouched", async () => {
    const dir = createTempDir("workloom-v1-db-");
    const dbPath = join(dir, "host-state.db");

    const devDb = new DatabaseSync(dbPath);
    devDb.exec("CREATE TABLE thread_inputs (id TEXT PRIMARY KEY); INSERT INTO thread_inputs (id) VALUES ('v1-input'); PRAGMA user_version = 1;");
    devDb.close();

    await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* HostStateDb;
        expect(db.$client.prepare("PRAGMA user_version").get()?.user_version).toBe(HOST_STATE_BASELINE_USER_VERSION);
        db.$client.exec("INSERT INTO threads (id, title, created_at, updated_at) VALUES ('t1', 'Keep', '2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z')");
      }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, migrationsFolder))),
    );

    const backupsAfterFirst = readdirSync(dir).filter(entry => entry.startsWith("host-state.db.backup-"));
    expect(backupsAfterFirst).toHaveLength(1);

    // Reopening at current baseline preserves data and creates no additional backups.
    await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* HostStateDb;
        expect(db.$client.prepare("SELECT id FROM threads").all()).toEqual([{ id: "t1" }]);
      }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, migrationsFolder))),
    );
    expect(readdirSync(dir).filter(entry => entry.startsWith("host-state.db.backup-"))).toHaveLength(1);
  });
});
const generalBinding = { projectId: null, worktreeId: null } as const;
const checkedGeneral = { binding: generalBinding, project: null, slot: null } as const;

const firstContext: FirstExecutionContext = {
  projectId: null,
  worktreeId: null,
  checkout: null,
  selection: { instanceId: "codex-default", model: "gpt-5.4" },
  policy: { cwd: "/tmp/general", runtimeMode: "auto", interactionMode: "default" },
};

function createTempDbPath() { return join(createTempDir("workloom-sqlite-"), "host-state.db"); }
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
    db.$client.exec("CREATE TEMP TRIGGER reject_run BEFORE INSERT ON runs BEGIN SELECT RAISE(ABORT, 'run rejected'); END");
    expect(() => store.finishPreflight(head, checked, at)).toThrow();
    expect(store.nextInput()?.id).toBe(head.id);
    db.$client.exec("DROP TRIGGER reject_run");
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
    db.$client.exec("CREATE TEMP TRIGGER reject_pause BEFORE UPDATE OF queue_state ON threads BEGIN SELECT RAISE(ABORT, 'pause rejected'); END");
    expect(() => createCancellationStore(db).request(target, at)).toThrow();
    expect(createCancellationStore(db).read("t", claimed.runId).delivery).toBeNull();
    db.$client.exec("DROP TRIGGER reject_pause");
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

it("delivers steer only on initial acceptance", async () => {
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
    expect(await send({ ...command, prompt: "different" })).toEqual({ kind: "commandConflict" });
    expect("steerRunId" in first).toBe(false);
    expect(deliverCount).toBe(1);
  });
});

it("rejects invalid writes and awards one active head to only one connection", async () => {
  const dbPath = createTempDbPath();
  await withTempDb(dbPath, a => withTempDb(dbPath, b => {
    const at = new Date().toISOString();
    const command = { scope: "local", commandId: "launch", threadId: "t", binding: generalBinding, prompt: "first" };
    const input = { at, command, firstContext, checkedBinding: checkedGeneral, payloadFingerprint: "first" };
    const store = createSendCommandStore(a);
    const result = store.acceptLaunch(input);
    expect(result.kind).toBe("accepted");
    expect(createSendCommandStore(b).acceptLaunch(input)).toEqual(result);
    expect(store.acceptLaunch({ ...input, command: { ...command, prompt: "changed" }, payloadFingerprint: "changed" })).toEqual({ kind: "commandConflict" });
    const sql = a.$client;
    expect(() => sql.exec("UPDATE runs SET status='running'")).toThrow(/CHECK constraint/);
    expect(() => sql.exec("INSERT INTO runs (id,input_id,thread_id,status,first_context_json,created_at) SELECT 'other',input_id,thread_id,status,first_context_json,created_at FROM runs")).toThrow(/UNIQUE constraint failed: runs.thread_id/);
    expect(() => sql.exec("UPDATE runs SET thread_id='absent'")).toThrow(/FOREIGN KEY constraint/);
    a.update(threads).set({ queueState: "paused", queuePauseReason: "user_stop" }).run();
    const left = createRuntimeExecutionStore(a), right = createRuntimeExecutionStore(b);
    expect(left.claimNext(at)).toBeNull();
    a.update(threads).set({ queueState: "active", queuePauseReason: null }).run();
    // A competing writer owns admission, even when no eligible head remains.
    b.$client.exec("BEGIN IMMEDIATE");
    a.$client.exec("PRAGMA busy_timeout=0");
    try { expect(() => left.claimNext(at)).toThrow(/locked/); }
    finally { b.$client.exec("ROLLBACK"); }
    const winner = right.claimNext(at)!;
    expect(winner.threadId).toBe("t");
    expect(left.claimNext(at)).toBeNull();
    left.recordTimelineItem!(winner.runId, { kind: "reasoning", refId: "a", seq: 1, startedAt: at });
    left.recordTimelineItem!(winner.runId, { kind: "tool_call", refId: "b", seq: 2, startedAt: at });
    left.recordTimelineItem!(winner.runId, { kind: "reasoning", refId: "a", seq: 9, startedAt: at, finishedAt: at });
    const snapshot = createThreadReadStore(b).snapshot("t")!;
    expect(snapshot.timelineByRun?.[winner.runId]?.map(i => i.seq)).toEqual([1, 2]);
    b.$client.exec("BEGIN IMMEDIATE");
    try { expect(() => left.claimNext(at)).toThrow(/locked/); }
    finally { b.$client.exec("ROLLBACK"); }
  }));
});

it("persists, updates, hydrates, and invalidates queued promptFragments across edits", async () => {
  await withTempDb(createTempDbPath(), db => {
    const commands = createSendCommandStore(db);
    const store = createRuntimeExecutionStore(db);
    const readStore = createThreadReadStore(db);
    const eventSource = createThreadEventSource(db);
    const at = "2026-12-16T01:00:00.000Z";
    const fragments = [
      { kind: "text" as const, text: "普通文本 @Amber；真正点名 " },
      { kind: "preset" as const, presetId: "preset-amber", label: "Amber" },
    ];
    const prompt = "普通文本 @Amber；真正点名 @Amber";

    commands.acceptLaunch({
      command: { scope: "local", commandId: "launch-1", threadId: "t", binding: generalBinding, prompt: "active" },
      payloadFingerprint: "launch-1",
      firstContext,
      checkedBinding: checkedGeneral,
      at,
    });
    const queued = commands.accept({
      command: {
        scope: "local",
        commandId: "q-1",
        threadId: "t",
        prompt,
        promptFragments: fragments,
        executionMentions: [{ kind: "preset", presetId: "preset-amber" }],
      },
      payloadFingerprint: "q-1",
      firstContext,
      checkedBinding: checkedGeneral,
      at,
    });
    if (queued.kind !== "accepted") throw new Error("Expected accepted");
    const inputId = queued.receipt.inputId;

    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toEqual(fragments);
    const hydratedBefore = eventSource.hydrate("t", 999, {
      id: inputId, status: "queued", position: 0, deliveryMode: "queue", targetRunId: null, updatedAt: at,
    });
    expect(hydratedBefore?.promptFragments).toEqual(fragments);

    // Mismatched fragments on edit must fail with Runtime:QueueConflict.
    expect(() => store.mutateInput("t", inputId, {
      kind: "edit",
      prompt: "changed",
      promptFragments: fragments,
    }, undefined, at)).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));

    // Metadata-only edit preserves promptFragments.
    store.mutateInput("t", inputId, { kind: "edit", selection: firstContext.selection, policy: { runtimeMode: "read-only" } }, undefined, at);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toEqual(fragments);

    // Partial edit swapping same-name preset ID without promptFragments preserves the exact bound slot.
    store.mutateInput("t", inputId, {
      kind: "edit",
      executionMentions: [{ kind: "preset", presetId: "preset-amber-b" }],
    }, undefined, at, [{ kind: "preset", presetId: "preset-amber-b", label: "Amber" }]);
    const swappedFragments = [
      { kind: "text" as const, text: "普通文本 @Amber；真正点名 " },
      { kind: "preset" as const, presetId: "preset-amber-b", label: "Amber" },
    ];
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toEqual(swappedFragments);
    expect(eventSource.hydrate("t", 999, {
      id: inputId, status: "queued", position: 0, deliveryMode: "queue", targetRunId: null, updatedAt: at,
    })?.promptFragments).toEqual(swappedFragments);
    expect(readStore.history.expand("t", inputId)?.first.promptFragments).toEqual(swappedFragments);

    // Unsafe partial edits (different label, adding same-name mention, or ambiguous prompt rewrite) must reject.
    expect(() => store.mutateInput("t", inputId, {
      kind: "edit",
      executionMentions: [{ kind: "preset", presetId: "preset-bob" }],
    }, undefined, at, [{ kind: "preset", presetId: "preset-bob", label: "Bob" }])).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));
    expect(() => store.mutateInput("t", inputId, {
      kind: "edit",
      executionMentions: [{ kind: "preset", presetId: "preset-amber-b" }, { kind: "preset", presetId: "preset-amber-c" }],
    }, undefined, at, [
      { kind: "preset", presetId: "preset-amber-b", label: "Amber" },
      { kind: "preset", presetId: "preset-amber-c", label: "Amber" },
    ])).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));
    expect(() => store.mutateInput("t", inputId, {
      kind: "edit",
      prompt: "普通文本 @Amber；真正点名 @Amber!",
    }, undefined, at)).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));

    // Unambiguous prompt rewrite while retaining executionMentions reconciles fragments consistently.
    store.mutateInput("t", inputId, { kind: "edit", prompt: "rewritten plain text @Amber" }, undefined, at);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toEqual([
      { kind: "text", text: "rewritten plain text " },
      { kind: "preset", presetId: "preset-amber-b", label: "Amber" },
    ]);

    // Clearing executionMentions without rewriting prompt clears fragments cleanly without mutating prompt.
    store.mutateInput("t", inputId, { kind: "edit", executionMentions: [] }, undefined, at, []);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.prompt).toBe("rewritten plain text @Amber");
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toBeUndefined();
    expect(eventSource.hydrate("t", 999, {
      id: inputId, status: "queued", position: 0, deliveryMode: "queue", targetRunId: null, updatedAt: at,
    })?.promptFragments).toBeUndefined();

    // Legacy queued row (no prompt_fragments_recorded): metadata edit and clear succeed, ambiguous swap conflicts.
    const legacyQueued = commands.accept({
      command: {
        scope: "local",
        commandId: "q-legacy",
        threadId: "t",
        prompt: "普通 @Amber；真正 @Amber",
        executionMentions: [{ kind: "preset", presetId: "preset-legacy-a" }],
      },
      payloadFingerprint: "q-legacy",
      firstContext,
      checkedBinding: checkedGeneral,
      at,
    });
    if (legacyQueued.kind !== "accepted") throw new Error("Expected legacy accepted");
    const legacyId = legacyQueued.receipt.inputId;
    store.mutateInput("t", legacyId, { kind: "edit", policy: { runtimeMode: "read-only" } }, undefined, at);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === legacyId)?.promptFragments).toBeUndefined();
    expect(() => store.mutateInput("t", legacyId, {
      kind: "edit",
      executionMentions: [{ kind: "preset", presetId: "preset-legacy-b" }],
    }, undefined, at, [{ kind: "preset", presetId: "preset-legacy-b", label: "Amber" }])).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));
    store.mutateInput("t", legacyId, { kind: "edit", executionMentions: [] }, undefined, at, []);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === legacyId)?.promptFragments).toBeUndefined();
  });
});
