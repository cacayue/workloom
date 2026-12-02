import { appendThreadEvent } from "./thread-events.ts";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { deriveThreadTitle, type CommandReceipt, type FirstExecutionContext, type Run, type SendCommandInput } from "@workloom/contracts";
import { and, eq } from "drizzle-orm";
import type { SendCommandStore } from "../../runtime/runtime-ports.ts";
import { RuntimeError } from "../../runtime/runtime-errors.ts";
import { matchReceipt } from "../../runtime/send-message.ts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { readWorkspaceBinding } from "./workspace-store.ts";
import { readThreadSendBlock, threadSummary } from "./thread-read-store.ts";
import { commandReceipts, outboxDispatches, runs, threads } from "./schema.ts";

export function queueRun(db: SqliteDb, { scope, commandId, threadId, prompt }: Pick<SendCommandInput, "scope" | "commandId" | "threadId" | "prompt">, firstContext: FirstExecutionContext, payloadHash: string, at: string, restartContinuationOfRunId?: string) {
  const run = { ...(restartContinuationOfRunId !== undefined && { restartContinuationOfRunId }), id: randomUUID(), status: "queued", threadId, firstContext, createdAt: at } satisfies Run;
  const receipt = { scope, commandId, threadId, runId: run.id, acceptedAt: at } satisfies CommandReceipt;
  db.insert(runs).values({ restartContinuationOfRunId: restartContinuationOfRunId ?? null, id: run.id, status: run.status, threadId, firstContextJson: firstContext, createdAt: at }).run();
  db.insert(commandReceipts).values({ scope, commandId, threadId, runId: run.id, payloadHash, createdAt: at }).run();
  db.insert(outboxDispatches).values({ runId: run.id, prompt, status: "pending", createdAt: at, updatedAt: at }).run();
  return { run, receipt };
}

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
  return {
    lookup,
    replayLaunch: (key, fingerprint) => withReadTx(db.$client, () => readLaunch(key, fingerprint)),
    acceptLaunch: ({ command, payloadFingerprint, firstContext, checkedBinding, at }) => withWriteTx(db.$client, () => {
      const existing = readLaunch(command, payloadFingerprint);
      if (existing) return existing;
      const { threadId, binding, prompt } = command;
      if (findThread(threadId)) throw new RuntimeError("Thread:AlreadyExists");
      if (!isDeepStrictEqual(readWorkspaceBinding(db, binding), checkedBinding)) throw new RuntimeError("Runtime:WorktreeUnavailable");

      const row = { id: threadId, ...binding, title: deriveThreadTitle(prompt), settledAt: null, createdAt: at, updatedAt: at };
      db.insert(threads).values(row).run();
      const { run, receipt } = queueRun(db, command, firstContext, payloadFingerprint, at);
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

      const { run, receipt } = queueRun(db, command, firstContext, payloadFingerprint, at);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      const updated = db.update(threads).set({ settledAt: null, updatedAt: at }).where(eq(threads.id, threadId)).returning().get()!;
      if (thread.settledAt !== null) appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, updated) }, at);
      return { kind: "accepted", receipt } as const;
    }),
  };
}
