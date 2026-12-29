import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { Effect } from "effect";
import { makeHostStateDbLayer, HostStateDb, HOST_STATE_BASELINE_USER_VERSION } from "../src/persistence/host-state-db.ts";
import type { SqliteDb } from "../src/persistence/sqlite.ts";

const migrations = resolve("apps/server/drizzle");
const baseline = "20261202210237_inbox_baseline";
mkdirSync(".local", { recursive: true });
const dir = mkdtempSync(resolve(".local/sqlite-replay-"));
const historical = join(dir, "historical");
const dbPath = join(dir, "replay.sqlite");

for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
  process.on(sig, () => {
    rmSync(dir, { recursive: true, force: true });
    process.exit(code);
  });
}

function boot<T>(path: string, folder: string, inspect: (db: SqliteDb["$client"]) => T) {
  return Effect.runPromise(Effect.map(HostStateDb, db => inspect(db.$client)).pipe(
    Effect.provide(makeHostStateDbLayer(path, folder))));
}

try {
  cpSync(join(migrations, baseline), join(historical, baseline), { recursive: true });
  const old = join(dir, "baseline.sqlite");
  await boot(old, historical, db => {
    assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, 2);
    db.exec(`INSERT INTO projects(id,name,workspace_root,status) VALUES ('p','Sample','/sample','active');
      INSERT INTO threads(id,project_id,title,created_at,updated_at) VALUES ('t','p','Archived fixture','2026-12-01','2026-12-01');
      INSERT INTO thread_inputs(id,thread_id,source_kind,delivery_mode,status,created_at,updated_at,position,prompt,attachments_json)
      VALUES ('i','t','user','auto','queued','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z',0,'hello','[]')`);
  });
  cpSync(old, dbPath);
  async function replay() {
    return boot(dbPath, migrations, db => {
      assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, HOST_STATE_BASELINE_USER_VERSION);
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
      const row = db.prepare(`SELECT p.name,t.archived_at,t.worktree_id,i.prompt,i.target_run_id,e.seq,json_extract(e.payload_json,'$.input.id') AS input
        FROM projects p JOIN threads t ON t.project_id=p.id JOIN thread_inputs i ON i.thread_id=t.id
        JOIN thread_events e ON e.thread_id=t.id WHERE p.id='p' AND t.id='t' AND i.id='i'`).all();
      assert.deepEqual(row.map(r => ({ ...r })), [{ name: "Sample", archived_at: null, worktree_id: null, prompt: "hello", target_run_id: null, seq: 1, input: "i" }]);
      const journal = db.prepare("SELECT * FROM __drizzle_migrations ORDER BY id").all();
      assert.equal(journal.length, readdirSync(migrations, { withFileTypes: true }).filter(d => d.isDirectory()).length);
      return journal;
    });
  }
  const journal = await replay();
  assert.deepEqual(await replay(), journal);
  console.log(`SQLite v2 → v${HOST_STATE_BASELINE_USER_VERSION}: ${journal.length} migrations; project/thread/input/event preserved; 0 FK violations; restart unchanged.`);
  rmSync(dir, { recursive: true });
} catch (error) {
  console.error("SQLite replay retained at", dir);
  throw error;
}
