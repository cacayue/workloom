import { isCurrentPresetVersion } from "./execution-presets-store.ts";
import { createConversationStore } from "./conversation-store.ts";
import { observedWrite } from "./observed-write.ts";
import { recordFollowUp } from "./delegation-store.ts";
import { checkCitations, citationsOf } from "./citation-source.ts";
import { checkReferences } from "./thread-reference.ts";
import { pendingQueuedInput } from "./queue-store.ts";
import { appendThreadEvent, invalidateBoard } from "./thread-events.ts";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { deriveThreadTitle, executionTargetKey, LOCAL_COMMAND_SCOPE, THREAD_RUNTIME_MODE, isRuntimeModeAbove, normalizeDeliveryMode, type CommandReceipt, type ExecutionMentionMarkerEntry, type FirstExecutionContext, type Run, type SendCommandInput } from "@workloom/contracts";
import { and, eq, isNotNull, isNull, notExists, max, sql } from "drizzle-orm";
import type { CommandPreparation, ResolvedExecutionMetadata, SendCommandStore, WorkspaceBinding } from "../../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { matchReceipt } from "../../shared/send-receipt.ts";
import { type SqliteDb, type WriteTxDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { managedChild, normalizeThreadBinding, readMemberFollowUpAuthority, readWorkspaceBinding } from "./workspace-store.ts";
import { publishThreadState, readActiveRun, threadSummary } from "./thread-read-store.ts";
import { attempts, commandReceipts, delegations, threadInputs, runs, threads } from "./schema.ts";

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

function pinnedIntent(input: CommandPreparation) {
  if (!("firstContext" in input)) return { selection: input.selection, policy: input.policy };
  const { selection, policy } = input.firstContext;
  return { selection, policy: { runtimeMode: policy.runtimeMode, interactionMode: policy.interactionMode } };
}

function pinnedBinding(binding: Parameters<typeof normalizeThreadBinding>[0], checked?: WorkspaceBinding) {
  const checkoutRoot = checked?.slot?.checkoutPath ?? checked?.project?.workspaceRoot;
  return { ...normalizeThreadBinding(binding), ...(checkoutRoot && { checkoutRoot }) };
}

function queueRun(
  db: WriteTxDb,
  command: Pick<SendCommandInput, "scope" | "commandId" | "threadId" | "retryOfInputId" | "prompt" | "deliveryMode" | "references" | "attachments" | "selection" | "policy" | "executionMentions" | "promptFragments">,
  firstContext: FirstExecutionContext,
  payloadHash: string,
  resolvedExecution: ResolvedExecutionMetadata | undefined,
  at: string,
) {
  const { scope, commandId, threadId, prompt } = command;
  const inputId = randomUUID();
  db.insert(threadInputs).values({ id: inputId, threadId, prompt, retryOfInputId: command.retryOfInputId, sourceKind: "user",
    continuationJson: null, deliveryMode: normalizeDeliveryMode(command.deliveryMode),
    referencesJson: command.references, ...executionInputColumns(command, resolvedExecution),
    attachmentsJson: command.attachments ?? [], selectionJson: command.selection, policyJson: command.policy,
    expectedBindingJson: normalizeThreadBinding(firstContext), createdAt: at, updatedAt: at, status: "queued", position: 0 }).run();
  const run = { inputId, id: randomUUID(), status: "queued", threadId, firstContext, createdAt: at } satisfies Run;
  const receipt = { scope, commandId, threadId, inputId, runId: run.id, acceptedAt: at } satisfies CommandReceipt;
  db.insert(runs).values({ inputId, id: run.id, status: run.status, threadId, firstContextJson: firstContext, createdAt: at }).run();
  db.insert(commandReceipts).values({ scope, commandId, threadId, inputId, runId: run.id, payloadHash, createdAt: at }).run();
  return { run, receipt };
}

export function createSendCommandStore(db: SqliteDb): SendCommandStore {
  const { blocked } = createConversationStore(db);
  const lookup: SendCommandStore["lookup"] = ({ scope, commandId }, readableThreadId) => {
    const row = db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, scope), eq(commandReceipts.commandId, commandId))).get();
    if (!row || (readableThreadId !== undefined && row.threadId !== readableThreadId)) return null;
    if (blocked(row.threadId)) throw new RuntimeError("Thread:NotFound");
    const input = row.runId !== null ? db.select().from(threadInputs).where(eq(threadInputs.id, row.inputId)).get() : undefined;
    const steerFailed = input?.deliveryMode === "steer" && input.status === "cancelled";
    const steerUnconfirmed = input?.lastPreflightErrorJson?.code === "Runtime:OutcomeUnknown" && input.targetRunId === row.runId;
    return { ...(steerUnconfirmed && { steerUnconfirmed }), ...(steerFailed && { steerFailed }), receipt: { scope, commandId, threadId: row.threadId, inputId: row.inputId, runId: row.runId, acceptedAt: row.createdAt }, payloadFingerprint: row.payloadHash };
  };
  const findThread = (id: string) => db.select().from(threads).where(eq(threads.id, id)).get();
  const readLaunch: SendCommandStore["replayLaunch"] = (key, fingerprint) => {
    if (blocked(key.threadId)) throw new RuntimeError("Thread:NotFound");
    const stored = lookup(key);
    if (!stored) return null;
    const result = matchReceipt(stored, key.threadId, fingerprint);
    if (result.kind !== "accepted") return { kind: "commandConflict" };
    const row = findThread(key.threadId);
    if (!row) throw new RuntimeError("Thread:NotFound");
    return { ...result, thread: threadSummary(db, row) };
  };
  return {
    attachmentIds: threadId => {
      const rows = db.select({ refs: threadInputs.attachmentsJson }).from(threadInputs)
        .where(and(threadId === undefined ? undefined : eq(threadInputs.threadId, threadId),
          sql`${threadInputs.attachmentsJson} <> '[]'`)).all();
      return new Set(rows.flatMap(row => row.refs.map(ref => ref.id)));
    },
    lookup,
    readFollowUpReceipt: (threadId, commandId) => withReadTx(db.$client, () => {
      const stored = lookup({ scope: LOCAL_COMMAND_SCOPE, commandId }, threadId);
      if (!stored) return null;
      const row = db.select({ input: threadInputs, runId: delegations.boundRunId }).from(threadInputs)
        .innerJoin(delegations, and(eq(delegations.followUpInputId, threadInputs.id), eq(delegations.childThreadId, threadId)))
        .where(and(eq(threadInputs.id, stored.receipt.inputId), eq(threadInputs.threadId, threadId))).get();
      if (!row?.input.selectionJson || !row.input.policyJson?.runtimeMode) return null;
      return { receipt: stored.receipt, selection: row.input.selectionJson, effectiveRuntimeMode: row.input.policyJson.runtimeMode,
        boundRunId: row.runId ?? stored.receipt.runId, inputStatus: row.input.status };
    }),
    replayLaunch: (key, fingerprint) => withReadTx(db.$client, () => readLaunch(key, fingerprint)),
    acceptLaunch: input => observedWrite(db, (db, decided) => {
      const { command, payloadFingerprint, checkedBinding, resolvedExecution, at } = input;
      const existing = readLaunch(command, payloadFingerprint);
      if (existing) {
        if (existing.kind === "accepted") decided({ source: "runtime", stage: "replay" }, receiptLinks("launch", existing.receipt));
        return existing;
      }
      const { threadId, binding, prompt } = command;
      if (findThread(threadId)) throw new RuntimeError("Thread:AlreadyExists");
      if (citationsOf(command.promptFragments).length) throw new RuntimeError("Runtime:CitationInvalid");
      if (!isDeepStrictEqual(readWorkspaceBinding(db, binding), checkedBinding)) throw new RuntimeError("Runtime:WorktreeUnavailable");

      const preset = resolvedExecution?.mainPreset?.preset;
      if (preset && (!isCurrentPresetVersion(db, preset) || isRuntimeModeAbove(pinnedIntent(input).policy.runtimeMode ?? THREAD_RUNTIME_MODE, preset.runtimeMode)))
        throw new RuntimeError("Runtime:PolicyNotAllowed");
      checkReferences(db, command);
      const row = { queueState: "active" as const, queuePauseReason: null, id: threadId, ...binding, parentThreadId: null, readOnly: false,
        collaborationEnabled: command.collaborationEnabled ?? true, title: deriveThreadTitle(prompt, command.promptFragments), settledAt: null, archivedAt: null, createdAt: at, updatedAt: at };
      db.insert(threads).values(row).run();
      const admission = "firstContext" in input
        ? queueRun(db, command, input.firstContext, payloadFingerprint, resolvedExecution, at)
        : (() => {
          const inputId = randomUUID();
          const receipt = { scope: command.scope, commandId: command.commandId, threadId, inputId, runId: null, acceptedAt: at };
          db.insert(threadInputs).values({ id: inputId, threadId, prompt, sourceKind: "user", deliveryMode: "queue", status: "queued",
            position: 0, expectedBindingJson: pinnedBinding(binding, checkedBinding), selectionJson: input.selection, policyJson: input.policy,
            referencesJson: command.references, ...executionInputColumns(command, resolvedExecution),
            attachmentsJson: command.attachments ?? [], createdAt: at, updatedAt: at }).run();
          db.insert(commandReceipts).values({ ...receipt, payloadHash: payloadFingerprint, createdAt: at }).run();
          return { receipt, run: null };
        })();
      const { receipt, run } = admission;
      const thread = threadSummary(db, row);
      appendThreadEvent(db, threadId, { kind: "threadUpdated", thread }, at);
      if (run) appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      decided({ source: "runtime", stage: "accepted" }, receiptLinks("launch", receipt));
      return { kind: "accepted", receipt, thread } as const;
    }),
    isLaunchInput: inputId => !!db.select({ id: threadInputs.id }).from(threadInputs)
      .innerJoin(threads, eq(threads.id, threadInputs.threadId))
      .innerJoin(commandReceipts, eq(commandReceipts.inputId, threadInputs.id))
      .where(and(eq(threadInputs.id, inputId), eq(threadInputs.createdAt, threads.createdAt), isNull(commandReceipts.runId),
        sql`${threadInputs.id} = (select first.id from thread_inputs first where first.thread_id = ${threads.id} order by first.rowid limit 1)`)).get(),
    applyGeneratedTitle: (inputId, prompt, title, at) => withWriteTx(db, tx => {
      const input = tx.select().from(threadInputs).where(eq(threadInputs.id, inputId)).get();
      if (!input || input.prompt !== prompt || blocked(input.threadId)) return;
      const row = findThread(input.threadId);
      if (!row || row.title !== deriveThreadTitle(prompt, input.promptFragmentsJson ?? undefined) || row.title === title) return;
      tx.update(threads).set({ title }).where(eq(threads.id, row.id)).run();
      const thread = threadSummary(tx, { ...row, title });
      appendThreadEvent(tx, row.id, { kind: "threadUpdated", thread }, at);
    }),
    accept: input => observedWrite(db, (db, decided) => {
      const { followUp, steerRunId, deferRun, command, payloadFingerprint, checkedBinding, resolvedExecution, at } = input;
      const firstContext = "firstContext" in input ? input.firstContext : undefined;
      const { selection, policy } = pinnedIntent(input);
      const { threadId } = command;
      if (blocked(threadId)) throw new RuntimeError("Thread:NotFound");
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
      // Only a queued user request may change mode. recordFollowUp checks both parent ceilings in this transaction.
      const requested = followUp && !followUp.agentFollowUp && !steerRunId && followUp.userMode;
      let expectedPolicy = child?.context.policy;
      if (requested && expectedPolicy)
        expectedPolicy = { ...expectedPolicy, runtimeMode: requested, maxRuntimeMode: requested };
      if (followUp?.authority) {
        if (!firstContext || steerRunId || followUp.agentFollowUp || !isDeepStrictEqual(followUp.authority, readMemberFollowUpAuthority(db, threadId)))
          throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "preview_changed" });
      } else if (followUp) {
        const actual = firstContext?.policy;
        const reason = !child || !expectedPolicy || !actual ? "policy_changed"
          : expectedPolicy.cwd !== actual.cwd ? "cwd_changed"
          : expectedPolicy.runtimeMode !== actual.runtimeMode ? "runtime_mode_changed"
          : expectedPolicy.interactionMode !== actual.interactionMode ? "interaction_mode_changed"
          : undefined;
        if (reason) throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason });
      }
      const bind = (inputId: string, runId: string | null) => {
        if (followUp && child && firstContext) recordFollowUp(db, { ...followUp, runtimeMode: firstContext.policy.runtimeMode, childThreadId: threadId, inputId, runId,
          payloadHash: payloadFingerprint, selection: firstContext.selection, at });
      };
      const activeRun = readActiveRun(db, threadId);

      if (checkedBinding && !isDeepStrictEqual(readWorkspaceBinding(db, normalizeThreadBinding(thread)), checkedBinding)) {
        throw new RuntimeError("Runtime:ThreadBindingChanged");
      }

      const source = command.retryOfInputId && command.intent === "retry"
        ? db.select().from(threadInputs).where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.id, command.retryOfInputId))).get()
        : undefined;
      if (command.retryOfInputId && !source) throw new RuntimeError("Runtime:PolicyNotAllowed", "重试来源必须是本线程的输入。");
      if (!followUp && (source?.lastPreflightErrorJson?.code === "Runtime:OutcomeUnknown" ||
        (source?.status === "queued" && source.targetRunId !== null)))
        throw new RuntimeError("Runtime:OutcomeUnknown");
      if (source && !followUp && db.select({ id: attempts.id }).from(attempts).innerJoin(runs, eq(attempts.runId, runs.id))
        .where(and(eq(runs.inputId, source.id), eq(attempts.dispatchKind, "possiblyDelivered"), sql`${attempts.nativeOutcome} is null`)).get())
        throw new RuntimeError("Runtime:OutcomeUnknown");
      const replacement = source && !followUp && source.status === "queued" && source.targetRunId === null;
      if (replacement && (!source.lastPreflightErrorJson || db.select({ id: runs.id }).from(runs).where(eq(runs.inputId, source.id)).get()))
        throw new RuntimeError("Runtime:QueueConflict");
      const citations = citationsOf(command.promptFragments);
      const previousCitations = citationsOf(source?.promptFragmentsJson);
      if (previousCitations.length && !isDeepStrictEqual(citations, previousCitations))
        throw new RuntimeError("Runtime:CitationInvalid");
      if (citations.length) {
        if (thread.readOnly) throw new RuntimeError("Thread:ReadOnly");
        checkCitations(db, threadId, citations, previousCitations);
      }
      checkReferences(db, command);
      const collaborationEnabled = command.collaborationEnabled ?? (command.executionMentions?.length ? true : undefined);
      const changed = collaborationEnabled !== undefined && collaborationEnabled !== thread.collaborationEnabled;
      if (changed) invalidateBoard(db, threadId, at);
      const tail = db.select({ position: max(threadInputs.position) }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, threadId), pendingQueuedInput(db))).get()?.position;
      if (deferRun || !firstContext || activeRun || tail != null || thread.queueState === "paused" || (!followUp && command.intent === "retry")) {
        const active = steerRunId && activeRun?.runId === steerRunId && thread.queueState !== "paused"
          ? db.select().from(runs).where(and(eq(runs.id, steerRunId),
            notExists(db.select().from(attempts).where(and(eq(attempts.runId, runs.id), isNotNull(attempts.cancelRequestedAt)))))).get() : null;
        const target = !replacement && firstContext && active &&
          active.firstContextJson.policy.runtimeMode === firstContext.policy.runtimeMode &&
          active.firstContextJson.policy.interactionMode === firstContext.policy.interactionMode &&
          active.firstContextJson.policy.cwd === firstContext.policy.cwd &&
          executionTargetKey(active.firstContextJson.selection) === executionTargetKey(firstContext.selection)
          ? active.id : undefined;
        if (command.deliveryMode === "steer" && !target) throw new RuntimeError("Runtime:SteerUnavailable");
        const inputId = randomUUID();
        const receipt = { scope: command.scope, commandId: command.commandId, threadId, inputId, runId: target ?? null, acceptedAt: at };
        if (replacement) db.update(threadInputs).set({ status: "cancelled", updatedAt: at }).where(eq(threadInputs.id, source.id)).run();
        db.insert(threadInputs).values({ id: inputId, threadId, prompt: command.prompt, retryOfInputId: command.retryOfInputId, sourceKind: "user",
          deliveryMode: target ? normalizeDeliveryMode(command.deliveryMode) : "queue", status: "queued", targetRunId: target ?? null,
          position: target && command.deliveryMode === "steer" ? 0 : replacement ? source.position : (tail ?? -1) + 1,
          expectedBindingJson: pinnedBinding(thread, deferRun || !firstContext ? checkedBinding : undefined),
          selectionJson: selection,
          policyJson: policy,
          referencesJson: command.references,
          ...executionInputColumns(command, resolvedExecution),
          ...(source?.mainPresetJson && { mainPresetJson: source.mainPresetJson }),
          attachmentsJson: command.attachments ?? [], createdAt: at, updatedAt: at }).run();
        db.insert(commandReceipts).values({ ...receipt, payloadHash: payloadFingerprint, createdAt: at }).run();
        db.update(threads).set({ collaborationEnabled, updatedAt: at, settledAt: null }).where(eq(threads.id, threadId)).run();
        if (changed || thread.settledAt !== null) publishThreadState(db, threadId, at);
        bind(inputId, null);
        decided({ source: "runtime", stage: target ? "accepted" : "queued" }, receiptLinks("send", receipt));
        return { kind: "accepted", receipt, ...(target && { steerRunId: target }),
          ...(replacement && thread.queuePauseReason === "preflight_failed" && { retryHead: true }) } as const;
      }
      if (command.deliveryMode === "steer") throw new RuntimeError("Runtime:SteerUnavailable");
      const acceptedCommand = followUp ? { ...command, selection: firstContext.selection, policy: {
        runtimeMode: firstContext.policy.runtimeMode, interactionMode: firstContext.policy.interactionMode,
      } } : command;
      const { run, receipt } = queueRun(db, acceptedCommand, firstContext, payloadFingerprint, resolvedExecution, at);
      bind(run.inputId, run.id);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      const updated = db.update(threads).set({ collaborationEnabled, settledAt: null, updatedAt: at }).where(eq(threads.id, threadId)).returning().get()!;
      if (changed || thread.settledAt !== null) appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, updated) }, at);
      decided({ source: "runtime", stage: "accepted" }, receiptLinks("send", receipt));
      return { kind: "accepted", receipt } as const;
    }),
  };
}
