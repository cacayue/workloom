import type { DatabaseSync, StatementSync } from "node:sqlite";
import type { SqliteDb } from "../sqlite.ts";

// Only fixed SQL with bound values belongs in this connection-local cache.
const statements = new WeakMap<DatabaseSync, Map<string, StatementSync>>();

export function executionStatement(db: SqliteDb, text: string): StatementSync {
  const connection = db.$client;
  let cache = statements.get(connection);
  if (!cache) statements.set(connection, cache = new Map());
  let statement = cache.get(text);
  if (!statement) cache.set(text, statement = connection.prepare(text));
  return statement;
}
