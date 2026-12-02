import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it } from "vitest";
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
