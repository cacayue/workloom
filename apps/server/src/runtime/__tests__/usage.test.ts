import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Queue } from "effect";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHostProgram } from "../../host-program.ts";
import { HOST_STATE_BASELINE_USER_VERSION } from "../../persistence/host-state-db.ts";
import { openSqliteDatabaseScoped } from "../../persistence/sqlite.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { fakeProvider } from "./fake-provider.testkit.ts";
import { post, readFrames } from "./host-harness.testkit.ts";

it.live("upgrades v5, refreshes one provider, and reads the latest attempt usage via HTTP and SQLite", () =>
  Effect.gen(function* () {
    const root = mkdtempSync(join(tmpdir(), "workloom-usage-"));
    yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(root, { recursive: true, force: true })));
    const paths = runtimePaths({ WORKLOOM_HOME: root }, root);
    const migrationsFolder = join(root, "v5");
    cpSync(join(import.meta.dirname, "../../../drizzle"), migrationsFolder, { recursive: true,
      filter: path => (basename(path).match(/^(\d{14})_/)?.[1] ?? "") <= "20261212083851" });
    const version = (db: DatabaseSync) => db.prepare("PRAGMA user_version").get()?.user_version;
    yield* Effect.scoped(Effect.gen(function* () {
      const db = yield* openSqliteDatabaseScoped({ dbPath: paths.dbPath, migrationsFolder });
      expect(version(db.$client)).toBe(5);
    }));
    const provider = fakeProvider();
    const { url } = yield* createHostProgram(paths, 0, [provider.driver]);
    expect(yield* Effect.promise(() => post(url, "/api/providers/refresh-instance", { instanceId: "codex" })))
      .toMatchObject({ drivers: [{ driverKind: "codex" }], providers: [{ instanceId: "codex" }] });
    yield* Effect.promise(() => post(url, "/api/threads/launch", { threadId: "t", commandId: "a",
      binding: { projectId: null, worktreeId: null }, selection: { instanceId: "codex", model: "test" }, prompt: "hi" }));
    const turn = yield* Queue.take(provider.started);
    const abort = new AbortController();
    yield* Effect.addFinalizer(() => Effect.sync(() => abort.abort()));
    const get = (path: string) => Effect.promise(() => fetch(url + path).then(r => r.json()));
    const cursor = (yield* get("/api/threads/t")).throughSeq;
    const next = yield* Effect.promise(() => readFrames(url + "/api/threads/t/stream?afterSeq=" + cursor, abort.signal));
    yield* Deferred.succeed(provider.gate, undefined);
    const ref = { ...turn, providerSessionId: "session", providerTurnId: "turn-" + turn.runId, at: new Date().toISOString() };
    for (const outputTokens of [1, 4]) yield* Queue.offer(provider.events, { ...ref, type: "turn.usage",
      usage: { status: "partial", inputTokens: 10, cachedReadTokens: 2, outputTokens, cacheIncludedInInput: true,
        costUsd: null, costSource: "unknown", updatedAt: ref.at } });
    yield* Queue.offer(provider.events, { ...ref, type: "turn.terminal", status: "completed" });
    while ((yield* Effect.promise(next)).type !== "live.terminal") { /* wait for commit */ }
    expect(yield* get("/api/usage")).toMatchObject({ totals: { attemptCount: 1, totalTokens: 14, costUsd: null },
      byRun: [{ threadId: "t", usage: { totalTokens: 14 } }],
      byModel: [{ instanceId: "codex", driver: "codex", model: "test", usage: { attemptCount: 1, totalTokens: 14 } }],
      byDay: [{ totals: { costUsd: null, totalTokens: 14 }, byProvider: [{ instanceId: "codex", usage: { totalTokens: 14 } }] }] });
    expect(yield* get("/api/usage?range=24h&instanceId=codex")).toMatchObject({ totals: { totalTokens: 14 } });
    expect(yield* get("/api/usage?range=all&instanceId=other")).toMatchObject({
      byDay: [], byModel: [], byProvider: [], providerLimits: [], byRun: [],
    });
    expect(yield* get("/api/usage?threadId=other")).toMatchObject({ totals: { attemptCount: 0 } });
    const db = new DatabaseSync(paths.dbPath);
    try {
      expect(version(db)).toBe(HOST_STATE_BASELINE_USER_VERSION);
      expect(db.prepare("SELECT json_extract(usage_json, '$.outputTokens') AS tokens FROM attempts").get()).toEqual({ tokens: 4 });
      db.prepare("UPDATE runs SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 48 * 3600000).toISOString(), turn.runId);
      expect(yield* get("/api/usage?range=24h")).toMatchObject({ byDay: [], byModel: [], byRun: [], providerLimits: [{ instanceId: "codex" }] });
      expect(yield* get("/api/usage?range=7d")).toMatchObject({ totals: { totalTokens: 14 } });
    } finally { db.close(); }
  }));
