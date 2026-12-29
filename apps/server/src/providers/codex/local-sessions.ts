import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";

// The index supplies candidates only. thread/read must independently confirm cwd before import.
export function codexLocalSessions(home: string, cwd: string) {
  const file = join(home, "state_5.sqlite");
  if (!existsSync(file)) return [];
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare("SELECT id, title, updated_at FROM threads WHERE cwd = ? AND archived = 0 ORDER BY updated_at DESC")
      .all(cwd).flatMap(row => {
        if (typeof row.id !== "string" || !row.id || typeof row.updated_at !== "number") return [];
        return [{ providerThreadId: row.id, title: String(row.title || row.id).slice(0, 160),
          updatedAt: new Date(row.updated_at * 1000).toISOString() }];
      });
  } finally { db.close(); }
}
