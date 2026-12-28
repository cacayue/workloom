import { randomUUID } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { type SqliteDb, type WriteTxDb, withWriteTx } from "../sqlite.ts";
import { conversationArchiveIdentity, conversationDeletions, conversationImportBlocks, threads } from "./schema.ts";

// Kept outside the database backup. Only opaque identities and deletion times survive.
const evidence = z.strictObject({
  storeId: z.uuid(),
  deleted: z.array(z.strictObject({ threadId: z.string().min(1), at: z.iso.datetime({ offset: true }) })),
  blockedImports: z.array(z.string().min(1)),
});
const files = new WeakMap<DatabaseSync, string>();

function writeEvidence(file: string, data: z.infer<typeof evidence>) {
  const temporary = file + "." + randomUUID();
  const fd = openSync(temporary, "wx", 0o600);
  try {
    writeFileSync(fd, JSON.stringify(data));
    fsyncSync(fd);
  } finally { closeSync(fd); }
  renameSync(temporary, file);
  const dir = openSync(join(file, ".."), "r");
  try { fsyncSync(dir); } finally { closeSync(dir); }
}

function readEvidence(file: string) {
  try { return evidence.parse(JSON.parse(readFileSync(file, "utf8"))); }
  catch { throw new Error("Conversation archive isolated: no valid independent deletion evidence"); }
}

/** A restored copy must match this installation. Reapply removals before dispatch and before opening HTTP. */
export function openDeletionEvidence(db: SqliteDb, baseDir: string) {
  const file = join(baseDir, "conversation-deletions.json");
  withWriteTx(db, tx => {
    const identity = tx.select().from(conversationArchiveIdentity).get();
    if (!identity) {
      if (existsSync(file)) throw new Error("Conversation archive isolated: unrecognized database lineage");
      mkdirSync(baseDir, { recursive: true, mode: 0o700 });
      const storeId = randomUUID();
      tx.insert(conversationArchiveIdentity).values({ id: 1, storeId }).run();
      const deleted = tx.select({ threadId: conversationDeletions.threadId, at: conversationDeletions.at })
        .from(conversationDeletions).all();
      const blockedImports = tx.select().from(conversationImportBlocks).all().map(row => row.key);
      writeEvidence(file, { storeId, deleted, blockedImports });
      return;
    }
    const trusted = readEvidence(file);
    if (identity.storeId !== trusted.storeId) throw new Error("Conversation archive isolated: mismatched deletion evidence");
    const stale = new Set(trusted.deleted.map(row => row.threadId));
    for (const { threadId } of tx.select().from(conversationDeletions).all()) {
      if (!stale.has(threadId)) throw new Error("Conversation archive isolated: stale deletion evidence");
    }
    const blocks = new Set(trusted.blockedImports);
    for (const { key } of tx.select().from(conversationImportBlocks).all()) {
      if (!blocks.has(key)) throw new Error("Conversation archive isolated: stale import refusal evidence");
    }
    for (const row of trusted.deleted) {
      const restored = tx.select({ id: threads.id }).from(threads).where(eq(threads.id, row.threadId)).get();
      if (restored) tx.update(threads).set({ archivedAt: row.at }).where(eq(threads.id, row.threadId)).run();
      tx.insert(conversationDeletions).values({ ...row, state: restored ? "cleaning" : "deleted" })
        .onConflictDoNothing().run();
    }
    for (const key of trusted.blockedImports) tx.insert(conversationImportBlocks).values({ key }).onConflictDoNothing().run();
  });
  files.set(db.$client, file);
}

/** Flush the refusal before SQLite commits. A crash can leave extra refusals, never a visible deleted archive. */
export function rememberDeletion(tx: WriteTxDb, ids: readonly string[]) {
  const file = files.get(tx.$client);
  if (!file) return;
  const trusted = readEvidence(file);
  if (tx.select().from(conversationArchiveIdentity).get()?.storeId !== trusted.storeId)
    throw new Error("Conversation archive isolated: mismatched deletion evidence");
  const union = new Map(trusted.deleted.map(row => [row.threadId, row.at]));
  for (const { threadId, at } of tx.select().from(conversationDeletions).where(inArray(conversationDeletions.threadId, ids)).all())
    union.set(threadId, at);
  const blockedImports = new Set(trusted.blockedImports);
  for (const { key } of tx.select().from(conversationImportBlocks).all()) blockedImports.add(key);
  writeEvidence(file, { storeId: trusted.storeId, deleted: [...union].map(([threadId, at]) => ({ threadId, at })),
    blockedImports: [...blockedImports] });
}
