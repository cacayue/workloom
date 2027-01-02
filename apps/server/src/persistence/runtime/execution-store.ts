import { createConversationStore } from "./conversation-store.ts";
import { observedWrite } from "./observed-write.ts";
import { claimNotifications, cancelNotificationBatch } from "./delegation-history.ts";
import { settleSteeredFollowUps, markDelegationConsumed, publishDelegationEvent, recordFollowUp, setDelegationBlocked, settleDelegationCas } from "./delegation-store.ts";
import { DELEGATION_ACTIVE_STATUSES } from "../../shared/ports/delegations.ts";
import { buildRunAdoptionAndReceipt, isAttemptConfirmed } from "./adoption-record.ts";
import { projectRunContext, publishThreadState } from "./thread-read-store.ts";
import { admitCheckout, createQueueStore, matchesResumeTarget, pauseForPreflight, pauseUnknownSteer, pendingQueuedInput } from "./queue-store.ts";
import { ACTIVE_RUN_STATUSES, LOCAL_COMMAND_SCOPE, livePlanSchema, timelineItemKey, type ErrorInfo, type Run, type Attempt, type ResumeTarget, type ResumeResult } from "@workloom/contracts";
import { and, or, desc, eq, sql, inArray, isNull, ne } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { isMaintenanceCommand } from "@workloom/contracts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import type { HostExecutionStore, RestartCandidate, ResumeRejection } from "../../shared/ports/runtime-stores.ts";
import { type WriteTxDb, type SqliteDb, withWriteTx } from "../sqlite.ts";
import { rowToAttempt, attemptToRow } from "./attempt-row.ts";
import { recoverPendingCancellations } from "./cancellation-store.ts";
import { appendThreadEvent, planProjection, timelineProjection } from "./thread-events.ts";
import { createRequestAnswerStore, hasOutstandingAnswer, recoverRequestAudits } from "./request-answer-store.ts";
import { continuationContext, normalizeThreadBinding, readWorkspaceBinding } from "./workspace-store.ts";
import { delegations, commandReceipts, attempts, continuityFacts, threadInputs, runs, threadProviderBindings as bindings, threads } from "./schema.ts";
import { recordAttemptUsage } from "./usage-observation.ts";
import { claimRecovery, releaseRecovery, settleRecovery } from "./recovery-receipts.ts";

function resumePayload(target: ResumeTarget | undefined) {
  if (!target) return "null";
  const binding = [target.binding.projectId, target.binding.worktreeId];
  switch (target.kind) {
    case "manual_resume": return JSON.stringify([target.kind, binding, target.sourceRunId]);
    case "paused_queue": return JSON.stringify([target.kind, binding, target.heldRunId,
      target.pauseReason, target.throughSeq, target.pendingInputIds]);
    case "original_run": return JSON.stringify([target.kind, binding, target.sourceRunId,
      target.queueState, target.pauseReason, target.throughSeq, target.pendingInputIds]);
  }
}

export function createRuntimeExecutionStore(db: SqliteDb): HostExecutionStore {
  const originalResume = sql`json_extract(${threadInputs.continuationJson}, '$.originalResume') = 1`;
  const records = createConversationStore(db);
  const pendingDelivery = and(eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.nativeOutcome));
  const getRun = (id: string) => db.select().from(runs).where(eq(runs.id, id)).get();
  const touch = (id: string, at: string) => db.update(threads).set({ updatedAt: at }).where(eq(threads.id, id)).run();
  function updateRun(
    db: WriteTxDb,
    row: typeof runs.$inferSelect,
    status: Exclude<Run["status"], "queued">,
    at: string,
    error?: ErrorInfo,
    adoptedSkills?: readonly string[],
    attempt?: Attempt,
    prebuilt?: ReturnType<typeof buildRunAdoptionAndReceipt>,
  ) {
    const built = status === "succeeded"
      ? (prebuilt ?? buildRunAdoptionAndReceipt(db, row, status, adoptedSkills, attempt ? { attempt } : undefined))
      : null;
    const result = status === "succeeded" && built && (built.skillReceipt || built.adoption)
      ? { ...(built.skillReceipt ?? {}), ...(built.adoption && { adoption: built.adoption }) }
      : null;
    const base = { inputId: row.inputId, id: row.id, threadId: row.threadId, createdAt: row.createdAt, firstContext: projectRunContext(row.firstContextJson),
      ...(row.continuationRuntimeMode === "approval-required" && { continuationRuntimeMode: row.continuationRuntimeMode }),
      ...(row.continuationRuntimeMode === "blocked" && { continuationBlocked: true as const }) };
    const startedAt = row.startedAt ?? at;
    const timing = row.startedAt === null ? {} : { startedAt };
    const run: Run = status === "running" ? { ...base, status, startedAt }
      : status === "succeeded" ? { ...base, status, startedAt, finishedAt: at, result }
      : status === "failed" ? { ...base, status, ...timing, finishedAt: at, error: error ?? { message: "Provider turn failed" } }
      : { ...base, status, ...timing, finishedAt: at };
    db.update(runs).set({ status, startedAt: run.startedAt ?? null, finishedAt: status === "running" ? null : at,
      ...(status !== "running" && { awaitingRequest: false }),
      resultJson: status === "succeeded" ? JSON.stringify(result) : null, errorCode: run.status === "failed" ? (error?.code ?? null) : null,
      errorMessage: run.status === "failed" ? run.error.message : null,
      errorParamsJson: run.status === "failed" ? run.error.params ?? null : null }).where(eq(runs.id, row.id)).run();
    if (status !== "running") {
      const reads = db.select().from(delegations).where(and(eq(delegations.parentThreadId, row.threadId),
        eq(delegations.readByRunId, row.id), isNull(delegations.consumedAt))).all();
      for (const task of reads) {
        if (status !== "succeeded") publishDelegationEvent(db, task, at);
        else markDelegationConsumed(db, {
          delegationId: task.id, boundRunId: task.boundRunId!, boundAttemptId: task.boundAttemptId,
        }, row.id, at);
      }
    }
    appendThreadEvent(db, row.threadId, { kind: "runUpdated", run }, at);
  }
  // A queued Run alone is not proof: claiming the input reserves delivery before an Attempt exists.
  function undelivered(tx: WriteTxDb, run: typeof runs.$inferSelect) {
    if (run.status !== "queued" || run.awaitingRequest || latestRun(run.threadId)?.id !== run.id) return false;
    const input = tx.select().from(threadInputs).where(eq(threadInputs.id, run.inputId)).get();
    if (!input || input.threadId !== run.threadId || input.status !== "queued" || input.targetRunId !== null ||
      input.deliveryMode === "steer" || input.continuationJson?.kind === "restart_auto" || input.continuationJson?.originalResume ||
      tx.select().from(attempts).where(eq(attempts.runId, run.id)).get()) return false;
    const thread = tx.select().from(threads).where(eq(threads.id, run.threadId)).get();
    if (!thread || thread.archivedAt || thread.settledAt) return false;
    const child = tx.select().from(delegations).where(eq(delegations.boundRunId, run.id)).get();
    if (!child) return !thread.readOnly;
    return child.childThreadId === run.threadId && child.status === "queued" && !child.boundAttemptId &&
      !child.cancelRequestedAt && !child.settledAt && child.cleanupState === "none" &&
      child.runtimeMode === run.firstContextJson.policy.runtimeMode;
  }
  function admittedUserInput(tx: WriteTxDb, run: Pick<typeof runs.$inferSelect, "id" | "inputId">) {
    return tx.select({ runId: commandReceipts.runId }).from(threadInputs)
      .innerJoin(commandReceipts, eq(commandReceipts.inputId, threadInputs.id))
      .innerJoin(threads, eq(threads.id, threadInputs.threadId))
      .where(and(eq(threadInputs.id, run.inputId), eq(threadInputs.sourceKind, "user"),
        ne(threadInputs.deliveryMode, "steer"), eq(threads.readOnly, false),
        eq(commandReceipts.scope, LOCAL_COMMAND_SCOPE), or(isNull(commandReceipts.runId), eq(commandReceipts.runId, run.id)))).get();
  }
  const settleActiveRuns = (at: string, continueQueue = false) => withWriteTx(db, db => {
    recoverPendingCancellations(db, at);
    const active = db.select().from(runs).where(inArray(runs.status, [...ACTIVE_RUN_STATUSES])).orderBy(runs.createdAt, runs.id).all();
    const interrupted: typeof active = [];
    for (const run of active) {
      // With no Attempt, a claimed command is provably undelivered. Keep its
      // Run and receipt rather than inserting an inbox entry or a second Run.
      if (run.status === "queued" && admittedUserInput(db, run) &&
          !db.select({ id: attempts.id }).from(attempts).where(eq(attempts.runId, run.id)).get()) {
        const activeQueue = db.select({ state: threads.queueState }).from(threads).where(eq(threads.id, run.threadId)).get();
        if (activeQueue?.state === "active") {
          db.update(threadInputs).set({ status: "queued", targetRunId: null, updatedAt: at })
            .where(and(eq(threadInputs.id, run.inputId), eq(threadInputs.status, "dispatched"))).run();
        }
      }
      if (!undelivered(db, run)) {
        interrupted.push(run);
        continue;
      }
      if (!continueQueue) {
        const paused = db.update(threads).set({ queueState: "paused", queuePauseReason: "user_stop", updatedAt: at })
          .where(and(eq(threads.id, run.threadId), eq(threads.queueState, "active"))).run();
        if (paused.changes) publishThreadState(db, run.threadId, at);
      }
    }
    const cancelled = db.update(threadInputs).set({ status: "cancelled", updatedAt: at })
      .where(and(eq(threadInputs.status, "queued"), or(
        sql`json_extract(${threadInputs.continuationJson}, '$.kind') = 'restart_auto'`,
        inArray(threadInputs.id, interrupted.map(run => run.inputId))))).returning({ id: threadInputs.id }).all();
    for (const input of cancelled) cancelNotificationBatch(db, input.id, at);
    for (const row of db.select().from(threadInputs).where(and(eq(threadInputs.status, "queued"), sql`${threadInputs.targetRunId} IS NOT NULL`)).all()) {
      pauseUnknownSteer(db, row.id, row.threadId, at);
    }
    const affected = new Set<string>();
    const unresolved = db.select({ attempt: attempts, run: runs }).from(attempts)
      .innerJoin(runs, eq(attempts.runId, runs.id)).where(and(pendingDelivery,
        isNull(attempts.lostAt))).orderBy(attempts.dispatchedAt, attempts.id).all();
    for (const { attempt, run } of unresolved) {
      const loss = { lossReason: "hostRestart", lostAt: at } as const;
      db.update(attempts).set(loss).where(eq(attempts.id, attempt.id)).run();
      appendThreadEvent(db, run.threadId, { kind: "attemptUpdated", attempt: rowToAttempt({ ...attempt, ...loss }) }, at);
      if (attempt.providerTurnId === null && admittedUserInput(db, run)) pauseForPreflight(db, run.threadId, at);
      affected.add(run.threadId);
    }
    const candidates: RestartCandidate[] = [];
    for (const run of interrupted) {
      if (run.status === "running" && db.select().from(bindings).where(and(eq(bindings.threadId, run.threadId),
        eq(bindings.instanceId, run.firstContextJson.selection.instanceId))).get()?.providerThreadId) {
        candidates.push({ runId: run.id, threadId: run.threadId, firstContext: continuationContext(run.firstContextJson, run.continuationRuntimeMode), createdAt: run.createdAt, finishedAt: at, awaitingRequest: run.awaitingRequest });
      }
      updateRun(db, run, "cancelled", at);
      affected.add(run.threadId);
    }
    for (const threadId of affected) touch(threadId, at);
    return candidates;
  }, { source: "runtime", stage: "settle_active_tx" });
  const latestRun = (threadId: string) => db.select().from(runs).where(and(eq(runs.threadId, threadId), isNull(runs.rewoundAt))).orderBy(desc(runs.createdAt), sql`rowid DESC`).get();
  function blocked(thread: typeof threads.$inferSelect, pending: boolean, held = false, original = false) {
    const threadId = thread.id;
    if (thread.archivedAt !== null) throw new RuntimeError("Thread:Archived");
    if (thread.readOnly && !((original || thread.queueState === "paused") && db.select().from(delegations)
      .where(eq(delegations.childThreadId, threadId)).get())) throw new RuntimeError("Thread:ReadOnly");
    if (thread.settledAt !== null) return "settled" as const;
    if (!held && db.select().from(runs).where(and(eq(runs.threadId, threadId), inArray(runs.status, [...ACTIVE_RUN_STATUSES]))).get()) return "busy" as const;
    if (pending) return "pending_request" as const;
    return null;
  }
  function continuation(db: WriteTxDb, run: typeof runs.$inferSelect, kind: "manual_resume" | "restart_auto", prompt: string, at: string, original = false) {
    const id = randomUUID();
    const { projectId, worktreeId, selection, policy: { runtimeMode, interactionMode } } = continuationContext(run.firstContextJson, run.continuationRuntimeMode);
    const expectedBindingJson = normalizeThreadBinding({ projectId, worktreeId });
    const meta = { kind, sourceRunId: run.id, ...(original && { originalResume: true as const }) };
    db.insert(threadInputs).values({ id, threadId: run.threadId, prompt, sourceKind: "continuation",
      continuationJson: meta,
      deliveryMode: "queue", status: "queued", position: 0, expectedBindingJson, selectionJson: selection, policyJson: { runtimeMode, interactionMode },
      attachmentsJson: [], createdAt: at, updatedAt: at }).run();
    appendThreadEvent(db, run.threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "continuation_notice",
      inputId: id, continuation: meta } }, at);
    return id;
  }
  const scope = "resume";
  function readLegacyResumeReceipt(threadId: string, commandId: string, target?: ResumeTarget): ResumeResult | undefined {
    const receipt = db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, scope), eq(commandReceipts.commandId, commandId))).get();
    if (!receipt) return;
    const kind = receipt.payloadHash;
    if (receipt.threadId !== threadId) return { kind: "commandConflict" };
    if (target) return { kind: "blocked", reason: "replay_unavailable" };
    if (kind === "resumed_queue" || kind === "manual_resume") return { kind, inputId: receipt.inputId };
    return { kind: "commandConflict" };
  }
  const claimResume = (tx: WriteTxDb, threadId: string, commandId: string, target: ResumeTarget | undefined, allowNew: boolean) =>
    claimRecovery<ResumeResult | ResumeRejection>(tx, scope, commandId, threadId, resumePayload(target), allowNew, () => {
      const prior = readLegacyResumeReceipt(threadId, commandId, target);
      return prior && { kind: "settled", result: prior };
    });

  function applyResume(db: WriteTxDb, threadId: string, commandId: string, prompt: string, at: string,
    pending: boolean, options: Parameters<HostExecutionStore["resumeThread"]>[5]): ResumeResult {
    const originalTarget = options?.expectedTarget?.kind === "original_run" ? options.expectedTarget : undefined;
    const original = originalTarget !== undefined;
    const thread = db.select().from(threads).where(eq(threads.id, threadId)).get();
    if (!thread) throw new RuntimeError("Thread:NotFound");
    const latest = latestRun(threadId);
    const held = latest && thread.queueState === "paused" && thread.queuePauseReason === "user_stop" && undelivered(db, latest);
    const reason = blocked(thread, pending, !!held && !original, original);
    if (reason) return { kind: "blocked", reason };
    const head = held ? null : db.select({ id: threadInputs.id }).from(threadInputs)
      .where(and(eq(threadInputs.threadId, threadId), pendingQueuedInput(db)))
      .orderBy(threadInputs.position, threadInputs.createdAt, threadInputs.id).get();
    if (options?.expectedTarget && !matchesResumeTarget(db, options.expectedTarget, { thread, latest, held: !!held, hasHead: !!head })) {
      return { kind: "blocked", reason: "target_changed" };
    }
    if (options?.writerBlocked) return { kind: "blocked", reason: "busy" };
    const kind = original ? "original_run" : held || head ? "resumed_queue" : "manual_resume";
    let inputId;
    if (!original && held) {
      inputId = latest.inputId;
    } else if (!original && head) {
      if (thread.queueState !== "paused") return { kind: "blocked", reason: "queue_active" };
      inputId = head.id;
      // The resume receipt names only the head. Record each released send in the same transaction.
      const released = db.update(threadInputs).set({ targetRunId: null, lastPreflightErrorJson: null, updatedAt: at })
        .where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.status, "queued"),
          sql`json_extract(${threadInputs.lastPreflightErrorJson}, '$.code') = 'Runtime:OutcomeUnknown'`))
        .returning({ id: threadInputs.id }).all();
      if (released.length) {
        const sends = db.select({ inputId: commandReceipts.inputId, commandId: commandReceipts.commandId })
          .from(commandReceipts).where(and(eq(commandReceipts.threadId, threadId), eq(commandReceipts.scope, LOCAL_COMMAND_SCOPE),
            inArray(commandReceipts.inputId, released.map(item => item.id)))).all();
        for (const send of sends) appendThreadEvent(db, threadId, {
          kind: "systemMarkerRecorded", marker: { markerKind: "steer_released", ...send },
        }, at);
      }
      db.update(threadInputs).set({ lastPreflightErrorJson: null, updatedAt: at })
        .where(eq(threadInputs.id, inputId)).run();
    } else {
      if (!latest || (latest.status !== "cancelled" && (original || latest.status !== "failed"))) {
        return { kind: "blocked", reason: "no_interrupted_run" };
      }
      const latestAttempt = db.select().from(attempts).where(eq(attempts.runId, latest.id))
        .orderBy(desc(attempts.dispatchedAt), desc(attempts.id)).get();
      if (latestAttempt && latestAttempt.nativeOutcome === null) {
        if (latestAttempt.cancelDelivery === "pending") {
          return { kind: "blocked", reason: "busy" };
        }
        if (
          latestAttempt.cancelDelivery === "unconfirmed" &&
          latest.firstContextJson.policy.runtimeMode !== "read-only" &&
          options?.writerExitUnconfirmed !== false
        ) {
          return { kind: "blocked", reason: "busy" };
        }
      }
      if (original) {
        const binding = normalizeThreadBinding(thread);
        const sourceInput = db.select().from(threadInputs).where(eq(threadInputs.id, latest.inputId)).get();
        if (!latestAttempt && !latest.startedAt && !sourceInput?.continuationJson?.originalResume)
          return { kind: "blocked", reason: "no_interrupted_run" };
        const prepared = options?.originalPreparation;
        if (!isDeepStrictEqual(binding, normalizeThreadBinding(latest.firstContextJson)) || !prepared) {
          return { kind: "blocked", reason: "target_changed" };
        }
        if ("error" in prepared) throw prepared.error;
        if (prepared.firstContext.policy.runtimeMode !== continuationContext(latest.firstContextJson, latest.continuationRuntimeMode).policy.runtimeMode)
          return { kind: "blocked", reason: "target_changed" };
        if (!isDeepStrictEqual(prepared.checkedBinding, readWorkspaceBinding(db, binding)))
          return { kind: "blocked", reason: "target_changed" };
        const child = thread.readOnly ? db.select().from(delegations).where(and(
          eq(delegations.childThreadId, threadId), eq(delegations.boundRunId, latest.id),
        )).get() : null;
        if (thread.readOnly && (!child || child.cancelRequestedAt || child.cleanupState === "pending" ||
          child.parentThreadId !== thread.parentThreadId || (latest.continuationRuntimeMode ?? child.runtimeMode) !== prepared.firstContext.policy.runtimeMode)) {
          return { kind: "blocked", reason: "busy" };
        }
        inputId = continuation(db, latest, "manual_resume", prompt, at, true);
        const run = { id: randomUUID(), inputId, threadId, status: "queued", createdAt: at, firstContext: prepared.firstContext } satisfies Run;
        db.insert(runs).values({ ...run, firstContextJson: run.firstContext }).run();
        if (child) {
          recordFollowUp(db, { parentThreadId: child.parentThreadId, parentRunId: child.parentRunId, childThreadId: threadId,
            inputId, runId: run.id, payloadHash: kind, runtimeMode: run.firstContext.policy.runtimeMode, selection: run.firstContext.selection, at });
        }
        appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      } else {
        inputId = continuation(db, latest, "manual_resume", prompt, at);
      }
    }
    db.update(threads).set({ updatedAt: at, ...(!original && { queueState: "active" as const, queuePauseReason: null }) })
      .where(eq(threads.id, threadId)).run();
    publishThreadState(db, threadId, at);
    db.insert(commandReceipts).values({ scope, commandId, threadId, inputId, payloadHash: kind, createdAt: at }).run();
    return originalTarget ? { kind: "original_run", inputId, sourceRunId: originalTarget.sourceRunId } : { kind, inputId };
  }
  return {
    claimResume: (threadId, commandId, target, allowNew) =>
      withWriteTx(db, tx => claimResume(tx, threadId, commandId, target, allowNew)),
    rejectResume: (commandId, rejection) => withWriteTx(db, tx => settleRecovery(tx, scope, commandId, rejection)),
    resumeThread: (threadId, commandId, prompt, at, pending, options) => withWriteTx(db, tx => {
      if (!options?.admitted) {
        const admission = claimResume(tx, threadId, commandId, options?.expectedTarget, true);
        if (admission.kind === "settled") {
          const receipt = admission.result;
          if (receipt.kind === "runtime_error") throw new RuntimeError(receipt.code, receipt.referenceId, receipt.params);
          if (receipt.kind === "preset_error") return { kind: "blocked", reason: "replay_unavailable" };
          return receipt;
        }
        if (admission.kind === "conflict") return { kind: "commandConflict" };
        if (admission.kind !== "execute") return { kind: "blocked", reason: "outcome_unknown" };
      }
      const result = applyResume(tx, threadId, commandId, prompt, at, pending, options);
      // Unpinned legacy calls can reuse the ID after a refusal that made no changes.
      if (!options?.expectedTarget && result.kind === "blocked") releaseRecovery(tx, scope, commandId);
      else settleRecovery(tx, scope, commandId, result);
      return result;
    }),
    ...createQueueStore(db),
    answers: createRequestAnswerStore(db),
    setAwaitingRequest: ({ runId, awaiting, answerable, refresh, at = new Date().toISOString() }) => withWriteTx(db, db => {
      const awaitingRequest = awaiting || hasOutstandingAnswer(db, runId);
      setDelegationBlocked(db, runId, awaitingRequest, at, answerable);
      const row = db.update(runs).set({ awaitingRequest })
        .where(and(eq(runs.id, runId), inArray(runs.status, [...ACTIVE_RUN_STATUSES])))
        .returning({ threadId: runs.threadId }).get();
      if (refresh && row && !records.blocked(row.threadId)) appendThreadEvent(db, row.threadId, { kind: "historyChanged" }, at);
    }),
    recordAttemptUsage: input => withWriteTx(db, tx => recordAttemptUsage(tx, input)),
    recordCompaction: ({ threadId, instanceId, providerThreadId, runId, attemptId, providerTurnId, compactionId, phase, capability, summary, errorMessage, at }) => observedWrite(db, (db, decided) => {
      if (records.blocked(threadId) || !db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()) return false;

      let resolvedRunId: string | undefined;
      let resolvedAttemptId: string | undefined;

      if (attemptId) {
        const matched = db.select({
          attemptId: attempts.id,
          runId: attempts.runId,
          providerTurnId: attempts.providerTurnId,
        })
          .from(attempts)
          .innerJoin(runs, eq(attempts.runId, runs.id))
          .where(and(
            eq(runs.threadId, threadId),
            eq(attempts.id, attemptId),
            eq(attempts.instanceId, instanceId),
            eq(attempts.providerThreadId, providerThreadId),
            ...(runId ? [eq(attempts.runId, runId)] : []),
          ))
          .get();
        if (matched && (!providerTurnId || !matched.providerTurnId || matched.providerTurnId === providerTurnId)) {
          resolvedRunId = matched.runId;
          resolvedAttemptId = matched.attemptId;
        }
      } else if (providerTurnId) {
        const matched = db.select({
          attemptId: attempts.id,
          runId: attempts.runId,
        })
          .from(attempts)
          .innerJoin(runs, eq(attempts.runId, runs.id))
          .where(and(
            eq(runs.threadId, threadId),
            eq(attempts.instanceId, instanceId),
            eq(attempts.providerThreadId, providerThreadId),
            eq(attempts.providerTurnId, providerTurnId),
          ))
          .orderBy(desc(attempts.dispatchedAt), desc(attempts.id))
          .limit(1)
          .get();
        if (matched) {
          resolvedRunId = matched.runId;
          resolvedAttemptId = matched.attemptId;
        }
      } else if (runId) {
        const matched = db.select({ attemptId: attempts.id, runId: attempts.runId })
          .from(attempts)
          .innerJoin(runs, eq(attempts.runId, runs.id))
          .where(and(
            eq(runs.threadId, threadId),
            eq(attempts.runId, runId),
            eq(attempts.instanceId, instanceId),
            eq(attempts.providerThreadId, providerThreadId),
          ))
          .orderBy(desc(attempts.dispatchedAt), desc(attempts.id))
          .limit(1)
          .get();
        if (matched) {
          resolvedRunId = matched.runId;
          resolvedAttemptId = matched.attemptId;
        }
      }

      const existingRows = db.select({ payloadJson: continuityFacts.basisJson, createdAt: continuityFacts.createdAt })
        .from(continuityFacts)
        .where(and(
          eq(continuityFacts.threadId, threadId),
          inArray(continuityFacts.version, [0, 1]),
          sql`json_extract(${continuityFacts.basisJson}, '$.marker.markerKind') = 'context_compaction'`,
          sql`json_extract(${continuityFacts.basisJson}, '$.marker.instanceId') = ${instanceId}`,
          sql`json_extract(${continuityFacts.basisJson}, '$.marker.providerThreadId') = ${providerThreadId}`,
          sql`json_extract(${continuityFacts.basisJson}, '$.marker.phase') = ${phase}`,
        ))
        .all();

      for (const existingRow of existingRows) {
        try {
          const marker = JSON.parse(existingRow.payloadJson)?.marker as {
            compactionId?: string;
            attemptId?: string;
            summary?: string;
            errorMessage?: string;
          } | undefined;
          if (!marker) continue;
          if (compactionId !== undefined && marker.compactionId === compactionId) return false;
          if (
            resolvedAttemptId !== undefined &&
            marker.attemptId === resolvedAttemptId &&
            (compactionId === undefined || marker.compactionId === undefined)
          ) {
            return false;
          }
          if (
            compactionId === undefined &&
            resolvedAttemptId === undefined &&
            existingRow.createdAt === at &&
            (marker.summary ?? null) === (summary ?? null) &&
            (marker.errorMessage ?? null) === (errorMessage ?? null)
          ) {
            return false;
          }
        } catch {
          // Ignore malformed legacy markers during dedup scan.
        }
      }

      appendThreadEvent(db, threadId, {
        kind: "systemMarkerRecorded",
        marker: {
          markerKind: "context_compaction",
          instanceId,
          providerThreadId,
          ...(resolvedRunId && { runId: resolvedRunId }),
          ...(resolvedAttemptId && { attemptId: resolvedAttemptId }),
          ...(compactionId && { compactionId }),
          phase,
          capability,
          ...(summary && { summary }),
          ...(errorMessage && { errorMessage }),
        },
      }, at);
      decided({ source: "runtime", stage: "compaction" },
        { threadId, runId: resolvedRunId, attemptId: resolvedAttemptId, reason: phase }, Date.parse(at));
      return true;
    }, { source: "runtime", stage: "record_compaction_tx" }),
    records,
    recordTimelineItem: (runId, entry) => withWriteTx(db, db => {
      const threadId = getRun(runId)!.threadId;
      if (records.blocked(threadId)) throw new RuntimeError("Thread:NotFound");
      const items = timelineProjection(db, threadId, runId)[runId];
      const old = items?.get(timelineItemKey(entry));
      if (old && (!entry.finishedAt || old.finishedAt)) return old;
      const item = { kind: entry.kind, refId: entry.refId, seq: old?.seq ?? (items?.size ?? 0) + 1,
        startedAt: old?.startedAt ?? entry.startedAt, ...(entry.finishedAt && { finishedAt: entry.finishedAt }) };
      appendThreadEvent(db, threadId, { kind: "timelineItemRecorded", runId, item }, item.finishedAt ?? item.startedAt);
      return item;
    }),
    recordPlanSnapshot: ({ threadId, runId, attemptId, providerSessionId, providerThreadId, providerTurnId, plan, at }) => withWriteTx(db, db => {
      if (records.blocked(threadId)) return null;
      const parsed = livePlanSchema.safeParse(plan);
      if (!parsed.success) return null;
      const owned = db.select({ id: attempts.id }).from(attempts)
        .innerJoin(runs, eq(attempts.runId, runs.id))
        .where(and(eq(attempts.id, attemptId), eq(attempts.runId, runId), eq(runs.threadId, threadId),
          eq(attempts.providerSessionId, providerSessionId), eq(attempts.providerThreadId, providerThreadId),
          or(isNull(attempts.providerTurnId), eq(attempts.providerTurnId, providerTurnId)),
          eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.nativeOutcome),
          isNull(attempts.lostAt), isNull(runs.finishedAt)))
        .get();
      if (!owned) return null;
      const existing = planProjection(db, threadId, runId)[attemptId];
      if (existing && JSON.stringify(existing.plan) === JSON.stringify(parsed.data)) return existing;
      const revision = (existing?.revision ?? 0) + 1;
      appendThreadEvent(db, threadId, { kind: "planUpdated", runId, attemptId, revision, plan: parsed.data }, at);
      return { runId, attemptId, revision, plan: parsed.data, updatedAt: at };
    }),
    claimNext: (at, options) => withWriteTx(db, db => {
      const candidates = db.select({
        inputId: threadInputs.id,
        managed: threads.readOnly,
        sourceKind: threadInputs.sourceKind,
        references: threadInputs.referencesJson,
        runId: runs.id,
        threadId: runs.threadId,
        prompt: threadInputs.prompt,
        attachmentRefs: threadInputs.attachmentsJson,
        firstContext: runs.firstContextJson,
        originalResume: sql<number | null>`json_extract(${threadInputs.continuationJson}, '$.originalResume')`,
      })
        .from(threadInputs)
        .innerJoin(runs, eq(runs.inputId, threadInputs.id))
        .innerJoin(threads, eq(threadInputs.threadId, threads.id))
        .where(and(eq(runs.status, "queued"), eq(threadInputs.status, "queued"), isNull(threads.archivedAt),
          or(eq(threads.queueState, "active"), originalResume)))
        .orderBy(runs.createdAt, runs.id).all();

      for (const next of candidates) {
        if (next.managed && !db.select({ id: delegations.id }).from(delegations).where(and(
          eq(delegations.childThreadId, next.threadId), eq(delegations.boundRunId, next.runId),
          isNull(delegations.boundAttemptId), isNull(delegations.settledAt), isNull(delegations.cancelRequestedAt),
          inArray(delegations.status, ["queued", "recovering"]),
        )).get()) continue;
        if (next.firstContext.policy.runtimeMode !== "read-only" && options?.isWriterBlockedForCwd?.(next.firstContext.policy.cwd)) {
          continue;
        }
        if (options?.canClaim && !options.canClaim(next.firstContext)) continue;
        if (!admitCheckout(db, next.runId, next.firstContext.policy)) continue;
        const claimed = db.update(threadInputs).set({ status: "dispatched", targetRunId: next.runId, updatedAt: at })
          .where(and(eq(threadInputs.id, next.inputId), eq(threadInputs.status, "queued"))).run();
        if (claimed.changes) {
          if (next.sourceKind === "delegation_result") claimNotifications(db, next.inputId, next.runId, at);
          const starting = db.update(delegations).set({ status: "starting", updatedAt: at })
            .where(and(eq(delegations.boundRunId, next.runId), eq(delegations.status, "queued"))).returning().get();
          if (starting) publishDelegationEvent(db, starting, at);
          return {
            inputId: next.inputId,
            references: next.references,
            runId: next.runId,
            threadId: next.threadId,
            prompt: next.prompt,
            attachmentRefs: next.attachmentRefs,
            firstContext: projectRunContext(next.firstContext),
            ...(next.originalResume === 1 && { originalResume: true as const }),
          };
        }
      }
      return null;
    }, { source: "runtime", stage: "claim_next_tx" }),
    sharedCheckout: runId => getRun(runId)?.sharedCheckout !== false,
    failPreparation: ({ runId, at, error }) => withWriteTx(db, db => {
      const run = getRun(runId);
      if (run?.status !== "queued" || db.select({ id: attempts.id }).from(attempts).where(eq(attempts.runId, runId)).get()) return;
      const child = db.select().from(delegations).where(eq(delegations.boundRunId, runId)).get();
      const built = buildRunAdoptionAndReceipt(db, run, "failed", undefined, { boundAttemptId: null });
      if (child) {
        if (!settleDelegationCas(db, { delegationId: child.id, boundRunId: runId, boundAttemptId: null },
          { status: "failed", errorMessage: error.message, ...(error.code && { errorCode: error.code }), actualTargetJson: null, ...(built.adoption && { adoption: built.adoption }) }, at)) return;
      }
      updateRun(db, run, "failed", at, { ...error, params: { ...error.params, dispatch: "notSent" } }, undefined, undefined, built);
      if (!child && admittedUserInput(db, run)) pauseForPreflight(db, run.threadId, at);
      touch(run.threadId, at);
    }),
    recordIntent: ({ threadId, attempt, providerSessionId, correlationKey, continuity }) => withWriteTx(db, db => {
      const run = getRun(attempt.runId);
      if (run?.status !== "queued" || run.awaitingRequest || run.threadId !== threadId) return false;
      const thread = db.select().from(threads).where(eq(threads.id, threadId)).get();
      if (!thread || thread.archivedAt) return false;
      const at = attempt.dispatchedAt;
      if (!db.select().from(threadInputs).where(and(eq(threadInputs.id, run.inputId), eq(threadInputs.status, "dispatched"))).get() ||
        db.select().from(attempts).where(eq(attempts.runId, run.id)).get()) return false;
      const child = db.select().from(delegations).where(eq(delegations.boundRunId, run.id)).get();
      if (thread.readOnly && !child) return false;
      const admission = admittedUserInput(db, run);
      if (admission) {
        if (admission.runId !== null && thread.queueState === "paused") return false;
        const context = run.firstContextJson;
        const binding = normalizeThreadBinding(thread);
        const current = readWorkspaceBinding(db, binding);
        if (!isDeepStrictEqual(binding, normalizeThreadBinding(context)) ||
          (current.project && current.project.status !== "active") ||
          (binding.projectId !== null && (!current.project ||
            (binding.worktreeId !== null && current.slot?.projectId !== binding.projectId) ||
            (current.slot?.checkoutPath ?? current.project.workspaceRoot) !== context.checkout?.root)) ||
          (current.slot?.readonly && context.policy.runtimeMode !== "read-only")) return false;
      }
      if (child && (child.childThreadId !== threadId || child.boundAttemptId || child.settledAt || child.cancelRequestedAt ||
        (child.status !== "starting" && child.status !== "recovering"))) return false;
      const binding = { instanceId: attempt.instanceId, providerThreadId: attempt.providerThreadId };
      db.insert(bindings).values({ threadId, ...binding, updatedAt: at }).onConflictDoUpdate({
        target: [bindings.threadId, bindings.instanceId], set: { providerThreadId: binding.providerThreadId, updatedAt: at },
      }).run();
      db.insert(attempts).values(attemptToRow(attempt, { providerSessionId, correlationKey: correlationKey ?? null })).run();
      if (child) {
        const bound = db.update(delegations).set({ boundAttemptId: attempt.id, updatedAt: at })
          .where(eq(delegations.id, child.id)).returning().get();
        if (bound) publishDelegationEvent(db, bound, at);
      }
      if (continuity) {
        appendThreadEvent(db, threadId, {
          kind: "systemMarkerRecorded",
          marker: {
            markerKind: "context_handoff",
            runId: attempt.runId,
            attemptId: attempt.id,
            instanceId: attempt.instanceId,
            providerThreadId: attempt.providerThreadId,
            materialMode: continuity.materialMode,
            sessionReused: continuity.sessionReused,
            ...(continuity.previousRunId && { previousRunId: continuity.previousRunId }),
            ...(continuity.previousInstanceId && { previousInstanceId: continuity.previousInstanceId }),
            ...(continuity.previousProviderThreadId && { previousProviderThreadId: continuity.previousProviderThreadId }),
            ...(continuity.coveredThroughInputId !== undefined && { coveredThroughInputId: continuity.coveredThroughInputId }),
            ...(continuity.gapSummary && { gapSummary: continuity.gapSummary }),
          },
        }, at, continuity.basis);
      }
      appendThreadEvent(db, threadId, { kind: "bindingUpdated", binding }, at);
      appendThreadEvent(db, threadId, { kind: "attemptUpdated", attempt }, at);
      touch(threadId, at);
      return true;
    }, { source: "runtime", stage: "record_intent_tx" }),
    recordFact: ({ runId, attemptId, fact, at, resultBody }) => withWriteTx(db, db => {
      const row = db.select().from(attempts).where(and(eq(attempts.id, attemptId), eq(attempts.runId, runId))).get();
      if (!row || row.dispatchKind !== "possiblyDelivered" || row.nativeOutcome !== null) return;
      const run = getRun(runId)!;
      const old = rowToAttempt(row);
      let attempt: Attempt;
      let status: "running" | "failed" | "cancelled" | "succeeded";
      let error: ErrorInfo | undefined;
      if (fact.kind === "identified" || fact.kind === "terminal") {
        if (row.providerTurnId !== null && (row.providerTurnId !== fact.turnId || (fact.kind === "identified" && (row.nativeStartedAt !== null || fact.startedAt === null)))) return;
        attempt = { ...old, native: { ...fact, startedAt: row.nativeStartedAt ?? fact.startedAt }, ...(fact.usage ? { usage: fact.usage } : {}) };
        status = fact.kind === "identified" ? "running" : fact.outcome === "completed" ? "succeeded" : fact.outcome === "failed" ? "failed" : "cancelled";
        if (fact.kind === "terminal") error = fact.error;
      } else {
        if (row.lostAt !== null || (fact.kind !== "possiblyDelivered" && row.providerTurnId !== null)) return;
        attempt = { ...old, dispatch: fact };
        status = "failed";
        error = fact.kind === "possiblyDelivered" ? { code: fact.loss.reason, message: fact.loss.reason === "ackLost" ? "未收到 Provider 启动回执，连接已关闭" : "Provider 运行连接已中断" } : fact.error;
      }
      const child = db.select().from(delegations).where(eq(delegations.boundRunId, runId)).get();
      const adoptedSkills = fact.kind === "terminal" ? fact.adoptedSkills : undefined;
      let settledBuilt: ReturnType<typeof buildRunAdoptionAndReceipt> | undefined;
      if (child && fact.kind !== "identified") {
        const outcome = fact.kind === "possiblyDelivered" ? "child_exited" : status === "succeeded" ? "completed"
          : status === "cancelled" ? "interrupted" : "failed";
        const confirmed = isAttemptConfirmed(attempt);
        settledBuilt = buildRunAdoptionAndReceipt(db, run, status, adoptedSkills, { attempt });
        const won = settleDelegationCas(db, { delegationId: child.id, boundRunId: runId, boundAttemptId: attemptId }, {
          status: outcome,
          ...(fact.kind === "terminal" && { turnId: fact.turnId, ...(resultBody && { resultBody }) }),
          ...(error?.code && { errorCode: error.code }), ...(error && { errorMessage: error.message }),
          ...(status === "cancelled" && { errorCode: "nativeInterrupted" }),
          actualTargetJson: confirmed ? JSON.stringify(run.firstContextJson.selection) : null,
          ...(settledBuilt.adoption && { adoption: settledBuilt.adoption }),
        }, at);
        if (!won) return;
      } else if (child) {
        if (child.boundAttemptId !== attemptId || child.settledAt) return;
        const running = db.update(delegations).set({
          status: "running",
          actualTargetJson: JSON.stringify(run.firstContextJson.selection),
          updatedAt: at,
        }).where(and(
          eq(delegations.id, child.id),
          or(
            inArray(delegations.status, ["starting", "recovering"]),
            and(eq(delegations.status, "running"), isNull(delegations.actualTargetJson)),
          ),
        )).returning().get();
        if (running) publishDelegationEvent(db, running, at);
      }
      db.update(attempts).set(attemptToRow(attempt, row)).where(eq(attempts.id, row.id)).run();
      appendThreadEvent(db, run.threadId, { kind: "attemptUpdated", attempt }, at);
      if (run.status === "queued" || (run.status === "running" && status !== "running")) {
        updateRun(db, run, status, at, error, adoptedSkills, attempt, settledBuilt);
      }
      if (child && status !== "running") settleSteeredFollowUps(db, runId, at);
      if (!child && (fact.kind === "notSent" || fact.kind === "rejected" ||
        (fact.kind === "possiblyDelivered" && row.providerTurnId === null)) && admittedUserInput(db, run))
        pauseForPreflight(db, run.threadId, at);
      touch(run.threadId, at);
    }, { source: "runtime", stage: fact.kind === "identified" ? "record_identity_tx" : "record_settlement_tx" }),
    enqueueRestart: (source, prompt, cutoff, limit, enabled) => withWriteTx(db, db => {
      if (!enabled || hasOutstandingAnswer(db, source.runId)) return "skipped";
      const { runId, threadId, finishedAt: at } = source;
      const command = { scope: "system", commandId: "restart-continuation:" + runId, threadId };
      if (db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, command.scope),
        eq(commandReceipts.commandId, command.commandId))).get()) return "skipped";
      const thread = db.select().from(threads).where(eq(threads.id, threadId)).get();
      const latest = latestRun(threadId);
      const attempt = db.select().from(attempts).where(eq(attempts.runId, runId))
        .orderBy(desc(attempts.dispatchedAt), desc(attempts.id)).get();
      if (thread?.queueState !== "active" || thread.archivedAt !== null || db.select({ id: threadInputs.id }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.status, "queued"))).get()) return "skipped";
      const child = db.select().from(delegations).where(and(eq(delegations.childThreadId, threadId),
        eq(delegations.boundRunId, runId), inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]))).get();
      if (thread.readOnly && (!child || child.boundAttemptId !== attempt?.id || child.settledAt || child.cancelRequestedAt || thread.settledAt !== null || !latest || (latest.continuationRuntimeMode ?? latest.firstContextJson.policy.runtimeMode) !== child.runtimeMode)) return "skipped";
      if (source.awaitingRequest || (!thread.readOnly && blocked(thread, false)) || latest?.id !== runId || latest.status !== "cancelled" || attempt?.cancelRequestedAt !== null) return "skipped";
      const input = db.select().from(threadInputs).where(eq(threadInputs.id, latest.inputId)).get()!;
      if (isMaintenanceCommand(input.prompt)) return "skipped";
      let ancestor = latest;
      for (let count = 1; ancestor.createdAt >= cutoff; count++) {
        const source = db.select().from(threadInputs).where(eq(threadInputs.id, ancestor.inputId)).get()?.continuationJson;
        if (source?.kind !== "restart_auto") break;
        if (count >= limit) return "limited";
        ancestor = getRun(source.sourceRunId)!;
      }
      if (child) {
        const awaitingRestart = db.update(delegations).set({ status: "awaiting_restart_continuation", updatedAt: at }).where(eq(delegations.id, child.id)).returning().get();
        if (awaitingRestart) publishDelegationEvent(db, awaitingRestart, at);
      }
      const inputId = continuation(db, latest, "restart_auto", prompt, at);
      db.insert(commandReceipts).values({ ...command, inputId, payloadHash: "restart_auto", createdAt: at }).run();
      touch(threadId, at);
      return "queued";
    }),
    recoverPreviousProcess: (at, continueQueue) => {
      recoverRequestAudits(db);
      return settleActiveRuns(at, continueQueue);
    },
    shutdownActiveRuns: settleActiveRuns,
  };
}
