import { copyFileSync, existsSync, mkdtempSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { Context, Effect, Layer } from "effect";
import { openSqliteDatabaseScoped, type SqliteDb } from "./sqlite.ts";

export class HostStateDb extends Context.Service<HostStateDb, SqliteDb>()("HostStateDb") {}
const defaultFolder = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "../../drizzle/" : "../drizzle/", import.meta.url));

function archiveLegacyDatabase(path: string) {
  if (path === ":memory:" || !existsSync(path)) return;
  const db = new DatabaseSync(path);
  let archive: string;
  try {
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version === 1) return;
    if (version !== 0) throw new Error(`Unsupported host database version: ${version}`);
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table'").get()) return;
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'outbox_dispatches' AND type = 'table'").get())
      throw new Error("Unrecognized host database; refusing to replace it");
    db.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE");
    archive = mkdtempSync(path + ".backup-");
    for (const suffix of ["", "-wal", "-shm"]) {
      if (existsSync(path + suffix)) copyFileSync(path + suffix, join(archive, basename(path) + suffix));
    }
  } finally { db.close(); }
  for (const suffix of ["-shm", "-wal", ""]) {
    if (existsSync(path + suffix)) unlinkSync(path + suffix);
  }
}

export function makeHostStateDbLayer(dbPath: string, migrationsFolder = defaultFolder) {
  return Layer.effect(HostStateDb, Effect.sync(() => archiveLegacyDatabase(dbPath)).pipe(Effect.andThen(openSqliteDatabaseScoped({ dbPath, migrationsFolder }))));
}
