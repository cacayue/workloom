import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-sqlite";
import { migrate } from "drizzle-orm/node-sqlite/migrator";
import * as Effect from "effect/Effect";
export function withTransaction<T>(db: DatabaseSync, fn: () => T & (T extends PromiseLike<unknown> ? never : unknown)): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    if (result != null && typeof Reflect.get(Object(result), "then") === "function") {
      throw new TypeError("SQLite write transactions require a synchronous callback");
    }
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function initialize<T>(dbPath: string, setup: (db: DatabaseSync) => T): T {
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  try {
    if (dbPath !== ":memory:" && db.prepare("PRAGMA journal_mode = WAL").get()?.journal_mode !== "wal") {
      throw new Error("SQLite WAL mode unavailable");
    }
    db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
    if (db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1 ||
        db.prepare("PRAGMA busy_timeout").get()?.timeout !== 5000) {
      throw new Error("SQLite connection settings unavailable");
    }
    return setup(db);
  } catch (error) {
    db.close();
    throw error;
  }
}

const migrationsFolder = fileURLToPath(new URL(
  import.meta.url.endsWith(".ts") ? "../../drizzle/" : "../drizzle/", import.meta.url,
));

export function openRuntimeDatabase(dbPath: string, folder = migrationsFolder) {
  return initialize(dbPath, (client) => {
    const db = drizzle({ client });
    migrate(db, { migrationsFolder: folder });
    return db;
  });
}

export function openRuntimeDatabaseScoped(dbPath: string, folder?: string) {
  return Effect.acquireRelease(
    Effect.sync(() => openRuntimeDatabase(dbPath, folder)),
    db => Effect.sync(() => db.$client.close()),
  );
}
