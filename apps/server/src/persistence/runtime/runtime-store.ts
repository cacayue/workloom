import { recordFollowUp } from "./delegation-store.ts";
import { checkReferences } from "./thread-reference.ts";
import { pendingQueuedInput } from "./queue-store.ts";
import { appendThreadEvent, invalidateBoard } from "./thread-events.ts";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { deriveThreadTitle, normalizeDeliveryMode, type CommandReceipt, type ExecutionMentionMarkerEntry, type FirstExecutionContext, type Run, type SendCommandInput } from "@workloom/contracts";
import { and, eq, isNotNull, notExists, max } from "drizzle-orm";
import type { ResolvedExecutionMetadata, SendCommandStore } from "../../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { matchReceipt } from "../../shared/send-receipt.ts";
import { type SqliteDb, type WriteTxDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { managedChild, normalizeThreadBinding, readWorkspaceBinding } from "./workspace-store.ts";
import { publishThreadState, readActiveRun, threadSummary } from "./thread-read-store.ts";
import { attempts, commandReceipts, threadInputs, runs, threads } from "./schema.ts";

function queueRun(db: SqliteDb, command: Pick<SendCommandInput, "scope" | "commandId" | "threadId" | "prompt" | "deliveryMode" | "references" | "attachments" | "selection" | "policy">, firstContext: FirstExecutionContext, payloadHash: string, at: string) {
  const { scope, commandId, threadId, prompt } = command;
  const inputId = randomUUID();
  db.insert(threadInputs).values({ id: inputId, threadId, prompt, sourceKind: "user",
    continuationJson: null, deliveryMode: normalizeDeliveryMode(command.deliveryMode),
    referencesJson: command.references, attachmentsJson: command.attachments ?? [], selectionJson: command.selection, policyJson: command.policy,
    expectedBindingJson: normalizeThreadBinding(firstContext), createdAt: at, updatedAt: at, status: "queued", position: 0 }).run();
  const run = { inputId, id: randomUUID(), status: "queued", threadId, firstContext, createdAt: at } satisfies Run;
  const receipt = { scope, commandId, threadId, inputId, runId: run.id, acceptedAt: at } satisfies CommandReceipt;
  db.insert(runs).values({ inputId, id: run.id, status: run.status, threadId, firstContextJson: firstContext, createdAt: at }).run();
  db.insert(commandReceipts).values({ scope, commandId, threadId, inputId, runId: run.id, payloadHash, createdAt: at }).run();
  return { run, receipt };
}

function recordExecutionMarkers(
  db: WriteTxDb,
  threadId: string,
  inputId: string,
  command: Pick<SendCommandInput, "executionMentions" | "promptFragments">,
  resolvedExecution: ResolvedExecutionMetadata | undefined,
  at: string,
) {
  const mentions: readonly ExecutionMentionMarkerEntry[] =
    resolvedExecution?.executionMentions ?? command.executionMentions ?? [];
  if (mentions.length > 0) {
    appendThreadEvent(db, threadId, {
      kind: "systemMarkerRecorded",
      marker: { markerKind: "execution_mentions_attached", inputId, mentions },
    }, at);
  }
  if (command.promptFragments?.length) {
    appendThreadEvent(db, threadId, {
      kind: "systemMarkerRecorded",
      marker: { markerKind: "prompt_fragments_recorded", inputId, fragments: command.promptFragments },
    }, at);
  }
  if (resolvedExecution?.mainPreset) {
    appendThreadEvent(db, threadId, {
      kind: "systemMarkerRecorded",
      marker: { markerKind: "main_preset_applied", inputId, ...resolvedExecution.mainPreset },
    }, at);
  }
}

export function createSendCommandStore(db: SqliteDb): SendCommandStore {
  const lookup: SendCommandStore["lookup"] = ({ scope, commandId }) => {
    const row = db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, scope), eq(commandReceipts.commandId, commandId))).get();
    if (!row) return null;
    const input = row.runId !== null ? db.select().from(threadInputs).where(eq(threadInputs.id, row.inputId)).get() : undefined;
    const steerFailed = input?.deliveryMode === "steer" && input.status === "cancelled";
    const steerUnconfirmed = input?.lastPreflightErrorJson?.code === "Runtime:OutcomeUnknown" && input.targetRunId === row.runId;
    return { ...(steerUnconfirmed && { steerUnconfirmed }), ...(steerFailed && { steerFailed }), receipt: { scope, commandId, threadId: row.threadId, inputId: row.inputId, runId: row.runId, acceptedAt: row.createdAt }, payloadFingerprint: row.payloadHash };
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
    acceptLaunch: ({ command, payloadFingerprint, firstContext, checkedBinding, resolvedExecution, at }) => withWriteTx(db, db => {
      const existing = readLaunch(command, payloadFingerprint);
      if (existing) return existing;
      const { threadId, binding, prompt } = command;
      if (findThread(threadId)) throw new RuntimeError("Thread:AlreadyExists");
      if (!isDeepStrictEqual(readWorkspaceBinding(db, binding), checkedBinding)) throw new RuntimeError("Runtime:WorktreeUnavailable");

      checkReferences(db, command, binding);
      const row = { queueState: "active" as const, queuePauseReason: null, id: threadId, ...binding, parentThreadId: null, readOnly: false,
        collaborationEnabled: command.collaborationEnabled ?? (!!command.delegationTarget || !!command.executionMentions?.length), title: deriveThreadTitle(prompt), settledAt: null, archivedAt: null, createdAt: at, updatedAt: at };
      db.insert(threads).values(row).run();
      const { run, receipt } = queueRun(db, command, firstContext, payloadFingerprint, at);
      const thread = threadSummary(db, row);
      appendThreadEvent(db, threadId, { kind: "threadUpdated", thread }, at);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      if (command.delegationTarget) {
        appendThreadEvent(db, threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "delegation_requested", inputId: receipt.inputId, target: command.delegationTarget } }, at);
      }
      recordExecutionMarkers(db, threadId, receipt.inputId, command, resolvedExecution, at);
      return { kind: "accepted", receipt, thread } as const;
    }),
    accept: ({ followUp, steerRunId, command, payloadFingerprint, firstContext, checkedBinding, resolvedExecution, at }) => withWriteTx(db, db => {
      const { threadId } = command;
      const stored = lookup(command);
      if (stored) return matchReceipt(stored, threadId, payloadFingerprint);
      const thread = findThread(threadId);
      if (!thread) throw new RuntimeError("Thread:NotFound");
      if (thread.archivedAt !== null) throw new RuntimeError("Thread:Archived");
      const child = thread.readOnly ? managedChild(db, threadId) : undefined;
      if (thread.readOnly && (!child || !followUp || child.parentThreadId !== followUp.parentThreadId))
        throw new RuntimeError("Thread:ReadOnly");
      if (followUp && (!child || !isDeepStrictEqual(child.context.policy, firstContext.policy) ||
          !isDeepStrictEqual(child.context.selection, firstContext.selection) || command.delegationTarget))
        throw new RuntimeError("Runtime:PolicyNotAllowed");
      const bind = (inputId: string, runId: string | null) => {
        if (followUp && child) recordFollowUp(db, { ...followUp, runtimeMode: firstContext.policy.runtimeMode, childThreadId: threadId, inputId, runId,
          payloadHash: payloadFingerprint, selection: firstContext.selection, at });
      };
      const activeRun = readActiveRun(db, threadId);

      if (checkedBinding && !isDeepStrictEqual(readWorkspaceBinding(db, normalizeThreadBinding(thread)), checkedBinding)) {
        throw new RuntimeError("Runtime:ThreadBindingChanged");
      }

      checkReferences(db, command, normalizeThreadBinding(thread));
      const collaborationEnabled = command.collaborationEnabled ?? (command.delegationTarget || command.executionMentions?.length ? true : undefined);
      const changed = collaborationEnabled !== undefined && collaborationEnabled !== thread.collaborationEnabled;
      if (changed) invalidateBoard(db, threadId, at);
      const tail = db.select({ position: max(threadInputs.position) }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, threadId), pendingQueuedInput(db))).get()?.position;
      if (activeRun || tail != null) {
        const active = steerRunId && activeRun?.runId === steerRunId && thread.queueState !== "paused"
          ? db.select().from(runs).where(and(eq(runs.id, steerRunId),
            notExists(db.select().from(attempts).where(and(eq(attempts.runId, runs.id), isNotNull(attempts.cancelRequestedAt)))))).get() : null;
        const target = active && isDeepStrictEqual(active.firstContextJson.policy, firstContext.policy) ? active.id : undefined;
        if (command.deliveryMode === "steer" && !target) throw new RuntimeError("Runtime:SteerUnavailable");
        const inputId = randomUUID();
        const receipt = { scope: command.scope, commandId: command.commandId, threadId, inputId, runId: target ?? null, acceptedAt: at };
        db.insert(threadInputs).values({ id: inputId, threadId, prompt: command.prompt, sourceKind: "user",
          deliveryMode: target ? normalizeDeliveryMode(command.deliveryMode) : "queue", status: "queued", targetRunId: target ?? null,
          position: target && command.deliveryMode === "steer" ? 0 : (tail ?? -1) + 1, expectedBindingJson: normalizeThreadBinding(firstContext),
          selectionJson: command.selection, policyJson: command.policy, referencesJson: command.references, attachmentsJson: command.attachments ?? [], createdAt: at, updatedAt: at }).run();
        db.insert(commandReceipts).values({ ...receipt, payloadHash: payloadFingerprint, createdAt: at }).run();
        db.update(threads).set({ collaborationEnabled, updatedAt: at, settledAt: null }).where(eq(threads.id, threadId)).run();
        if (changed || thread.settledAt !== null) publishThreadState(db, threadId, at);
        if (command.delegationTarget) {
          appendThreadEvent(db, threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "delegation_requested", inputId, target: command.delegationTarget } }, at);
        }
        recordExecutionMarkers(db, threadId, inputId, command, resolvedExecution, at);
        bind(inputId, null);
        return target ? { kind: "accepted", receipt, steerRunId: target } as const : { kind: "accepted", receipt } as const;
      }
      if (command.deliveryMode === "steer") throw new RuntimeError("Runtime:SteerUnavailable");
      const { run, receipt } = queueRun(db, command, firstContext, payloadFingerprint, at);
      bind(run.inputId, run.id);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      if (command.delegationTarget) {
        appendThreadEvent(db, threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "delegation_requested", inputId: receipt.inputId, target: command.delegationTarget } }, at);
      }
      recordExecutionMarkers(db, threadId, receipt.inputId, command, resolvedExecution, at);
      const updated = db.update(threads).set({ collaborationEnabled, settledAt: null, updatedAt: at }).where(eq(threads.id, threadId)).returning().get()!;
      if (changed || thread.settledAt !== null) appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, updated) }, at);
      return { kind: "accepted", receipt } as const;
    }),
  };
}
