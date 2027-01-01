import { databaseMeasurements, type HostMeasurement } from "./host-measurement.ts";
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

type WritePhase = Parameters<HostMeasurement["committed"]>[4];

function transaction(mode: "IMMEDIATE" | "DEFERRED") {
  return function <T>(db: DatabaseSync, fn: () => T & (T extends PromiseLike<unknown> ? never : unknown), phase?: WritePhase): T {
    const observer = mode === "IMMEDIATE" ? databaseMeasurements.get(db) : undefined;
    const from = observer ? performance.now() : 0;
    db.exec(`BEGIN ${mode}`);
    const acquired = observer ? performance.now() : 0;
    let committing = 0;
    let result: T;
    try {
      result = fn();
      if (result != null && typeof Reflect.get(Object(result), "then") === "function") {
        throw new TypeError("SQLite transactions require a synchronous callback");
      }
      if (observer) committing = performance.now();
      db.exec("COMMIT");
    } catch (error) {
      try { if (db.isTransaction) db.exec("ROLLBACK"); }
      catch (rollbackError) { console.error("SQLite rollback failed", rollbackError); }
      throw error;
    }
    if (observer) observer.committed(from, acquired, committing, performance.now(), phase);
    if (mode === "IMMEDIATE") for (const notify of commits.get(db) ?? []) {
      try { notify(); } catch (error) { console.error("Thread commit notification failed", error); }
    }
    return result;
  };
}

const writeTransaction = transaction("IMMEDIATE");
class PermissionMigrationIdentityError extends Error {}
declare const writeTransactionBrand: unique symbol;
export type WriteTxDb = SqliteDb & { readonly [writeTransactionBrand]: true };
export function withWriteTx<T>(db: SqliteDb, fn: (tx: WriteTxDb) => T & (T extends PromiseLike<unknown> ? never : unknown), phase?: WritePhase): T {
  return writeTransaction<T>(db.$client, () => fn(db as WriteTxDb), phase);
}
export const withReadTx = transaction("DEFERRED");
export interface SqliteDatabaseOptions {
  dbPath: string;
  migrationsFolder: string;
  busyTimeoutMs?: number;
  permissionMigrationDrivers?: ReadonlyMap<string, string>;
}

function openSqliteDatabase({ dbPath, migrationsFolder, busyTimeoutMs = 5000, permissionMigrationDrivers }: SqliteDatabaseOptions) {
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
    db.function("permission_migration_driver", { deterministic: true }, (instanceId, kind, id, observedDriver, executable) => {
      const driver = typeof instanceId === "string" ? permissionMigrationDrivers?.get(instanceId) : undefined;
      if ((driver !== "antigravity" && driver !== "codex" && driver !== "pi") ||
          (observedDriver !== null && observedDriver !== driver)) {
        if (!executable) return null;
        throw new PermissionMigrationIdentityError(`权限迁移无法确认 ${kind} ${id} 所属实例 ${instanceId ?? "（缺失）"} 的原驱动；请先核对原实例或重新选择。`);
      }
      return driver;
    });
    const database = drizzle({ client: db });
    try {
      migrate(database, { migrationsFolder });
    } catch (error) {
      if (error instanceof Error && error.cause instanceof PermissionMigrationIdentityError) throw error.cause;
      throw error;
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
