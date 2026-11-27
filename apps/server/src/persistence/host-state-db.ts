import { fileURLToPath } from "node:url";
import { Context, Layer } from "effect";
import { openSqliteDatabaseScoped, type SqliteDb } from "./sqlite.ts";

export class HostStateDb extends Context.Service<HostStateDb, SqliteDb>()("HostStateDb") {}
const defaultFolder = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "../../drizzle/" : "../drizzle/", import.meta.url));

export function makeHostStateDbLayer(dbPath: string, migrationsFolder = defaultFolder) {
  return Layer.effect(HostStateDb, openSqliteDatabaseScoped({ dbPath, migrationsFolder }));
}
