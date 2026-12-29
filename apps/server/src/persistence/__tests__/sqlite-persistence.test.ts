import { createCancellationStore } from "../runtime/cancellation-store.ts";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validatePromptFragmentsConsistency, toExecutionMentionRef, type FirstExecutionContext } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it } from "vitest";
import { openSqliteDatabaseScoped, type SqliteDb } from "../sqlite.ts";
import { createDelegationStore } from "../runtime/delegation-store.ts";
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
    const launched = commands.acceptLaunch({ ...base, command: { ...command, binding: generalBinding }, payloadFingerprint: "launch" });
    if (launched.kind !== "accepted" || !launched.receipt.runId) throw Error("Expected launch");
    commands.accept({ ...base, command: { ...command, prompt: "drain", commandId: "queue" }, payloadFingerprint: "queue" });
    store.recoverPreviousProcess(at);
    createCancellationStore(db).cancelQueued("t", launched.receipt.runId, at);
    store.resumeThread("t", "resume", "", at, false);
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

function launchHead(a: SqliteDb, b: SqliteDb) {
  const at = new Date().toISOString();
  const command = { scope: "local", commandId: "launch", threadId: "t", binding: generalBinding, prompt: "first" };
  const input = { at, command, firstContext, checkedBinding: checkedGeneral, payloadFingerprint: "first" };
  const store = createSendCommandStore(a);
  const result = store.acceptLaunch(input);
  expect(result.kind).toBe("accepted");
  const left = createRuntimeExecutionStore(a), right = createRuntimeExecutionStore(b);
  return { at, command, input, store, result, left, right };
}

it("replays launch receipts and rejects changed payloads", async () => {
  const dbPath = createTempDbPath();
  await withTempDb(dbPath, a => withTempDb(dbPath, b => {
    const { command, input, store, result } = launchHead(a, b);
    expect(createSendCommandStore(b).acceptLaunch(input)).toEqual(result);
    expect(store.acceptLaunch({ ...input, command: { ...command, prompt: "changed" }, payloadFingerprint: "changed" })).toEqual({ kind: "commandConflict" });
  }));
});

it("rejects invalid run writes", async () => {
  const dbPath = createTempDbPath();
  await withTempDb(dbPath, a => withTempDb(dbPath, b => {
    launchHead(a, b);
    const sql = a.$client;
    expect(() => sql.exec("UPDATE runs SET status='running'")).toThrow(/CHECK constraint/);
    expect(() => sql.exec("INSERT INTO runs (id,input_id,thread_id,status,first_context_json,created_at) SELECT 'other',input_id,thread_id,status,first_context_json,created_at FROM runs")).toThrow(/UNIQUE constraint failed: runs.thread_id/);
    expect(() => sql.exec("UPDATE runs SET thread_id='absent'")).toThrow(/FOREIGN KEY constraint/);
  }));
});

it("awards only one active head after unpausing", async () => {
  const dbPath = createTempDbPath();
  await withTempDb(dbPath, a => withTempDb(dbPath, b => {
    const { at, left, right } = launchHead(a, b);
    a.update(threads).set({ queueState: "paused", queuePauseReason: "user_stop" }).run();
    expect(left.claimNext(at)).toBeNull();
    a.update(threads).set({ queueState: "active", queuePauseReason: null }).run();
    const winner = right.claimNext(at)!;
    expect(winner.threadId).toBe("t");
    expect(left.claimNext(at)).toBeNull();
  }));
});

it("requires the writer lock even after claiming", async () => {
  const dbPath = createTempDbPath();
  await withTempDb(dbPath, a => withTempDb(dbPath, b => {
    const { at, left, right } = launchHead(a, b);
    // A competing writer owns admission, even when no eligible head remains.
    b.$client.exec("BEGIN IMMEDIATE");
    a.$client.exec("PRAGMA busy_timeout=0");
    try { expect(() => left.claimNext(at)).toThrow(/locked/); }
    finally { b.$client.exec("ROLLBACK"); }
    const winner = right.claimNext(at)!;
    expect(winner.threadId).toBe("t");
    b.$client.exec("BEGIN IMMEDIATE");
    try { expect(() => left.claimNext(at)).toThrow(/locked/); }
    finally { b.$client.exec("ROLLBACK"); }
  }));
});

it("preserves original timeline sequence across connections", async () => {
  const dbPath = createTempDbPath();
  await withTempDb(dbPath, a => withTempDb(dbPath, b => {
    const { at, left, right } = launchHead(a, b);
    const winner = right.claimNext(at)!;
    expect(winner.threadId).toBe("t");
    left.recordTimelineItem!(winner.runId, { kind: "reasoning", refId: "a", seq: 1, startedAt: at });
    left.recordTimelineItem!(winner.runId, { kind: "tool_call", refId: "b", seq: 2, startedAt: at });
    left.recordTimelineItem!(winner.runId, { kind: "reasoning", refId: "a", seq: 9, startedAt: at, finishedAt: at });
    const snapshot = createThreadReadStore(b).snapshot("t")!;
    expect(snapshot.timelineByRun?.[winner.runId]?.map(i => i.seq)).toEqual([1, 2]);
  }));
});

function queuePrompt(db: SqliteDb) {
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
  return { commands, store, readStore, eventSource, at, fragments, prompt, inputId };
}

it("rejects partial edits and preserves chips on metadata changes", async () => {
  await withTempDb(createTempDbPath(), db => {
    const { store, readStore, fragments, inputId, at } = queuePrompt(db);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toEqual(fragments);
    // Mismatched fragments on edit must fail with Runtime:QueueConflict.
    expect(() => store.mutateInput("t", inputId, {
      kind: "edit",
      prompt: "changed",
      promptFragments: fragments,
    }, undefined, at)).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));

    // Metadata-only edit preserves promptFragments.
    store.mutateInput("t", inputId, { kind: "edit", selection: firstContext.selection, policy: { runtimeMode: "read-only" } }, undefined, at);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toEqual(fragments);

    // Partial content or mention edits on chip-bearing rows without whole-package promptFragments reject with Runtime:QueueConflict.
    expect(() => store.mutateInput("t", inputId, {
      kind: "edit",
      executionMentions: [{ kind: "preset", presetId: "preset-amber-b" }],
    }, undefined, at, [{ kind: "preset", presetId: "preset-amber-b", label: "Amber" }])).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));
    expect(() => store.mutateInput("t", inputId, {
      kind: "edit",
      prompt: "普通文本 @Amber；真正点名 @Amber!",
    }, undefined, at)).toThrow(expect.objectContaining({ code: "Runtime:QueueConflict" }));
  });
});

it("expands edited fragments from history", async () => {
  await withTempDb(createTempDbPath(), db => {
    const { store, readStore, inputId, at, prompt } = queuePrompt(db);
    const swappedFragments = [
      { kind: "text" as const, text: "普通文本 @Amber；真正点名 " },
      { kind: "preset" as const, presetId: "preset-amber-b", label: "Amber" },
    ];
    store.mutateInput("t", inputId, {
      kind: "edit",
      prompt,
      promptFragments: swappedFragments,
    }, undefined, at, [{ kind: "preset", presetId: "preset-amber-b", label: "Amber" }]);
    expect(readStore.history.expand("t", inputId)?.first.promptFragments).toEqual(swappedFragments);
  });
});

it("hydrates edited and cleared fragments", async () => {
  await withTempDb(createTempDbPath(), db => {
    const { store, eventSource, inputId, at, prompt, fragments } = queuePrompt(db);
    const hydratedBefore = eventSource.hydrate("t", 999, {
      id: inputId, status: "queued", position: 0, deliveryMode: "queue", targetRunId: null, updatedAt: at,
    });
    expect(hydratedBefore?.promptFragments).toEqual(fragments);
    const swappedFragments = [
      { kind: "text" as const, text: "普通文本 @Amber；真正点名 " },
      { kind: "preset" as const, presetId: "preset-amber-b", label: "Amber" },
    ];
    store.mutateInput("t", inputId, {
      kind: "edit",
      prompt,
      promptFragments: swappedFragments,
    }, undefined, at, [{ kind: "preset", presetId: "preset-amber-b", label: "Amber" }]);
    expect(eventSource.hydrate("t", 999, {
      id: inputId, status: "queued", position: 0, deliveryMode: "queue", targetRunId: null, updatedAt: at,
    })?.promptFragments).toEqual(swappedFragments);
    store.mutateInput("t", inputId, { kind: "edit", prompt: "rewritten plain text @Amber", promptFragments: [] }, undefined, at, []);
    const cleared = eventSource.hydrate("t", 999, {
      id: inputId, status: "queued", position: 0, deliveryMode: "queue", targetRunId: null, updatedAt: at,
    });
    expect(cleared).toBeDefined();
    expect(cleared?.promptFragments).toBeUndefined();
  });
});

it("updates and clears snapshot fragments", async () => {
  await withTempDb(createTempDbPath(), db => {
    const { store, readStore, inputId, at, prompt } = queuePrompt(db);
    const swappedFragments = [
      { kind: "text" as const, text: "普通文本 @Amber；真正点名 " },
      { kind: "preset" as const, presetId: "preset-amber-b", label: "Amber" },
    ];
    store.mutateInput("t", inputId, {
      kind: "edit",
      prompt,
      promptFragments: swappedFragments,
    }, undefined, at, [{ kind: "preset", presetId: "preset-amber-b", label: "Amber" }]);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toEqual(swappedFragments);

    // Whole-package clear with promptFragments: [] clears fragments and mentions while keeping plain text prompt.
    store.mutateInput("t", inputId, { kind: "edit", prompt: "rewritten plain text @Amber", promptFragments: [] }, undefined, at, []);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.prompt).toBe("rewritten plain text @Amber");
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.promptFragments).toBeUndefined();
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === inputId)?.executionMentions).toBeUndefined();
  });
});

it("edits legacy mentions without fragments", async () => {
  await withTempDb(createTempDbPath(), db => {
    const { commands, store, readStore, at } = queuePrompt(db);
    // Legacy queued row (no promptFragments): metadata edit and mention clear succeed without requiring fragments.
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
    store.mutateInput("t", legacyId, { kind: "edit", executionMentions: [] }, undefined, at, []);
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === legacyId)?.promptFragments).toBeUndefined();
    expect(readStore.snapshot("t")?.inputs?.find(i => i.id === legacyId)?.executionMentions).toBeUndefined();
  });
});

describe("SQLite v14 to v15 structured column backfill", () => {
  it("backfills v14 systemMarkerRecorded input/adoption states into v15 columns on upgrade without spurious inputUpdated events", async () => {
    const dir = createTempDir("workloom-v14-v15-");
    const v14Migrations = join(dir, "v14-migrations");
    mkdirSync(v14Migrations, { recursive: true });
    const migrationDirs = readdirSync(migrationsFolder, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort();
    const v15Index = migrationDirs.indexOf("20261217113050_structured_input_and_adoption");
    expect(v15Index).toBeGreaterThan(0);
    for (const name of migrationDirs.slice(0, v15Index)) {
      cpSync(join(migrationsFolder, name), join(v14Migrations, name), { recursive: true });
    }

    const dbPath = join(dir, "v14.sqlite");
    const at = "2026-12-17T00:00:00.000Z";
    const selection = { instanceId: "codex-default", model: "gpt-5.4" };
    const policy = { cwd: "/tmp/workloom-v14", runtimeMode: "read-only" as const, interactionMode: "default" as const };
    const firstContext = { projectId: null, worktreeId: null, checkout: null, selection, policy };

    // 1. Seed a real v14 database with historical systemMarkerRecorded events:
    //    - multi-edited queued input (latest prompt_fragments_recorded & execution_mentions_attached win)
    //    - cleared-fragments queued input (latest empty fragments => NULL)
    //    - main preset applied input
    //    - cancelled preset delegation (delegation_adoption + delegation_adoption_settled)
    //    - unsettled active delegation (delegation_adoption with skills -> selectedSkills)
    let v14SeqCount = 0;
    await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder: v14Migrations });
        const raw = db.$client;
        expect(raw.prepare("PRAGMA user_version").get()?.user_version).toBe(14);

        raw.prepare(`INSERT INTO threads (id, title, collaboration_enabled, read_only, queue_state, created_at, updated_at)
          VALUES ('p', 'Parent', 1, 0, 'active', ?, ?), ('c1', 'Child 1', 0, 1, 'active', ?, ?), ('c2', 'Child 2', 0, 1, 'active', ?, ?)`)
          .run(at, at, at, at, at, at);
        raw.prepare(`UPDATE threads SET parent_thread_id = 'p' WHERE id IN ('c1', 'c2')`).run();

        raw.prepare(`INSERT INTO thread_inputs (id, thread_id, source_kind, delivery_mode, status, created_at, updated_at, position, prompt, attachments_json)
          VALUES
            ('i-main', 'p', 'user', 'auto', 'dispatched', ?, ?, 0, 'Run main preset', '[]'),
            ('i-edit', 'p', 'user', 'queue', 'queued', ?, ?, 1, 'Final @B', '[]'),
            ('i-clear', 'p', 'user', 'queue', 'queued', ?, ?, 2, 'Plain after clear', '[]'),
            ('i-stale-text', 'p', 'user', 'queue', 'queued', ?, ?, 3, 'Plain edited text', '[]'),
            ('i-stale-mentions', 'p', 'user', 'queue', 'queued', ?, ?, 4, 'Check @Amber', '[]'),
            ('i-c1', 'c1', 'user', 'auto', 'dispatched', ?, ?, 0, 'Child 1 task', '[]'),
            ('i-c2', 'c2', 'user', 'auto', 'dispatched', ?, ?, 0, 'Child 2 task', '[]')`)
          .run(at, at, at, at, at, at, at, at, at, at, at, at, at, at);

        raw.prepare(`INSERT INTO runs (id, input_id, thread_id, status, first_context_json, created_at, started_at, finished_at)
          VALUES
            ('r-main', 'i-main', 'p', 'running', ?, ?, ?, NULL),
            ('r-c1', 'i-c1', 'c1', 'cancelled', ?, ?, ?, ?),
            ('r-c2', 'i-c2', 'c2', 'running', ?, ?, ?, NULL)`)
          .run(JSON.stringify(firstContext), at, at, JSON.stringify(firstContext), at, at, at, JSON.stringify(firstContext), at, at);

        raw.prepare(`INSERT INTO delegations (id, parent_thread_id, parent_run_id, short_handle, request_key, payload_hash, depth, runtime_mode, requested_target_json, child_thread_id, bound_run_id, status, cleanup_state, created_at, updated_at, settled_at)
          VALUES
            ('d1', 'p', 'r-main', 'd1', 'rk-1', 'h1', 1, 'read-only', ?, 'c1', 'r-c1', 'cancelled', 'done', ?, ?, ?),
            ('d2', 'p', 'r-main', 'd2', 'rk-2', 'h2', 1, 'read-only', ?, 'c2', 'r-c2', 'running', 'none', ?, ?, NULL)`)
          .run(JSON.stringify(selection), at, at, at, JSON.stringify(selection), at, at);

        const pushMarker = (threadId: string, marker: unknown) => {
          const nextSeq = Number((raw.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS s FROM thread_events WHERE thread_id = ?").get(threadId) as { s: number }).s);
          raw.prepare("INSERT INTO thread_events (thread_id, seq, event_type, payload_json, created_at) VALUES (?, ?, 'systemMarkerRecorded', ?, ?)")
            .run(threadId, nextSeq, JSON.stringify({ kind: "systemMarkerRecorded", marker }), at);
        };

        pushMarker("p", {
          markerKind: "main_preset_applied",
          inputId: "i-main",
          preset: { presetId: "preset-main", presetName: "Architect", presetUpdatedAt: at },
          skills: [{ name: "plan-skill" }],
          refs: ["README.md"],
          prompt: "Stay concise",
        });
        // Multi-edit history on i-edit: earlier marker then later marker.
        pushMarker("p", {
          markerKind: "execution_mentions_attached",
          inputId: "i-edit",
          mentions: [{ kind: "preset", presetId: "preset-a", label: "A" }],
        });
        pushMarker("p", {
          markerKind: "prompt_fragments_recorded",
          inputId: "i-edit",
          fragments: [{ kind: "text", text: "Old " }, { kind: "preset", presetId: "preset-a", label: "A" }],
        });
        pushMarker("p", {
          markerKind: "execution_mentions_attached",
          inputId: "i-edit",
          mentions: [{ kind: "preset", presetId: "preset-b", label: "B" }],
        });
        pushMarker("p", {
          markerKind: "prompt_fragments_recorded",
          inputId: "i-edit",
          fragments: [{ kind: "text", text: "Final " }, { kind: "preset", presetId: "preset-b", label: "B" }],
        });
        // Cleared fragments on i-clear: earlier non-empty then later empty array.
        pushMarker("p", {
          markerKind: "prompt_fragments_recorded",
          inputId: "i-clear",
          fragments: [{ kind: "text", text: "Old" }],
        });
        pushMarker("p", {
          markerKind: "prompt_fragments_recorded",
          inputId: "i-clear",
          fragments: [],
        });
        // Stale v14 fragments whose serialized text does not match current edited prompt.
        pushMarker("p", {
          markerKind: "prompt_fragments_recorded",
          inputId: "i-stale-text",
          fragments: [{ kind: "text", text: "Check " }, { kind: "preset", presetId: "p1", label: "Amber" }],
        });
        // Stale v14 fragments whose mentions do not match cleared execution_mentions_attached.
        pushMarker("p", {
          markerKind: "prompt_fragments_recorded",
          inputId: "i-stale-mentions",
          fragments: [{ kind: "text", text: "Check " }, { kind: "preset", presetId: "p1", label: "Amber" }],
        });
        pushMarker("p", {
          markerKind: "execution_mentions_attached",
          inputId: "i-stale-mentions",
          mentions: [],
        });

        pushMarker("c1", {
          markerKind: "delegation_adoption",
          delegationId: "d1",
          inputId: "i-c1",
          runId: "r-c1",
          presetSource: { presetId: "preset-1", presetName: "Reviewer", presetUpdatedAt: at },
          skills: [{ name: "review-skill", source: "preset" }],
          requestedTarget: selection,
          requestedRuntimeMode: "read-only",
          cwd: policy.cwd,
        });
        pushMarker("c1", {
          markerKind: "delegation_adoption_settled",
          delegationId: "d1",
          runId: "r-c1",
          attemptId: null,
          adoption: {
            requestedTarget: selection,
            actualTarget: null,
            requestedRuntimeMode: "read-only",
            presetSource: { presetId: "preset-1", presetName: "Reviewer", presetUpdatedAt: at },
            skills: [{ name: "review-skill", selected: true, source: "preset", status: "unknown" }],
            cwd: policy.cwd,
          },
        });
        pushMarker("c2", {
          markerKind: "delegation_adoption",
          delegationId: "d2",
          inputId: "i-c2",
          runId: "r-c2",
          presetSource: { presetId: "preset-2", presetName: "Builder", presetUpdatedAt: at },
          presetPrompt: "Build cleanly",
          skills: [{ name: "build-skill", source: "preset" }],
          refs: ["package.json"],
          requestedTarget: selection,
          requestedRuntimeMode: "read-only",
          cwd: policy.cwd,
        });

        v14SeqCount = Number((raw.prepare("SELECT count(*) AS n FROM thread_events").get() as { n: number }).n);
      }).pipe(Effect.scoped),
    );

    // 2. Upgrade the v14 DB to v15 and reopen once more to verify idempotent restart.
    for (let boot = 0; boot < 2; boot++) {
      await Effect.runPromise(
        Effect.gen(function* () {
          const db = yield* HostStateDb;
          expect(db.$client.prepare("PRAGMA user_version").get()?.user_version).toBe(HOST_STATE_BASELINE_USER_VERSION);
          expect(db.$client.prepare("PRAGMA user_version").get()?.user_version).toBe(17);
          expect(Number((db.$client.prepare("SELECT count(*) AS n FROM thread_events").get() as { n: number }).n)).toBe(v14SeqCount);

          const readStore = createThreadReadStore(db);
          const delegationStore = createDelegationStore(db);

          const parentSnap = readStore.snapshot("p")!;
          expect(parentSnap.systemMarkers?.some(m => [
            "execution_mentions_attached",
            "prompt_fragments_recorded",
            "main_preset_applied",
            "delegation_adoption",
            "delegation_adoption_settled",
          ].includes(m.marker.markerKind))).toBe(false);

          const mainInput = parentSnap.inputs?.find(i => i.id === "i-main");
          expect(mainInput?.mainPreset).toEqual({
            preset: { presetId: "preset-main", presetName: "Architect", presetUpdatedAt: at },
            skills: [{ name: "plan-skill" }],
            refs: ["README.md"],
            prompt: "Stay concise",
          });

          const editInput = parentSnap.inputs?.find(i => i.id === "i-edit");
          expect(editInput?.executionMentions).toEqual([{ kind: "preset", presetId: "preset-b", label: "B" }]);
          expect(editInput?.promptFragments).toEqual([
            { kind: "text", text: "Final " },
            { kind: "preset", presetId: "preset-b", label: "B" },
          ]);

          const clearInput = parentSnap.inputs?.find(i => i.id === "i-clear");
          expect(clearInput?.promptFragments).toBeUndefined();

          // Stale v14 fragments (text mismatch or cleared mentions mismatch) must be scrubbed to NULL so Retry never 400s.
          for (const staleId of ["i-stale-text", "i-stale-mentions"]) {
            const staleInput = parentSnap.inputs?.find(i => i.id === staleId);
            expect(staleInput).toBeDefined();
            if (!staleInput) continue;
            expect(staleInput.promptFragments).toBeUndefined();
            expect(readStore.history.expand("p", staleId)?.first.promptFragments).toBeUndefined();
            expect(validatePromptFragmentsConsistency({
              prompt: staleInput.prompt,
              promptFragments: staleInput.promptFragments,
              references: staleInput.references ?? [],
              executionMentions: (staleInput.executionMentions ?? []).map(toExecutionMentionRef),
              checkReferences: true,
              checkExecutionMentions: true,
            })).toBeNull();
          }

          const expanded = readStore.history.expand("p", "i-edit")!;
          expect(expanded.first.executionMentions).toEqual([{ kind: "preset", presetId: "preset-b" }]);
          expect(expanded.first.promptFragments).toEqual([
            { kind: "text", text: "Final " },
            { kind: "preset", presetId: "preset-b", label: "B" },
          ]);

          const d1 = delegationStore.getById("d1")!;
          expect(d1.presetId).toBe("preset-1");
          expect(d1.adoption).toMatchObject({
            actualTarget: null,
            skills: [{ name: "review-skill", selected: true, source: "preset", status: "unknown" }],
          });

          const d2 = delegationStore.getById("d2")!;
          expect(d2.presetId).toBe("preset-2");
          expect(d2.adoption).toMatchObject({
            requestedTarget: selection,
            skills: [{ name: "build-skill", selected: true, source: "preset", status: "unknown" }],
            refs: ["package.json"],
          });
          expect(delegationStore.getAdoptionSnapshot("r-c2", "i-c2")).toEqual({
            requestedTarget: selection,
            requestedRuntimeMode: "read-only",
            presetSource: { presetId: "preset-2", presetName: "Builder", presetUpdatedAt: at },
            presetPrompt: "Build cleanly",
            selectedSkills: [{ name: "build-skill", source: "preset" }],
            refs: ["package.json"],
            cwd: policy.cwd,
          });

          // Member directory projection reads backfilled adoption records cleanly without event scans.
          const projected = delegationStore.projectMembers({ parentThreadId: "p", includeTerminal: true }, "r-main");
          expect(projected?.directory.members.map(m => ({ id: m.childThreadId, presetId: m.presetId }))).toEqual(
            expect.arrayContaining([
              { id: "c1", presetId: "preset-1" },
              { id: "c2", presetId: "preset-2" },
            ]),
          );
        }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, migrationsFolder))),
      );
    }
  });
});

describe("SQLite v16 deliverable responsibilities migration", () => {
  function historicalFolder(dir: string) {
    const folder = join(dir, "v16");
    if (!existsSync(folder)) cpSync(migrationsFolder, folder, { recursive: true,
      filter: path => !/^\d{14}_/.test(basename(path)) || basename(path) <= "20261221061606_delegation_read_identity" });
    return folder;
  }
  const expectedTables = ["deliverable_responsibilities", "responsibility_handoffs", "deliverable_associations"];
  const expectedIndexes = [
    "deliverable_associations_ref",
    "deliverable_responsibilities_owner",
    "deliverable_responsibilities_project",
    "responsibility_handoff_request",
    "responsibility_handoff_version",
  ];

  function copyFormalV15Migrations(dir: string) {
    const v15Dir = join(dir, "v15-migrations");
    mkdirSync(v15Dir, { recursive: true });
    const migrationDirs = readdirSync(migrationsFolder, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort();
    const v15Index = migrationDirs.indexOf("20261217113050_structured_input_and_adoption");
    expect(v15Index).toBeGreaterThan(0);
    for (const name of migrationDirs.slice(0, v15Index + 1)) {
      cpSync(join(migrationsFolder, name), join(v15Dir, name), { recursive: true });
    }
    return v15Dir;
  }

  function assertV16SchemaAndConstraints(raw: DatabaseSync) {
    expect(raw.prepare("PRAGMA user_version").get()?.user_version).toBe(16);
    expect(raw.prepare("PRAGMA foreign_keys").get()?.foreign_keys).toBe(1);
    expect(raw.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

    const tables = raw.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(r => String(r.name));
    for (const table of expectedTables) expect(tables).toContain(table);

    const indexes = raw.prepare("SELECT name FROM sqlite_schema WHERE type = 'index'").all().map(r => String(r.name));
    for (const index of expectedIndexes) expect(indexes).toContain(index);

    const handoffCols = raw.prepare("PRAGMA table_info('responsibility_handoffs')").all().map(r => String(r.name));
    expect(handoffCols).toContain("authorization_input_id");

    // Verify CHECK, FK, PK and UNIQUE constraints are genuinely enforced on the rebuilt v16 tables.
    expect(() => raw.exec(`INSERT INTO deliverable_responsibilities
      (deliverable_ref, owner_thread_id, version, status, evidence_refs_json, created_at, updated_at, closed_at)
      VALUES ('bad-ver', 't', 0, 'active', '[]', '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z', NULL)`))
      .toThrow(/CHECK constraint/);
    expect(() => raw.exec(`INSERT INTO deliverable_responsibilities
      (deliverable_ref, owner_thread_id, version, status, evidence_refs_json, created_at, updated_at, closed_at)
      VALUES ('bad-closed', 't', 1, 'active', '[]', '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z')`))
      .toThrow(/CHECK constraint/);
    expect(() => raw.exec(`INSERT INTO responsibility_handoffs
      (id, deliverable_ref, version, action, from_thread_id, to_thread_id, authorization_basis, operator, evidence_refs_json, request_key, payload_hash, created_at)
      VALUES ('h-bad-fk', 'missing-ref', 1, 'transfer', NULL, 't', 'basis', 'user', '[]', 'rk-fk', 'ph-fk', '2026-12-18T00:00:00Z')`))
      .toThrow(/FOREIGN KEY constraint/);
    expect(() => raw.exec(`INSERT INTO deliverable_associations
      (entity_kind, entity_id, deliverable_ref, deliverable_version, created_at)
      VALUES ('invalid', 'e1', 'd', 1, '2026-12-18T00:00:00Z')`))
      .toThrow(/CHECK constraint/);
    expect(() => raw.exec(`INSERT INTO deliverable_associations
      (entity_kind, entity_id, deliverable_ref, deliverable_version, created_at)
      VALUES ('input', 'e1', 'd', 0, '2026-12-18T00:00:00Z')`))
      .toThrow(/CHECK constraint/);
  }

  it("initializes an empty database to v16 with full constraints and idempotent reopen", async () => {
    const dir = createTempDir("workloom-v16-empty-");
    const dbPath = join(dir, "empty.sqlite");
    let firstJournal: unknown[] = [];
    for (let boot = 0; boot < 2; boot++) {
      await Effect.runPromise(
        Effect.gen(function* () {
          const db = yield* HostStateDb;
          assertV16SchemaAndConstraints(db.$client);
          const journal = db.$client.prepare("SELECT * FROM __drizzle_migrations ORDER BY id").all();
          if (boot === 0) firstJournal = journal;
          else expect(journal).toEqual(firstJournal);
        }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, historicalFolder(dir)))),
      );
    }
    expect(readdirSync(dir).filter(entry => entry.startsWith("empty.sqlite.backup-"))).toHaveLength(0);
  });

  it("upgrades a formal v15 database (without responsibility tables) to v16 and reopens idempotently", async () => {
    const dir = createTempDir("workloom-v16-formal-v15-");
    const v15Migrations = copyFormalV15Migrations(dir);
    const dbPath = join(dir, "formal-v15.sqlite");
    const at = "2026-12-17T12:00:00.000Z";

    await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder: v15Migrations });
        const raw = db.$client;
        expect(raw.prepare("PRAGMA user_version").get()?.user_version).toBe(15);
        const tables = raw.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(r => String(r.name));
        for (const table of expectedTables) expect(tables).not.toContain(table);
        raw.prepare(`INSERT INTO threads (id, title, collaboration_enabled, read_only, queue_state, created_at, updated_at)
          VALUES ('t-v15', 'Formal V15 Thread', 0, 0, 'active', ?, ?)`).run(at, at);
      }).pipe(Effect.scoped),
    );

    let firstJournal: unknown[] = [];
    for (let boot = 0; boot < 2; boot++) {
      await Effect.runPromise(
        Effect.gen(function* () {
          const db = yield* HostStateDb;
          assertV16SchemaAndConstraints(db.$client);
          expect(db.$client.prepare("SELECT id, title FROM threads WHERE id = 't-v15'").get()).toEqual({
            id: "t-v15",
            title: "Formal V15 Thread",
          });
          const journal = db.$client.prepare("SELECT * FROM __drizzle_migrations ORDER BY id").all();
          if (boot === 0) firstJournal = journal;
          else expect(journal).toEqual(firstJournal);
        }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, historicalFolder(dir)))),
      );
    }
    expect(readdirSync(dir).filter(entry => entry.startsWith("formal-v15.sqlite.backup-"))).toHaveLength(0);
  });

  it("upgrades a 02d99035 bypass v15 database with populated legacy 3 tables to v16, preserving data, adding authorization_input_id, and enforcing constraints on reopen", async () => {
    const dir = createTempDir("workloom-v16-bypass-v15-");
    const v15Migrations = copyFormalV15Migrations(dir);
    const dbPath = join(dir, "bypass-v15.sqlite");
    const at = "2026-12-17T18:00:00.000Z";
    const closedAt = "2026-12-17T19:00:00.000Z";

    // 1. Seed a real formal v15 DB and apply the exact 02d99035 sqlite.ts bypass DDL + populated rows.
    await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder: v15Migrations });
        const raw = db.$client;
        expect(raw.prepare("PRAGMA user_version").get()?.user_version).toBe(15);
        raw.exec(`
          CREATE TABLE IF NOT EXISTS deliverable_responsibilities (
            deliverable_ref text PRIMARY KEY NOT NULL,
            project_id text,
            title text,
            scope_boundary text,
            owner_thread_id text NOT NULL,
            version integer NOT NULL,
            status text DEFAULT 'active' NOT NULL,
            candidate_baseline_json text,
            evidence_refs_json text NOT NULL,
            created_at text NOT NULL,
            updated_at text NOT NULL,
            closed_at text,
            CONSTRAINT deliverable_version_positive CHECK (version > 0),
            CONSTRAINT deliverable_status_valid CHECK (status IN ('active', 'completed', 'terminated')),
            CONSTRAINT deliverable_closed_at CHECK ((status = 'active' AND closed_at IS NULL) OR (status IN ('completed', 'terminated') AND closed_at IS NOT NULL))
          );
          CREATE INDEX IF NOT EXISTS deliverable_responsibilities_owner ON deliverable_responsibilities (owner_thread_id, status);
          CREATE INDEX IF NOT EXISTS deliverable_responsibilities_project ON deliverable_responsibilities (project_id, status);
          CREATE TABLE IF NOT EXISTS responsibility_handoffs (
            id text PRIMARY KEY NOT NULL,
            deliverable_ref text NOT NULL REFERENCES deliverable_responsibilities(deliverable_ref),
            version integer NOT NULL,
            action text NOT NULL,
            from_thread_id text,
            to_thread_id text NOT NULL,
            authorization_basis text NOT NULL,
            operator text NOT NULL,
            candidate_baseline_json text,
            evidence_refs_json text NOT NULL,
            request_key text NOT NULL,
            payload_hash text NOT NULL,
            created_at text NOT NULL,
            CONSTRAINT responsibility_handoff_version_positive CHECK (version > 0),
            CONSTRAINT responsibility_handoff_action_valid CHECK (action IN ('transfer', 'complete', 'terminate'))
          );
          CREATE UNIQUE INDEX IF NOT EXISTS responsibility_handoff_request ON responsibility_handoffs (deliverable_ref, request_key);
          CREATE UNIQUE INDEX IF NOT EXISTS responsibility_handoff_version ON responsibility_handoffs (deliverable_ref, version);
          CREATE TABLE IF NOT EXISTS deliverable_associations (
            entity_kind text NOT NULL,
            entity_id text NOT NULL,
            deliverable_ref text NOT NULL,
            deliverable_version integer NOT NULL,
            created_at text NOT NULL,
            PRIMARY KEY (entity_kind, entity_id),
            CONSTRAINT deliverable_assoc_kind CHECK (entity_kind IN ('input', 'delegation')),
            CONSTRAINT deliverable_assoc_version CHECK (deliverable_version > 0)
          );
          CREATE INDEX IF NOT EXISTS deliverable_associations_ref ON deliverable_associations (deliverable_ref, entity_kind);
        `);

        raw.prepare(`INSERT INTO deliverable_responsibilities
          (deliverable_ref, project_id, title, scope_boundary, owner_thread_id, version, status, candidate_baseline_json, evidence_refs_json, created_at, updated_at, closed_at)
          VALUES
            ('deliv-export', 'proj-1', 'Export CSV', 'src/export/*', 'thread-b', 2, 'active', ?, ?, ?, ?, NULL),
            ('deliv-done', 'proj-1', 'Done Report', NULL, 'thread-a', 1, 'completed', NULL, '["ev-done"]', ?, ?, ?)`).run(
          JSON.stringify({ checkoutPath: "/repo", head: "abc1234" }),
          JSON.stringify(["ev-1", "ev-2"]),
          at,
          at,
          at,
          closedAt,
          closedAt,
        );
        raw.prepare(`INSERT INTO responsibility_handoffs
          (id, deliverable_ref, version, action, from_thread_id, to_thread_id, authorization_basis, operator, candidate_baseline_json, evidence_refs_json, request_key, payload_hash, created_at)
          VALUES
            ('h-1', 'deliv-export', 1, 'transfer', NULL, 'thread-a', 'User started export', 'agent:thread-a', NULL, '[]', 'rk-1', 'ph-1', ?),
            ('h-2', 'deliv-export', 2, 'transfer', 'thread-a', 'thread-b', 'Hand export to B', 'agent:thread-b', ?, '["ev-1"]', 'rk-2', 'ph-2', ?),
            ('h-3', 'deliv-done', 1, 'complete', 'thread-a', 'thread-a', 'Completed', 'user', NULL, '["ev-done"]', 'rk-3', 'ph-3', ?)`).run(
          at,
          JSON.stringify({ checkoutPath: "/repo", head: "abc1234" }),
          at,
          closedAt,
        );
        raw.prepare(`INSERT INTO deliverable_associations
          (entity_kind, entity_id, deliverable_ref, deliverable_version, created_at)
          VALUES
            ('input', 'inp-old-1', 'deliv-export', 1, ?),
            ('delegation', 'del-old-1', 'deliv-export', 1, ?)`).run(at, at);

        // Confirm bypass DB lacks authorization_input_id before formal v16 upgrade.
        const colsBefore = raw.prepare("PRAGMA table_info('responsibility_handoffs')").all().map(r => String(r.name));
        expect(colsBefore).not.toContain("authorization_input_id");
      }).pipe(Effect.scoped),
    );

    // 2. Upgrade via formal v16 migration and reopen once more to verify idempotency and preserved data/constraints.
    let firstJournal: unknown[] = [];
    for (let boot = 0; boot < 2; boot++) {
      await Effect.runPromise(
        Effect.gen(function* () {
          const db = yield* HostStateDb;
          const raw = db.$client;
          assertV16SchemaAndConstraints(raw);

          const resps = raw.prepare("SELECT deliverable_ref, project_id, title, owner_thread_id, version, status, closed_at FROM deliverable_responsibilities ORDER BY deliverable_ref").all();
          expect(resps.map(r => ({ ...r }))).toEqual([
            { deliverable_ref: "deliv-done", project_id: "proj-1", title: "Done Report", owner_thread_id: "thread-a", version: 1, status: "completed", closed_at: closedAt },
            { deliverable_ref: "deliv-export", project_id: "proj-1", title: "Export CSV", owner_thread_id: "thread-b", version: 2, status: "active", closed_at: null },
          ]);

          const handoffs = raw.prepare("SELECT id, deliverable_ref, version, action, from_thread_id, to_thread_id, authorization_input_id, authorization_basis, operator, request_key FROM responsibility_handoffs ORDER BY id").all();
          expect(handoffs.map(r => ({ ...r }))).toEqual([
            { id: "h-1", deliverable_ref: "deliv-export", version: 1, action: "transfer", from_thread_id: null, to_thread_id: "thread-a", authorization_input_id: null, authorization_basis: "User started export", operator: "agent:thread-a", request_key: "rk-1" },
            { id: "h-2", deliverable_ref: "deliv-export", version: 2, action: "transfer", from_thread_id: "thread-a", to_thread_id: "thread-b", authorization_input_id: null, authorization_basis: "Hand export to B", operator: "agent:thread-b", request_key: "rk-2" },
            { id: "h-3", deliverable_ref: "deliv-done", version: 1, action: "complete", from_thread_id: "thread-a", to_thread_id: "thread-a", authorization_input_id: null, authorization_basis: "Completed", operator: "user", request_key: "rk-3" },
          ]);

          const assocs = raw.prepare("SELECT entity_kind, entity_id, deliverable_ref, deliverable_version FROM deliverable_associations ORDER BY entity_kind, entity_id").all();
          expect(assocs.map(r => ({ ...r }))).toEqual([
            { entity_kind: "delegation", entity_id: "del-old-1", deliverable_ref: "deliv-export", deliverable_version: 1 },
            { entity_kind: "input", entity_id: "inp-old-1", deliverable_ref: "deliv-export", deliverable_version: 1 },
          ]);

          // Unique indexes & PK on migrated data remain strictly enforced.
          expect(() => raw.exec(`INSERT INTO responsibility_handoffs
            (id, deliverable_ref, version, action, from_thread_id, to_thread_id, authorization_basis, operator, evidence_refs_json, request_key, payload_hash, created_at)
            VALUES ('h-dup-ver', 'deliv-export', 2, 'transfer', 'thread-b', 'thread-c', 'dup', 'user', '[]', 'rk-dup-ver', 'ph-dup', '${at}')`))
            .toThrow(/UNIQUE constraint/);
          expect(() => raw.exec(`INSERT INTO responsibility_handoffs
            (id, deliverable_ref, version, action, from_thread_id, to_thread_id, authorization_basis, operator, evidence_refs_json, request_key, payload_hash, created_at)
            VALUES ('h-dup-rk', 'deliv-export', 3, 'transfer', 'thread-b', 'thread-c', 'dup', 'user', '[]', 'rk-2', 'ph-dup', '${at}')`))
            .toThrow(/UNIQUE constraint/);
          expect(() => raw.exec(`INSERT INTO deliverable_associations
            (entity_kind, entity_id, deliverable_ref, deliverable_version, created_at)
            VALUES ('input', 'inp-old-1', 'deliv-export', 2, '${at}')`))
            .toThrow(/UNIQUE constraint|PRIMARY KEY/);

          const journal = raw.prepare("SELECT * FROM __drizzle_migrations ORDER BY id").all();
          if (boot === 0) firstJournal = journal;
          else expect(journal).toEqual(firstJournal);
        }).pipe(Effect.provide(makeHostStateDbLayer(dbPath, historicalFolder(dir)))),
      );
    }
    expect(readdirSync(dir).filter(entry => entry.startsWith("bypass-v15.sqlite.backup-"))).toHaveLength(0);
  });
});
