import { databaseMeasurements, type HostMeasurement } from "./host-measurement.ts";
import { copyFileSync, existsSync, mkdtempSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { Context, Effect, Layer } from "effect";
import { openSqliteDatabaseScoped, type SqliteDb } from "./sqlite.ts";
import { openDeletionEvidence } from "./runtime/deletion-evidence.ts";
import { hostResources } from "../shared/runtime-paths.ts";

export class HostStateDb extends Context.Service<HostStateDb, SqliteDb>()("HostStateDb") {}
const defaultFolder = fileURLToPath(new URL("drizzle/", hostResources));
export const HOST_STATE_BASELINE_USER_VERSION = 17;

/**
 * Archive pre-baseline test databases before Drizzle opens and recreates the clean M1.4 baseline.
 *
 * Archive path: sibling temp directory `${dbPath}.backup-<random>/` containing `basename(dbPath)`
 * and any `-wal` / `-shm` sidecars.
 *
 * Boundaries:
 * - `:memory:`, non-existent files, empty databases, and databases at v2 or later supported versions
 *   are left untouched.
 * - Only pre-M1.4 databases (`user_version = 0` with `outbox_dispatches`) or pre-consolidation M1.4 dev
 *   databases (`user_version = 1` with `thread_inputs`) are archived and unlinked for rebuild.
 * - Unrecognized tables or unsupported versions throw without deleting or modifying any file.
 * - Original files are unlinked only after all copies under `EXCLUSIVE` lock succeed.
 */
function archiveLegacyDatabase(path: string) {
  if (path === ":memory:" || !existsSync(path)) return;
  const db = new DatabaseSync(path);
  let archive: string | undefined;
  try {
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (typeof version === "number" && version >= 2 && version <= HOST_STATE_BASELINE_USER_VERSION) return;
    if (version !== 0 && version !== 1) throw new Error(`Unsupported host database version: ${version}`);
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table'").get()) return;
    const expectedTable = version === 0 ? "outbox_dispatches" : "thread_inputs";
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = ? AND type = 'table'").get(expectedTable)) {
      throw new Error("Unrecognized host database; refusing to replace it");
    }
    db.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE");
    archive = mkdtempSync(path + ".backup-");
    for (const suffix of ["", "-wal", "-shm"]) {
      if (existsSync(path + suffix)) copyFileSync(path + suffix, join(archive, basename(path) + suffix));
    }
    if (!existsSync(join(archive, basename(path)))) {
      throw new Error("Failed to archive legacy host database before replacement");
    }
  } finally { db.close(); }
  for (const suffix of ["-shm", "-wal", ""]) {
    if (existsSync(path + suffix)) unlinkSync(path + suffix);
  }
}

export function makeHostStateDbLayer(dbPath: string, migrationsFolder = defaultFolder, measurement?: HostMeasurement, baseDir?: string, permissionMigrationDrivers?: ReadonlyMap<string, string>) {
  return Layer.effect(HostStateDb, Effect.gen(function* () {
    archiveLegacyDatabase(dbPath);
    const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder,
      ...(permissionMigrationDrivers && { permissionMigrationDrivers }) });
    if (baseDir && dbPath !== ":memory:") openDeletionEvidence(db, baseDir);
    if (measurement) databaseMeasurements.set(db.$client, measurement);
    return db;
  }));
}
