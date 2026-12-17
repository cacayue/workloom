import {
  promptFragmentsSchema,
  threadChangeSchema,
  toExecutionMentionRef,
  validatePromptFragmentsConsistency,
  type ExecutionMentionMarkerEntry,
} from "@workloom/contracts";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/node-sqlite";
import { migrate } from "drizzle-orm/node-sqlite/migrator";
import * as Effect from "effect/Effect";

const commits = new WeakMap<DatabaseSync, Set<() => void>>();
export function onWriteCommit(db: DatabaseSync, notify: () => void) {
  const listeners = commits.get(db) ?? new Set();
  commits.set(db, listeners);
  listeners.add(notify);
  return () => listeners.delete(notify);
}

function transaction(mode: "IMMEDIATE" | "DEFERRED") {
  return function <T>(db: DatabaseSync, fn: () => T & (T extends PromiseLike<unknown> ? never : unknown)): T {
    db.exec(`BEGIN ${mode}`);
    let result: T;
    try {
      result = fn();
      if (result != null && typeof Reflect.get(Object(result), "then") === "function") {
        throw new TypeError("SQLite transactions require a synchronous callback");
      }
      db.exec("COMMIT");
    } catch (error) {
      try { if (db.isTransaction) db.exec("ROLLBACK"); }
      catch (rollbackError) { console.error("SQLite rollback failed", rollbackError); }
      throw error;
    }
    if (mode === "IMMEDIATE") for (const notify of commits.get(db) ?? []) {
      try { notify(); } catch (error) { console.error("Thread commit notification failed", error); }
    }
    return result;
  };
}

const writeTransaction = transaction("IMMEDIATE");
declare const writeTransactionBrand: unique symbol;
export type WriteTxDb = SqliteDb & { readonly [writeTransactionBrand]: true };
export function withWriteTx<T>(db: SqliteDb, fn: (tx: WriteTxDb) => T & (T extends PromiseLike<unknown> ? never : unknown)): T {
  return writeTransaction<T>(db.$client, () => fn(db as WriteTxDb));
}
export const withReadTx = transaction("DEFERRED");
export interface SqliteDatabaseOptions {
  dbPath: string;
  migrationsFolder: string;
  busyTimeoutMs?: number;
}

function openSqliteDatabase({ dbPath, migrationsFolder, busyTimeoutMs = 5000 }: SqliteDatabaseOptions) {
  if (!Number.isInteger(busyTimeoutMs) || busyTimeoutMs < 0 || busyTimeoutMs > 2147483647) throw new RangeError("Invalid SQLite busy timeout");
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  try {
    if (dbPath !== ":memory:" && db.prepare("PRAGMA journal_mode = WAL").get()?.journal_mode !== "wal") {
      throw new Error("SQLite WAL mode unavailable");
    }
    // Drizzle wraps SQL migrations in a transaction where PRAGMA foreign_keys = OFF is a no-op;
    // keep foreign_keys OFF during table-rebuilding migrations, then re-enable and verify integrity.
    db.exec(`PRAGMA foreign_keys = OFF; PRAGMA busy_timeout = ${busyTimeoutMs}; PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY`);
    if (db.prepare("PRAGMA busy_timeout").get()?.timeout !== busyTimeoutMs ||
        db.prepare("PRAGMA synchronous").get()?.synchronous !== 1 ||
        db.prepare("PRAGMA temp_store").get()?.temp_store !== 2) {
      throw new Error("SQLite connection settings unavailable");
    }
    db.function("input_updated_payload", { deterministic: true }, (id, status, position, deliveryMode, targetRunId, updatedAt) =>
      JSON.stringify(threadChangeSchema.parse({ kind: "inputUpdated", input: { id, status, position, deliveryMode, targetRunId, updatedAt } })));
    db.function("validate_prompt_fragments_json", { deterministic: true }, (prompt, fragmentsJson, referencesJson, mentionsJson) => {
      if (typeof prompt !== "string" || typeof fragmentsJson !== "string") return null;
      try {
        const parsedFragments = promptFragmentsSchema.safeParse(JSON.parse(fragmentsJson));
        if (!parsedFragments.success || !parsedFragments.data.length) return null;
        const references = typeof referencesJson === "string"
          ? (JSON.parse(referencesJson) as readonly { readonly threadId: string }[])
          : [];
        const mentions = typeof mentionsJson === "string"
          ? (JSON.parse(mentionsJson) as readonly ExecutionMentionMarkerEntry[]).map(toExecutionMentionRef)
          : [];
        return validatePromptFragmentsConsistency({
          prompt,
          promptFragments: parsedFragments.data,
          references,
          executionMentions: mentions,
          checkReferences: true,
          checkExecutionMentions: true,
        }) === null
          ? fragmentsJson
          : null;
      } catch {
        return null;
      }
    });
    const database = drizzle({ client: db });
    migrate(database, { migrationsFolder });
    if (Number(db.prepare("PRAGMA user_version").get()?.user_version ?? 0) >= 15) {
      db.exec(`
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
    }
    db.exec("PRAGMA foreign_keys = ON");
    if (db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1) {
      throw new Error("SQLite connection settings unavailable");
    }
    const fkViolations = db.prepare("PRAGMA foreign_key_check").all();
    if (fkViolations.length > 0) {
      throw new Error(`SQLite foreign_key_check failed after migration (${fkViolations.length} violations)`);
    }
    return database;
  } catch (error) {
    db.close();
    throw error;
  }
}

export type SqliteDb = ReturnType<typeof openSqliteDatabase>;

export function openSqliteDatabaseScoped(options: SqliteDatabaseOptions) {
  return Effect.acquireRelease(
    Effect.sync(() => openSqliteDatabase(options)),
    db => Effect.sync(() => db.$client.close()),
  );
}
