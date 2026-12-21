import { observedWrite } from "./observed-write.ts";
import { claimNotifications, cancelNotificationBatch } from "./delegation-history.ts";
import { settleSteeredFollowUps, markDelegationConsumed, publishDelegationEvent, setDelegationBlocked, settleDelegationCas, settleStaleDelegation } from "./delegation-store.ts";
import { DELEGATION_ACTIVE_STATUSES } from "../../shared/ports/delegations.ts";
import { buildRunAdoptionAndReceipt, isAttemptConfirmed } from "./adoption-record.ts";
import { publishThreadState } from "./thread-read-store.ts";
import { canClaimCheckout, createQueueStore, pauseUnknownSteer, pendingQueuedInput } from "./queue-store.ts";
import { ACTIVE_RUN_STATUSES, LOCAL_COMMAND_SCOPE, timelineItemKey, type ErrorInfo, type Run, type Attempt } from "@workloom/contracts";
import { and, or, desc, eq, sql, inArray, isNull } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { isMaintenanceCommand } from "@workloom/contracts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import type { HostExecutionStore, RestartCandidate } from "../../shared/ports/runtime-stores.ts";
import { type WriteTxDb, type SqliteDb, withWriteTx } from "../sqlite.ts";
import { rowToAttempt, attemptToRow } from "./attempt-row.ts";
import { recoverPendingCancellations } from "./cancellation-store.ts";
import { appendThreadEvent, timelineProjection } from "./thread-events.ts";
import {
  bindDeliverableAssociation,
  checkInputResponsibilityStale,
  reconcileQueuedDelegationNotifications,
  resolveDelegationAssociation,
  resolveInputAssociation,
} from "./responsibility-store.ts";
import { normalizeThreadBinding } from "./workspace-store.ts";
import { delegations, commandReceipts, attempts, continuityFacts, threadInputs, runs, threadProviderBindings as bindings, threads } from "./schema.ts";

export function createRuntimeExecutionStore(db: SqliteDb): HostExecutionStore {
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
    const base = { inputId: row.inputId, id: row.id, threadId: row.threadId, createdAt: row.createdAt, firstContext: row.firstContextJson };
    const startedAt = row.startedAt ?? at;
    const timing = row.startedAt === null ? {} : { startedAt };
    const run: Run = status === "running" ? { ...base, status, startedAt }
      : status === "succeeded" ? { ...base, status, startedAt, finishedAt: at, result }
      : status === "failed" ? { ...base, status, ...timing, finishedAt: at, error: error ?? { message: "Provider turn failed" } }
      : { ...base, status, ...timing, finishedAt: at };
    db.update(runs).set({ status, startedAt: run.startedAt ?? null, finishedAt: status === "running" ? null : at,
      ...(status !== "running" && { awaitingRequest: false }),
      resultJson: status === "succeeded" ? JSON.stringify(result) : null, errorCode: run.status === "failed" ? (error?.code ?? null) : null,
      errorMessage: run.status === "failed" ? run.error.message : null }).where(eq(runs.id, row.id)).run();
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
  const settleActiveRuns = (at: string) => withWriteTx(db, db => {
    recoverPendingCancellations(db, at);
    const cancelled = db.update(threadInputs).set({ status: "cancelled", updatedAt: at })
      .where(and(eq(threadInputs.status, "queued"), or(
        sql`json_extract(${threadInputs.continuationJson}, '$.kind') = 'restart_auto'`,
        inArray(threadInputs.id, db.select({ id: runs.inputId }).from(runs).where(inArray(runs.status, [...ACTIVE_RUN_STATUSES])))))).returning({ id: threadInputs.id }).all();
    for (const input of cancelled) cancelNotificationBatch(db, input.id, at);
    for (const row of db.select().from(threadInputs).where(and(eq(threadInputs.status, "queued"), sql`${threadInputs.targetRunId} IS NOT NULL`)).all()) {
      pauseUnknownSteer(db, row.id, row.threadId, at);
    }
    const affected = new Set<string>();
    const unresolved = db.select({ attempt: attempts, run: runs }).from(attempts)
      .innerJoin(runs, eq(attempts.runId, runs.id)).where(and(eq(attempts.dispatchKind, "possiblyDelivered"),
        isNull(attempts.nativeOutcome), isNull(attempts.lostAt))).orderBy(attempts.dispatchedAt, attempts.id).all();
    for (const { attempt, run } of unresolved) {
      const loss = { lossReason: "hostRestart", lostAt: at } as const;
      db.update(attempts).set(loss).where(eq(attempts.id, attempt.id)).run();
      appendThreadEvent(db, run.threadId, { kind: "attemptUpdated", attempt: rowToAttempt({ ...attempt, ...loss }) }, at);
      affected.add(run.threadId);
    }
    const candidates: RestartCandidate[] = [];
    for (const run of db.select().from(runs).where(inArray(runs.status, [...ACTIVE_RUN_STATUSES])).orderBy(runs.createdAt, runs.id).all()) {
      if (run.status === "running" && db.select().from(bindings).where(and(eq(bindings.threadId, run.threadId),
        eq(bindings.instanceId, run.firstContextJson.selection.instanceId))).get()?.providerThreadId) {
        candidates.push({ runId: run.id, threadId: run.threadId, firstContext: run.firstContextJson, createdAt: run.createdAt, finishedAt: at, awaitingRequest: run.awaitingRequest });
      }
      updateRun(db, run, "cancelled", at);
      affected.add(run.threadId);
    }
    for (const threadId of affected) touch(threadId, at);
    return candidates;
  }, { source: "runtime", stage: "settle_active_tx" });
  const latestRun = (threadId: string) => db.select().from(runs).where(eq(runs.threadId, threadId)).orderBy(desc(runs.createdAt), sql`rowid DESC`).get();
  function blocked(threadId: string, pending: boolean) {
    const thread = db.select().from(threads).where(eq(threads.id, threadId)).get();
    if (!thread) throw new RuntimeError("Thread:NotFound");
    if (thread.archivedAt !== null) throw new RuntimeError("Thread:Archived");
    if (thread.readOnly && !(thread.queueState === "paused" && db.select().from(delegations)
      .where(eq(delegations.childThreadId, threadId)).get())) throw new RuntimeError("Thread:ReadOnly");
    if (thread.settledAt !== null) return "settled" as const;
    if (db.select().from(runs).where(and(eq(runs.threadId, threadId), inArray(runs.status, [...ACTIVE_RUN_STATUSES]))).get()) return "busy" as const;
    if (pending) return "pending_request" as const;
    return null;
  }
  function continuation(db: WriteTxDb, run: typeof runs.$inferSelect, kind: "manual_resume" | "restart_auto", prompt: string, at: string) {
    const id = randomUUID();
    const { projectId, worktreeId, selection, policy: { runtimeMode, interactionMode } } = run.firstContextJson;
    const expectedBindingJson = normalizeThreadBinding({ projectId, worktreeId });
    db.insert(threadInputs).values({ id, threadId: run.threadId, prompt, sourceKind: "continuation", continuationJson: { kind, sourceRunId: run.id },
      deliveryMode: "queue", status: "queued", position: 0, expectedBindingJson, selectionJson: selection, policyJson: { runtimeMode, interactionMode },
      attachmentsJson: [], createdAt: at, updatedAt: at }).run();
    const boundDelegation = db.select({ id: delegations.id, parentRunId: delegations.parentRunId, parentThreadId: delegations.parentThreadId })
      .from(delegations).where(eq(delegations.boundRunId, run.id)).get();
    const inheritedAssoc = boundDelegation
      ? resolveDelegationAssociation(db, boundDelegation)
      : resolveInputAssociation(db, run.inputId);
    if (inheritedAssoc) {
      bindDeliverableAssociation(
        db,
        "input",
        id,
        inheritedAssoc.deliverableRef,
        boundDelegation?.parentThreadId ?? run.threadId,
        at,
        inheritedAssoc.deliverableVersion,
      );
    }
    appendThreadEvent(db, run.threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "continuation_notice",
      inputId: id, continuation: { kind, sourceRunId: run.id } } }, at);
    return id;
  }
  return {
    resumeThread: (threadId, commandId, prompt, at, pending, options) => withWriteTx(db, db => {
      const scope = "resume";
      const receipt = db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, scope), eq(commandReceipts.commandId, commandId))).get();
      if (receipt) {
        if (receipt.threadId !== threadId) return { kind: "commandConflict" };
        if (receipt.payloadHash === "resumed_queue" || receipt.payloadHash === "manual_resume") {
          return { kind: receipt.payloadHash, inputId: receipt.inputId };
        }
        return { kind: "commandConflict" };
      }
      const reason = blocked(threadId, pending);
      if (reason) return { kind: "blocked", reason };
      const head = db.select().from(threadInputs).where(and(eq(threadInputs.threadId, threadId), pendingQueuedInput(db)))
        .orderBy(threadInputs.position, threadInputs.createdAt, threadInputs.id).get();
      const kind = head ? "resumed_queue" : "manual_resume";
      let inputId;
      if (head) {
        const thread = db.select().from(threads).where(eq(threads.id, threadId)).get();
        if (thread?.queueState !== "paused") return { kind: "blocked", reason: "queue_active" };
        inputId = head.id;
        if (head.sourceKind === "delegation_result") {
          const reconciled = reconcileQueuedDelegationNotifications(db, { inputId: head.id }, at);
          if (reconciled.cancelledInputIds.includes(head.id)) {
            if (reconciled.firstStale) {
              appendThreadEvent(db, threadId, {
                kind: "systemMarkerRecorded",
                marker: {
                  markerKind: "stale_responsibility_blocked",
                  deliverableRef: reconciled.firstStale.deliverableRef,
                  expectedVersion: reconciled.firstStale.expectedVersion,
                  currentOwnerThreadId: reconciled.firstStale.currentOwnerThreadId,
                  currentVersion: reconciled.firstStale.currentVersion,
                  source: "manual_resume",
                  inputId: head.id,
                },
              }, at);
            }
            const hasMore = !!db.select({ id: threadInputs.id }).from(threadInputs)
              .where(and(eq(threadInputs.threadId, threadId), pendingQueuedInput(db))).get();
            if (!hasMore) {
              db.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at }).where(eq(threads.id, threadId)).run();
            }
            publishThreadState(db, threadId, at);
            return {
              kind: "blocked",
              reason: "stale_responsibility",
              message: reconciled.firstStale
                ? `交付物 ${reconciled.firstStale.deliverableRef} 责任已移交或结案，已取消过期成员回执，未恢复旧写入。`
                : "队首成员回执对应的交付责任已移交或结案，已取消过期回执。",
            };
          }
        }
        const childForHead = thread.readOnly ? db.select().from(delegations).where(and(
          eq(delegations.childThreadId, threadId),
          head.continuationJson?.sourceRunId
            ? eq(delegations.boundRunId, head.continuationJson.sourceRunId)
            : eq(delegations.followUpInputId, head.id),
          inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]),
        )).get() : undefined;
        const staleHead = checkInputResponsibilityStale(
          db,
          head.id,
          threadId,
          undefined,
          childForHead ?? null,
          childForHead?.runtimeMode ?? head.policyJson?.runtimeMode,
        );
        if (staleHead.stale) {
          cancelNotificationBatch(db, head.id, at);
          const message = `交付物 ${staleHead.deliverableRef} 责任已移交或结案，已拒绝旧责任恢复。`;
          db.update(threadInputs).set({
            status: "cancelled",
            lastPreflightErrorJson: {
              code: "Runtime:PolicyNotAllowed",
              message,
            },
            updatedAt: at,
          }).where(eq(threadInputs.id, head.id)).run();
          if (childForHead) {
            settleStaleDelegation(db, childForHead, staleHead, at);
          }
          appendThreadEvent(db, threadId, {
            kind: "systemMarkerRecorded",
            marker: {
              markerKind: "stale_responsibility_blocked",
              deliverableRef: staleHead.deliverableRef,
              expectedVersion: staleHead.expectedVersion,
              currentOwnerThreadId: staleHead.currentOwnerThreadId,
              currentVersion: staleHead.currentVersion,
              source: "manual_resume",
              inputId: head.id,
            },
          }, at);
          const hasMore = !!db.select({ id: threadInputs.id }).from(threadInputs)
            .where(and(eq(threadInputs.threadId, threadId), pendingQueuedInput(db))).get();
          if (!hasMore) {
            db.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at }).where(eq(threads.id, threadId)).run();
          }
          publishThreadState(db, threadId, at);
          return { kind: "blocked", reason: "stale_responsibility", message };
        }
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
        const currentBinding = normalizeThreadBinding(thread);
        db.update(threadInputs).set({ lastPreflightErrorJson: null, expectedBindingJson: currentBinding, updatedAt: at })
          .where(eq(threadInputs.id, inputId)).run();
      } else {
        const latest = latestRun(threadId);
        if (!latest || (latest.status !== "failed" && latest.status !== "cancelled")) return { kind: "blocked", reason: "no_interrupted_run" };
        const staleLatest = checkInputResponsibilityStale(
          db,
          latest.inputId,
          threadId,
          latest.id,
          null,
          latest.firstContextJson.policy.runtimeMode,
        );
        if (staleLatest.stale) {
          const message = `交付物 ${staleLatest.deliverableRef} 责任已移交或结案，原线程不能恢复写入权限。`;
          appendThreadEvent(db, threadId, {
            kind: "systemMarkerRecorded",
            marker: {
              markerKind: "stale_responsibility_blocked",
              deliverableRef: staleLatest.deliverableRef,
              expectedVersion: staleLatest.expectedVersion,
              currentOwnerThreadId: staleLatest.currentOwnerThreadId,
              currentVersion: staleLatest.currentVersion,
              source: "manual_resume",
              inputId: latest.inputId,
              runId: latest.id,
            },
          }, at);
          touch(threadId, at);
          return { kind: "blocked", reason: "stale_responsibility", message };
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
        inputId = continuation(db, latest, "manual_resume", prompt, at);
      }
      db.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at }).where(eq(threads.id, threadId)).run();
      publishThreadState(db, threadId, at);
      db.insert(commandReceipts).values({ scope, commandId, threadId, inputId, payloadHash: kind, createdAt: at }).run();
      return { kind, inputId };
    }),
    ...createQueueStore(db),
    setAwaitingRequest: ({ runId, awaiting, answerable, at = new Date().toISOString() }) => withWriteTx(db, db => {
      setDelegationBlocked(db, runId, awaiting, at, answerable);
      db.update(runs).set({ awaitingRequest: awaiting })
        .where(and(eq(runs.id, runId), inArray(runs.status, [...ACTIVE_RUN_STATUSES]))).run();
    }),
    recordAttemptUsage: ({ runId, attemptId, usage }) => withWriteTx(db, db => {
      db.update(attempts).set({ usageJson: usage })
        .where(and(eq(attempts.id, attemptId), eq(attempts.runId, runId))).run();
    }),
    recordCompaction: ({ threadId, instanceId, providerThreadId, runId, attemptId, providerTurnId, compactionId, phase, capability, summary, errorMessage, at }) => observedWrite(db, (db, decided) => {
      if (!db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()) return false;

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
    recordTimelineItem: (runId, entry) => withWriteTx(db, db => {
      const threadId = getRun(runId)!.threadId;
      const items = timelineProjection(db, threadId, runId)[runId];
      const old = items?.get(timelineItemKey(entry));
      if (old && (!entry.finishedAt || old.finishedAt)) return old;
      const item = { kind: entry.kind, refId: entry.refId, seq: old?.seq ?? (items?.size ?? 0) + 1,
        startedAt: old?.startedAt ?? entry.startedAt, ...(entry.finishedAt && { finishedAt: entry.finishedAt }) };
      appendThreadEvent(db, threadId, { kind: "timelineItemRecorded", runId, item }, item.finishedAt ?? item.startedAt);
      return item;
    }),
    claimNext: (at, options) => withWriteTx(db, db => {
      const candidates = db.select({
        inputId: threadInputs.id,
        sourceKind: threadInputs.sourceKind,
        references: threadInputs.referencesJson,
        runId: runs.id,
        threadId: runs.threadId,
        prompt: threadInputs.prompt,
        attachmentRefs: threadInputs.attachmentsJson,
        firstContext: runs.firstContextJson,
      })
        .from(threadInputs)
        .innerJoin(runs, eq(runs.inputId, threadInputs.id))
        .innerJoin(threads, eq(threadInputs.threadId, threads.id))
        .where(and(eq(runs.status, "queued"), eq(threadInputs.status, "queued"), eq(threads.queueState, "active"), isNull(threads.archivedAt), canClaimCheckout(db)))
        .orderBy(runs.createdAt, runs.id).all();

      for (const next of candidates) {
        let prompt = next.prompt;
        if (next.sourceKind === "delegation_result") {
          const reconciled = reconcileQueuedDelegationNotifications(db, { inputId: next.inputId }, at);
          if (reconciled.cancelledInputIds.includes(next.inputId)) continue;
          if (reconciled.changed) {
            const refreshed = db.select({ prompt: threadInputs.prompt }).from(threadInputs).where(eq(threadInputs.id, next.inputId)).get();
            if (!refreshed) continue;
            prompt = refreshed.prompt;
          }
        }
        const boundDelegation = db.select().from(delegations)
          .where(and(
            or(eq(delegations.boundRunId, next.runId), eq(delegations.followUpInputId, next.inputId)),
            inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]),
          )).get();
        const stale = checkInputResponsibilityStale(
          db,
          next.inputId,
          next.threadId,
          next.runId,
          boundDelegation ?? null,
          next.firstContext.policy.runtimeMode,
        );
        if (stale.stale) {
          cancelNotificationBatch(db, next.inputId, at);
          db.update(threadInputs).set({
            status: "cancelled",
            lastPreflightErrorJson: {
              code: "Runtime:PolicyNotAllowed",
              message: `交付物 ${stale.deliverableRef} 责任已移交或结案，已拒绝旧责任派发，未冻结本线程其余工作。`,
            },
            updatedAt: at,
          }).where(eq(threadInputs.id, next.inputId)).run();
          const cancelledRun = db.update(runs).set({ status: "cancelled", finishedAt: at })
            .where(and(eq(runs.id, next.runId), eq(runs.status, "queued"))).returning().get();
          if (cancelledRun) {
            appendThreadEvent(db, cancelledRun.threadId, { kind: "runUpdated", run: {
              id: cancelledRun.id,
              inputId: cancelledRun.inputId,
              threadId: cancelledRun.threadId,
              createdAt: cancelledRun.createdAt,
              firstContext: cancelledRun.firstContextJson,
              status: "cancelled",
              finishedAt: at,
            } }, at);
          }
          if (boundDelegation) {
            settleStaleDelegation(db, boundDelegation, stale, at);
          }
          appendThreadEvent(db, next.threadId, {
            kind: "systemMarkerRecorded",
            marker: {
              markerKind: "stale_responsibility_blocked",
              deliverableRef: stale.deliverableRef,
              expectedVersion: stale.expectedVersion,
              currentOwnerThreadId: stale.currentOwnerThreadId,
              currentVersion: stale.currentVersion,
              source: "claim_next",
              inputId: next.inputId,
              runId: next.runId,
            },
          }, at);
          touch(next.threadId, at);
          continue;
        }
        if (next.firstContext.policy.runtimeMode !== "read-only" && options?.isWriterBlockedForCwd?.(next.firstContext.policy.cwd)) {
          continue;
        }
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
            prompt,
            attachmentRefs: next.attachmentRefs,
            firstContext: next.firstContext,
          };
        }
      }
      return null;
    }, { source: "runtime", stage: "claim_next_tx" }),
    failPreparation: ({ runId, at, error }) => withWriteTx(db, db => {
      const run = getRun(runId);
      if (run?.status !== "queued" || db.select().from(attempts).where(and(eq(attempts.runId, runId),
        eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.nativeOutcome))).get()) return;
      const child = db.select().from(delegations).where(eq(delegations.boundRunId, runId)).get();
      const built = buildRunAdoptionAndReceipt(db, run, "failed", undefined, { boundAttemptId: null });
      if (child) {
        if (!settleDelegationCas(db, { delegationId: child.id, boundRunId: runId, boundAttemptId: null },
          { status: "failed", errorMessage: error.message, ...(error.code && { errorCode: error.code }), actualTargetJson: null, ...(built.adoption && { adoption: built.adoption }) }, at)) return;
      }
      updateRun(db, run, "failed", at, error, undefined, undefined, built);
      touch(run.threadId, at);
    }),
    recordIntent: ({ threadId, attempt, providerSessionId, correlationKey, continuity }) => withWriteTx(db, db => {
      const run = getRun(attempt.runId);
      if (run?.status !== "queued" || run.threadId !== threadId) return false;
      if (db.select().from(threads).where(eq(threads.id, threadId)).get()?.archivedAt) return false;
      const at = attempt.dispatchedAt;
      if (!db.select().from(threadInputs).where(and(eq(threadInputs.id, run.inputId), eq(threadInputs.status, "dispatched"))).get() ||
        db.select().from(attempts).where(eq(attempts.runId, run.id)).get()) return false;
      const child = db.select().from(delegations).where(eq(delegations.boundRunId, run.id)).get();
      if (child && child.status !== "starting" && child.status !== "recovering") return false;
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
      touch(run.threadId, at);
    }, { source: "runtime", stage: fact.kind === "identified" ? "record_identity_tx" : "record_settlement_tx" }),
    enqueueRestart: (source, prompt, cutoff, limit, enabled) => withWriteTx(db, db => {
      if (!enabled) return "skipped";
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
      if (thread.readOnly && (!child || thread.settledAt !== null || !latest || latest.firstContextJson.policy.runtimeMode !== child.runtimeMode)) return "skipped";
      if (source.awaitingRequest || (!thread.readOnly && blocked(threadId, false)) || latest?.id !== runId || latest.status !== "cancelled" || attempt?.cancelRequestedAt !== null) return "skipped";
      const input = db.select().from(threadInputs).where(eq(threadInputs.id, latest.inputId)).get()!;
      if (isMaintenanceCommand(input.prompt)) return "skipped";
      const staleRestart = checkInputResponsibilityStale(
        db,
        latest.inputId,
        threadId,
        latest.id,
        child ?? null,
        latest.firstContextJson.policy.runtimeMode,
      );
      if (staleRestart.stale) {
        if (child) {
          settleStaleDelegation(db, child, staleRestart, at);
        }
        appendThreadEvent(db, threadId, {
          kind: "systemMarkerRecorded",
          marker: {
            markerKind: "stale_responsibility_blocked",
            deliverableRef: staleRestart.deliverableRef,
            expectedVersion: staleRestart.expectedVersion,
            currentOwnerThreadId: staleRestart.currentOwnerThreadId,
            currentVersion: staleRestart.currentVersion,
            source: "restart_auto",
            inputId: latest.inputId,
            runId: latest.id,
          },
        }, at);
        return "skipped";
      }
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
    recoverPreviousProcess: settleActiveRuns,
    shutdownActiveRuns: settleActiveRuns,
  };
}
