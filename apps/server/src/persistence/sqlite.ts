import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/node-sqlite";
import { migrate } from "drizzle-orm/node-sqlite/migrator";
import * as Effect from "effect/Effect";

function transaction(mode: "IMMEDIATE" | "DEFERRED") {
  return function <T>(db: DatabaseSync, fn: () => T & (T extends PromiseLike<unknown> ? never : unknown)): T {
    db.exec(`BEGIN ${mode}`);
    try {
      const result = fn();
      if (result != null && typeof Reflect.get(Object(result), "then") === "function") {
        throw new TypeError("SQLite transactions require a synchronous callback");
      }
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
}

export const withWriteTx = transaction("IMMEDIATE");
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
    db.exec(`PRAGMA foreign_keys = ON; PRAGMA busy_timeout = ${busyTimeoutMs}; PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY`);
    if (db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1 ||
        db.prepare("PRAGMA busy_timeout").get()?.timeout !== busyTimeoutMs ||
        db.prepare("PRAGMA synchronous").get()?.synchronous !== 1 ||
        db.prepare("PRAGMA temp_store").get()?.temp_store !== 2) {
      throw new Error("SQLite connection settings unavailable");
    }
    const database = drizzle({ client: db });
    migrate(database, { migrationsFolder });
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
