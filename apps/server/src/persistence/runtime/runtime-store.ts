import { observedWrite } from "./observed-write.ts";
import { recordFollowUp } from "./delegation-store.ts";
import {
  assertDeliverableWritableByOwner,
  bindDeliverableAssociation,
  checkDeliverableAssociationStale,
  checkInputResponsibilityStale,
  findChildStaleDeliverables,
  resolveInputAssociation,
  resolveParentRunAssociation,
} from "./responsibility-store.ts";
import { checkReferences } from "./thread-reference.ts";
import { pendingQueuedInput } from "./queue-store.ts";
import { appendThreadEvent, invalidateBoard } from "./thread-events.ts";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { POLICY_NOT_ALLOWED_REASONS, deriveThreadTitle, executionTargetKey, normalizeDeliveryMode, type CommandReceipt, type ExecutionMentionMarkerEntry, type FirstExecutionContext, type Run, type SendCommandInput } from "@workloom/contracts";
import { and, eq, isNotNull, notExists, max } from "drizzle-orm";
import type { ResolvedExecutionMetadata, SendCommandStore } from "../../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { matchReceipt } from "../../shared/send-receipt.ts";
import { type SqliteDb, type WriteTxDb, withReadTx } from "../sqlite.ts";
import { managedChild, normalizeThreadBinding, readWorkspaceBinding } from "./workspace-store.ts";
import { publishThreadState, readActiveRun, threadSummary } from "./thread-read-store.ts";
import { attempts, commandReceipts, threadInputs, runs, threads } from "./schema.ts";

function receiptLinks(operation: "launch" | "send", { threadId, commandId, inputId, runId }: CommandReceipt) {
  return { operation, threadId, commandId, inputId, runId: runId ?? undefined };
}

function executionInputColumns(
  command: Pick<SendCommandInput, "executionMentions" | "promptFragments">,
  resolvedExecution: ResolvedExecutionMetadata | undefined,
) {
  const mentions: readonly ExecutionMentionMarkerEntry[] =
    resolvedExecution?.executionMentions ?? command.executionMentions ?? [];
  return {
    promptFragmentsJson: command.promptFragments?.length ? command.promptFragments : null,
    executionMentionsJson: mentions.length > 0 ? mentions : null,
    mainPresetJson: resolvedExecution?.mainPreset ?? null,
  };
}

function queueRun(
  db: WriteTxDb,
  command: Pick<SendCommandInput, "scope" | "commandId" | "threadId" | "retryOfInputId" | "prompt" | "deliveryMode" | "references" | "attachments" | "selection" | "policy" | "executionMentions" | "promptFragments" | "deliverableRef">,
  firstContext: FirstExecutionContext,
  payloadHash: string,
  resolvedExecution: ResolvedExecutionMetadata | undefined,
  at: string,
  deliverableOwnerThreadId = command.threadId,
) {
  const { scope, commandId, threadId, prompt } = command;
  const inputId = randomUUID();
  db.insert(threadInputs).values({ id: inputId, threadId, prompt, retryOfInputId: command.retryOfInputId, sourceKind: "user",
    continuationJson: null, deliveryMode: normalizeDeliveryMode(command.deliveryMode),
    referencesJson: command.references, ...executionInputColumns(command, resolvedExecution),
    attachmentsJson: command.attachments ?? [], selectionJson: command.selection, policyJson: command.policy,
    expectedBindingJson: normalizeThreadBinding(firstContext), createdAt: at, updatedAt: at, status: "queued", position: 0 }).run();
  if (command.deliverableRef) {
    bindDeliverableAssociation(db, "input", inputId, command.deliverableRef, deliverableOwnerThreadId, at);
  }
  const run = { inputId, id: randomUUID(), status: "queued", threadId, firstContext, createdAt: at } satisfies Run;
  const receipt = { scope, commandId, threadId, inputId, runId: run.id, acceptedAt: at } satisfies CommandReceipt;
  db.insert(runs).values({ inputId, id: run.id, status: run.status, threadId, firstContextJson: firstContext, createdAt: at }).run();
  db.insert(commandReceipts).values({ scope, commandId, threadId, inputId, runId: run.id, payloadHash, createdAt: at }).run();
  return { run, receipt };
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
    acceptLaunch: ({ command, payloadFingerprint, firstContext, checkedBinding, resolvedExecution, at }) => observedWrite(db, (db, decided) => {
      const existing = readLaunch(command, payloadFingerprint);
      if (existing) {
        if (existing.kind === "accepted") decided({ source: "runtime", stage: "replay" }, receiptLinks("launch", existing.receipt));
        return existing;
      }
      const { threadId, binding, prompt } = command;
      if (findThread(threadId)) throw new RuntimeError("Thread:AlreadyExists");
      if (!isDeepStrictEqual(readWorkspaceBinding(db, binding), checkedBinding)) throw new RuntimeError("Runtime:WorktreeUnavailable");

      checkReferences(db, command, binding);
      const row = { queueState: "active" as const, queuePauseReason: null, id: threadId, ...binding, parentThreadId: null, readOnly: false,
        collaborationEnabled: command.collaborationEnabled ?? true, title: deriveThreadTitle(prompt), settledAt: null, archivedAt: null, createdAt: at, updatedAt: at };
      db.insert(threads).values(row).run();
      const { run, receipt } = queueRun(db, command, firstContext, payloadFingerprint, resolvedExecution, at);
      const thread = threadSummary(db, row);
      appendThreadEvent(db, threadId, { kind: "threadUpdated", thread }, at);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      decided({ source: "runtime", stage: "accepted" }, receiptLinks("launch", receipt));
      return { kind: "accepted", receipt, thread } as const;
    }),
    accept: ({ followUp, steerRunId, command, payloadFingerprint, firstContext, checkedBinding, resolvedExecution, at }) => observedWrite(db, (db, decided) => {
      const { threadId } = command;
      const stored = lookup(command);
      if (stored) {
        const existing = matchReceipt(stored, threadId, payloadFingerprint);
        if (existing.kind === "accepted") decided({ source: "runtime", stage: "replay" }, receiptLinks("send", existing.receipt));
        return existing;
      }
      const thread = findThread(threadId);
      if (!thread) throw new RuntimeError("Thread:NotFound");
      if (thread.archivedAt !== null) throw new RuntimeError("Thread:Archived");
      const child = thread.readOnly ? managedChild(db, threadId) : undefined;
      if (thread.readOnly && (!child || !followUp || child.parentThreadId !== followUp.parentThreadId))
        throw new RuntimeError("Thread:ReadOnly");
      if (followUp && (!child || !isDeepStrictEqual(child.context.policy, firstContext.policy)))
        throw new RuntimeError("Runtime:PolicyNotAllowed");
      const deliverableOwnerThreadId = followUp?.parentThreadId ?? threadId;
      if (command.deliverableRef) {
        assertDeliverableWritableByOwner(db, command.deliverableRef, deliverableOwnerThreadId);
      }
      const isWritableFollowUp = Boolean(followUp && firstContext.policy.runtimeMode !== "read-only");
      const activeParentAssoc = (() => {
        if (!followUp || !isWritableFollowUp || command.deliverableRef) return null;
        const parentAssoc = resolveParentRunAssociation(db, followUp.parentRunId);
        const parentStale = checkDeliverableAssociationStale(db, parentAssoc, followUp.parentThreadId);
        if (parentStale.stale) {
          throw new RuntimeError(
            "Runtime:PolicyNotAllowed",
            `交付物 ${parentStale.deliverableRef} 责任已移交或结案，禁止向旧责任可写成员派发或插话。`,
            { reason: POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale },
          );
        }
        const inheritedAttribution = followUp.agentFollowUp ? parentAssoc : null;
        if (!inheritedAttribution) {
          const childStale = findChildStaleDeliverables(db, followUp.parentThreadId, threadId);
          if (childStale.length > 0) {
            const refs = childStale.map(item => item.deliverableRef).join("、");
            throw new RuntimeError(
              "Runtime:PolicyNotAllowed",
              `该可写成员曾关联已移交或已结案的交付物（${refs}），新续问未提供当前父线程持有的有效 deliverableRef，已拒绝写入。请先用 handoff_read / agent_read_result / agent_read_thread 做只读核对，或确认归属后显式传入父线程当前有效的 deliverableRef（无预登记的无关新任务请另派新成员）。`,
              { reason: POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale },
            );
          }
        }
        return inheritedAttribution;
      })();
      const bind = (inputId: string, runId: string | null) => {
        if (followUp && child) recordFollowUp(db, { ...followUp, runtimeMode: firstContext.policy.runtimeMode, childThreadId: threadId, inputId, runId,
          payloadHash: payloadFingerprint, selection: firstContext.selection, at });
      };
      const activeRun = readActiveRun(db, threadId);

      if (checkedBinding && !isDeepStrictEqual(readWorkspaceBinding(db, normalizeThreadBinding(thread)), checkedBinding)) {
        throw new RuntimeError("Runtime:ThreadBindingChanged");
      }

      if (command.retryOfInputId && (command.intent !== "retry" || !db.select({ id: threadInputs.id }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.id, command.retryOfInputId))).get())) {
        throw new RuntimeError("Runtime:PolicyNotAllowed", "重试来源必须是本线程的输入。");
      }
      checkReferences(db, command, normalizeThreadBinding(thread));
      const collaborationEnabled = command.collaborationEnabled ?? (command.executionMentions?.length ? true : undefined);
      const changed = collaborationEnabled !== undefined && collaborationEnabled !== thread.collaborationEnabled;
      if (changed) invalidateBoard(db, threadId, at);
      const tail = db.select({ position: max(threadInputs.position) }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, threadId), pendingQueuedInput(db))).get()?.position;
      if (activeRun || tail != null) {
        const active = steerRunId && activeRun?.runId === steerRunId && thread.queueState !== "paused"
          ? db.select().from(runs).where(and(eq(runs.id, steerRunId),
            notExists(db.select().from(attempts).where(and(eq(attempts.runId, runs.id), isNotNull(attempts.cancelRequestedAt)))))).get() : null;
        const activeStale = active
          ? checkInputResponsibilityStale(db, active.inputId, threadId, active.id, null, active.firstContextJson.policy.runtimeMode)
          : { stale: false as const };
        if (command.deliveryMode === "steer" && active && activeStale.stale) {
          throw new RuntimeError(
            "Runtime:PolicyNotAllowed",
            `交付物 ${activeStale.deliverableRef} 责任已移交或结案，禁止向旧责任运行插话。`,
            { reason: POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale },
          );
        }
        const effectiveSteerDeliverableRef = command.deliverableRef ?? activeParentAssoc?.deliverableRef;
        const activeAssocMismatch = Boolean(
          active &&
          active.firstContextJson.policy.runtimeMode !== "read-only" &&
          effectiveSteerDeliverableRef &&
          resolveInputAssociation(db, active.inputId)?.deliverableRef !== effectiveSteerDeliverableRef,
        );
        if (command.deliveryMode === "steer" && activeAssocMismatch) {
          throw new RuntimeError(
            "Runtime:PolicyNotAllowed",
            `目标运行未绑定同一有效交付物 ${effectiveSteerDeliverableRef}，禁止用其他 deliverableRef 对旧运行插话。请改用 queue 排队新任务或先中断旧运行。`,
          );
        }
        const target = active &&
          !activeStale.stale &&
          !activeAssocMismatch &&
          isDeepStrictEqual(active.firstContextJson.policy, firstContext.policy) &&
          executionTargetKey(active.firstContextJson.selection) === executionTargetKey(firstContext.selection)
          ? active.id : undefined;
        if (command.deliveryMode === "steer" && !target) throw new RuntimeError("Runtime:SteerUnavailable");
        const inputId = randomUUID();
        const receipt = { scope: command.scope, commandId: command.commandId, threadId, inputId, runId: target ?? null, acceptedAt: at };
        db.insert(threadInputs).values({ id: inputId, threadId, prompt: command.prompt, retryOfInputId: command.retryOfInputId, sourceKind: "user",
          deliveryMode: target ? normalizeDeliveryMode(command.deliveryMode) : "queue", status: "queued", targetRunId: target ?? null,
          position: target && command.deliveryMode === "steer" ? 0 : (tail ?? -1) + 1, expectedBindingJson: normalizeThreadBinding(firstContext),
          selectionJson: firstContext.selection,
          policyJson: { runtimeMode: firstContext.policy.runtimeMode, interactionMode: firstContext.policy.interactionMode },
          referencesJson: command.references,
          ...executionInputColumns(command, resolvedExecution),
          attachmentsJson: command.attachments ?? [], createdAt: at, updatedAt: at }).run();
        if (command.deliverableRef) {
          bindDeliverableAssociation(db, "input", inputId, command.deliverableRef, deliverableOwnerThreadId, at);
        }
        db.insert(commandReceipts).values({ ...receipt, payloadHash: payloadFingerprint, createdAt: at }).run();
        db.update(threads).set({ collaborationEnabled, updatedAt: at, settledAt: null }).where(eq(threads.id, threadId)).run();
        if (changed || thread.settledAt !== null) publishThreadState(db, threadId, at);
        bind(inputId, null);
        decided({ source: "runtime", stage: target ? "accepted" : "queued" }, receiptLinks("send", receipt));
        return target ? { kind: "accepted", receipt, steerRunId: target } as const : { kind: "accepted", receipt } as const;
      }
      if (command.deliveryMode === "steer") throw new RuntimeError("Runtime:SteerUnavailable");
      const { run, receipt } = queueRun(db, command, firstContext, payloadFingerprint, resolvedExecution, at, deliverableOwnerThreadId);
      bind(run.inputId, run.id);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      const updated = db.update(threads).set({ collaborationEnabled, settledAt: null, updatedAt: at }).where(eq(threads.id, threadId)).returning().get()!;
      if (changed || thread.settledAt !== null) appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, updated) }, at);
      decided({ source: "runtime", stage: "accepted" }, receiptLinks("send", receipt));
      return { kind: "accepted", receipt } as const;
    }),
  };
}
