import { eq, max } from "drizzle-orm";
import type { SqliteDb } from "../sqlite.ts";
import { boardAccessCursors, boardRevisions } from "./schema.ts";

// Only the latest access change matters: earlier readers must refresh member-dependent projections.
export function boardCursor(db: SqliteDb, rootId: string) {
  const access = db.select({ cursor: boardAccessCursors.cursor }).from(boardAccessCursors)
    .where(eq(boardAccessCursors.rootId, rootId)).get()?.cursor ?? 0;
  const revision = db.select({ cursor: max(boardRevisions.cursor) }).from(boardRevisions)
    .where(eq(boardRevisions.rootId, rootId)).get()?.cursor ?? 0;
  return { cursor: Math.max(access, revision), access };
}
