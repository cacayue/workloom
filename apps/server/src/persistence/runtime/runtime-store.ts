import { appendThreadEvent } from "./thread-events.ts";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import type { Run } from "@workloom/contracts";
import { and, eq } from "drizzle-orm";
import type { SendCommandStore } from "../../runtime/runtime-ports.ts";
import { RuntimeError } from "../../runtime/runtime-errors.ts";
import { matchReceipt } from "../../runtime/send-message.ts";
import { type SqliteDb, withWriteTx } from "../sqlite.ts";
import { readWorkspaceBinding } from "./workspace-store.ts";
import { readThreadSendBlock, threadSummary } from "./thread-read-store.ts";
import { commandReceipts, outboxDispatches, runs, threads } from "./schema.ts";

export function createSendCommandStore(db: SqliteDb): SendCommandStore {
  const lookup: SendCommandStore["lookup"] = ({ scope, commandId }) => {
    const row = db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, scope), eq(commandReceipts.commandId, commandId))).get();
    if (!row) return null;
    return { receipt: { scope, commandId, threadId: row.threadId, runId: row.runId, acceptedAt: row.createdAt }, payloadFingerprint: row.payloadHash };
  };
  return { lookup, accept: ({ command, payloadFingerprint, firstContext, checkedBinding, at }) => withWriteTx(db.$client, () => {
    const { scope, commandId, threadId, prompt } = command;
    const stored = lookup(command);
    if (stored) return matchReceipt(stored, threadId, payloadFingerprint);
    const thread = db.select().from(threads).where(eq(threads.id, threadId)).get();
    if (!thread) throw new RuntimeError("Thread:NotFound");
    const block = readThreadSendBlock(db, threadId);
    if (block) return block;

    if (checkedBinding && !isDeepStrictEqual(readWorkspaceBinding(db, {
      projectId: thread.projectId, worktreeId: thread.worktreeId,
    }), checkedBinding)) throw new RuntimeError("Runtime:ThreadBindingChanged");

    const woke = thread.settledAt !== null;
    const firstMessage = thread.title === null && !db.select({ id: runs.id }).from(runs).where(eq(runs.threadId, threadId)).get();
    const run: Run = { id: randomUUID(), status: "queued", threadId, firstContext, createdAt: at };
    const receipt = { scope, commandId, threadId, runId: run.id, acceptedAt: at };
    db.insert(runs).values({ id: run.id, status: run.status, threadId, firstContextJson: firstContext, createdAt: at }).run();
    db.insert(commandReceipts).values({ scope, commandId, threadId, runId: run.id, payloadHash: payloadFingerprint, createdAt: at }).run();
    db.insert(outboxDispatches).values({ runId: run.id, prompt, status: "pending", createdAt: at, updatedAt: at }).run();
    appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
    const title = firstMessage ? defaultTitle(prompt) : thread.title;
    const updated = db.update(threads).set({ title, settledAt: null, updatedAt: at }).where(eq(threads.id, threadId)).returning().get()!;
    if (firstMessage || woke) appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, updated) }, at);
    return { kind: "accepted" as const, receipt };
  }) };
}

function defaultTitle(prompt: string) {
  const line = prompt.split(/\r\n?|\n|\u2028|\u2029/).map(line => line.trim()).find(Boolean);
  return line ? [...line.replace(/\s+/g, " ")].slice(0, 80).join("").trimEnd() : "新对话";
}
