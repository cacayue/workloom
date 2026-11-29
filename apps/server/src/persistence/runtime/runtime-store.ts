import { appendThreadEvent } from "./thread-events.ts";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import type { CommandReceipt, FirstExecutionContext, Run, SendCommandInput } from "@workloom/contracts";
import { and, eq } from "drizzle-orm";
import type { SendCommandStore } from "../../runtime/runtime-ports.ts";
import { RuntimeError } from "../../runtime/runtime-errors.ts";
import { matchReceipt } from "../../runtime/send-message.ts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { readWorkspaceBinding } from "./workspace-store.ts";
import { readThreadSendBlock, threadSummary } from "./thread-read-store.ts";
import { commandReceipts, outboxDispatches, runs, threads } from "./schema.ts";

export function createSendCommandStore(db: SqliteDb): SendCommandStore {
  const lookup: SendCommandStore["lookup"] = ({ scope, commandId }) => {
    const row = db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, scope), eq(commandReceipts.commandId, commandId))).get();
    if (!row) return null;
    return { receipt: { scope, commandId, threadId: row.threadId, runId: row.runId, acceptedAt: row.createdAt }, payloadFingerprint: row.payloadHash };
  };
  const findThread = (id: string) => db.select().from(threads).where(eq(threads.id, id)).get();
  const readLaunch: SendCommandStore["replayLaunch"] = (key, fingerprint) => {
    const stored = lookup(key);
    if (!stored) return null;
    const result = matchReceipt(stored, key.threadId, fingerprint);
    if (result.kind !== "accepted") return { kind: "commandConflict" };
    const row = findThread(key.threadId);
    if (!row) throw new RuntimeError("Thread:NotFound");
    return { ...result, thread: threadSummary(db, row) };
  };
  function queue({ scope, commandId, threadId, prompt }: SendCommandInput, firstContext: FirstExecutionContext, payloadHash: string, at: string) {
    const run = { id: randomUUID(), status: "queued", threadId, firstContext, createdAt: at } satisfies Run;
    const receipt = { scope, commandId, threadId, runId: run.id, acceptedAt: at } satisfies CommandReceipt;
    db.insert(runs).values({ id: run.id, status: run.status, threadId, firstContextJson: firstContext, createdAt: at }).run();
    db.insert(commandReceipts).values({ scope, commandId, threadId, runId: run.id, payloadHash, createdAt: at }).run();
    db.insert(outboxDispatches).values({ runId: run.id, prompt, status: "pending", createdAt: at, updatedAt: at }).run();
    return { run, receipt };
  }
  return {
    lookup,
    replayLaunch: (key, fingerprint) => withReadTx(db.$client, () => readLaunch(key, fingerprint)),
    acceptLaunch: ({ command, payloadFingerprint, firstContext, checkedBinding, at }) => withWriteTx(db.$client, () => {
      const existing = readLaunch(command, payloadFingerprint);
      if (existing) return existing;
      const { threadId, binding, prompt } = command;
      if (findThread(threadId)) throw new RuntimeError("Thread:AlreadyExists");
      if (!isDeepStrictEqual(readWorkspaceBinding(db, binding), checkedBinding)) throw new RuntimeError("Runtime:WorktreeUnavailable");

      const row = { id: threadId, ...binding, title: defaultTitle(prompt), settledAt: null, createdAt: at, updatedAt: at };
      db.insert(threads).values(row).run();
      const { run, receipt } = queue(command, firstContext, payloadFingerprint, at);
      const thread = threadSummary(db, row);
      appendThreadEvent(db, threadId, { kind: "threadUpdated", thread }, at);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      return { kind: "accepted", receipt, thread } as const;
    }),
    accept: ({ command, payloadFingerprint, firstContext, checkedBinding, at }) => withWriteTx(db.$client, () => {
      const { threadId } = command;
      const stored = lookup(command);
      if (stored) return matchReceipt(stored, threadId, payloadFingerprint);
      const thread = findThread(threadId);
      if (!thread) throw new RuntimeError("Thread:NotFound");
      const block = readThreadSendBlock(db, threadId);
      if (block) return block;

      if (checkedBinding && !isDeepStrictEqual(readWorkspaceBinding(db, thread.projectId === null
        ? { projectId: null, worktreeId: null }
        : { projectId: thread.projectId, worktreeId: thread.worktreeId }), checkedBinding)) {
        throw new RuntimeError("Runtime:ThreadBindingChanged");
      }

      const { run, receipt } = queue(command, firstContext, payloadFingerprint, at);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      const updated = db.update(threads).set({ settledAt: null, updatedAt: at }).where(eq(threads.id, threadId)).returning().get()!;
      if (thread.settledAt !== null) appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, updated) }, at);
      return { kind: "accepted", receipt } as const;
    }),
  };
}

function defaultTitle(prompt: string) {
  const line = prompt.split(/\r\n?|\n|\u2028|\u2029/).map(line => line.trim()).find(Boolean);
  return line ? [...line.replace(/\s+/g, " ")].slice(0, 80).join("").trimEnd() : "新对话";
}
