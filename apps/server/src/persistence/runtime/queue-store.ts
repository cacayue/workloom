import { observedWrite } from "./observed-write.ts";
import { claimNotifications, cancelNotificationBatch } from "./delegation-history.ts";
import { cancelPendingFollowUp, settleSteeredFollowUps, publishDelegationEvent, settleDelegationCas } from "./delegation-store.ts";
import { checkCitations, citationsOf } from "./citation-source.ts";
import { checkReferences } from "./thread-reference.ts";
import { toThreadInput } from "./input-row.ts";
import { publishThreadState } from "./thread-read-store.ts";
import { ACTIVE_RUN_STATUSES, CITATION_VERSION, canSteerPrompt, executionMentionKey, executionTargetKey, extractExecutionRefsFromFragments, extractThreadRefsFromFragments, validatePromptFragmentsConsistency } from "@workloom/contracts";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { or, sql, and, eq, inArray, isNotNull, isNull, ne, notInArray, notExists } from "drizzle-orm";
import type { ExecutionMentionMarkerEntry, PromptFragment, ResumeTarget, Run, ThreadInput } from "@workloom/contracts";
import type { HostExecutionStore } from "../../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { type WriteTxDb, type SqliteDb, withWriteTx } from "../sqlite.ts";
import { agentPresets, attempts, commandReceipts, continuityAnchors, crews, delegations, runs, threadEvents, threadInputs as inputs, threads } from "./schema.ts";
import { appendThreadEvent, invalidateBoard } from "./thread-events.ts";
import { managedChild, normalizeThreadBinding, readWorkspaceBinding } from "./workspace-store.ts";
import { executionCursor } from "./execution-outcome-store.ts";

function directoryKey(path: string) {
  try { return realpathSync(path); } catch { return resolve(path); }
}

// Called inside the same write transaction as the input's dispatched transition.
export function checkoutWriters(db: WriteTxDb, cwd: string) {
  const key = directoryKey(cwd);
  return db.select({ id: runs.id, cwd: sql<string>`json_extract(${runs.firstContextJson}, '$.policy.cwd')`,
    cleanup: delegations.cleanupState }).from(runs).innerJoin(inputs, eq(runs.inputId, inputs.id))
    .leftJoin(delegations, eq(delegations.boundRunId, runs.id))
    .where(and(or(inArray(runs.status, [...ACTIVE_RUN_STATUSES]), eq(delegations.cleanupState, "pending")),
      eq(inputs.status, "dispatched"), sql`json_extract(${runs.firstContextJson}, '$.policy.runtimeMode') <> 'read-only'`))
    .all().filter(row => directoryKey(row.cwd) === key);
}

export function admitCheckout(db: WriteTxDb, runId: string, policy: NonNullable<Run["firstContext"]>["policy"]) {
  if (policy.runtimeMode === "read-only") return true;
  const writers = checkoutWriters(db, policy.cwd);
  if (writers.some(row => row.cleanup === "pending")) return false;
  if (writers.length) {
    db.update(runs).set({ sharedCheckout: true })
      .where(inArray(runs.id, [runId, ...writers.map(row => row.id)])).run();
  }
  return true;
}

/** Includes queued inbox messages reserved for an in-flight promotion; excludes direct steer commands. */
export function pendingQueuedInput(db: SqliteDb) {
  return and(eq(inputs.status, "queued"), ne(inputs.deliveryMode, "steer"),
    notExists(db.select().from(runs).where(eq(runs.inputId, inputs.id))));
}

// Check the scope the user saw inside the same transaction that releases it.
// A tail edit need not change the head, its position or even the wall-clock time.
export function matchesResumeTarget(db: WriteTxDb, expected: ResumeTarget, current: {
  thread: typeof threads.$inferSelect;
  latest: Pick<typeof runs.$inferSelect, "id" | "inputId"> | undefined;
  held: boolean;
  hasHead: boolean;
}) {
  const { thread, latest, held, hasHead } = current;
  if (thread.projectId !== expected.binding.projectId || thread.worktreeId !== expected.binding.worktreeId) return false;
  if (expected.kind === "manual_resume") return !held && !hasHead && latest?.id === expected.sourceRunId;
  if (expected.throughSeq > executionCursor(db, thread.id)) return false;
  if (thread.queuePauseReason !== expected.pauseReason) return false;
  if (expected.kind === "original_run") {
    if (held || latest?.id !== expected.sourceRunId || thread.queueState !== expected.queueState ||
      (hasHead && thread.queueState !== "paused")) return false;
  } else if ((!held && !hasHead) || thread.queueState !== "paused" ||
    (held ? latest?.id : null) !== expected.heldRunId) return false;

  const pending = pendingQueuedInput(db);
  const scope = db.select({ id: inputs.id, lastSeq: continuityAnchors.lastSeq }).from(inputs)
    .leftJoin(continuityAnchors, and(eq(continuityAnchors.threadId, inputs.threadId),
      eq(continuityAnchors.kind, "inputUpdated"), eq(continuityAnchors.subjectId, inputs.id)))
    .where(and(eq(inputs.threadId, thread.id), held && latest ? or(eq(inputs.id, latest.inputId), pending) : pending))
    .orderBy(inputs.position, inputs.createdAt, inputs.id).all();
  if (scope.some(item => item.lastSeq === null || item.lastSeq > expected.throughSeq)) return false;
  const ids = scope.filter(item => !held || item.id !== latest?.inputId).map(item => item.id);
  return isDeepStrictEqual(ids, expected.pendingInputIds);
}

export function pauseUnknownSteer(db: WriteTxDb, id: string, threadId: string, at: string) {
  db.update(inputs).set({ deliveryMode: "queue", updatedAt: at, lastPreflightErrorJson: {
    code: "Runtime:OutcomeUnknown", message: "未能确认插话是否送达，请核对后再恢复队列。",
  } }).where(eq(inputs.id, id)).run();
  pauseForPreflight(db, threadId, at);
}

export function pauseForPreflight(db: WriteTxDb, threadId: string, at: string) {
  const paused = db.update(threads).set({ queueState: "paused", queuePauseReason: "preflight_failed", updatedAt: at })
    .where(and(eq(threads.id, threadId), eq(threads.queueState, "active"))).run();
  if (paused.changes) publishThreadState(db, threadId, at);
}

function hasLegacyDelegationRequest(db: WriteTxDb, threadId: string, inputId: string): boolean {
  return !!db.select({ seq: threadEvents.seq }).from(threadEvents)
    .where(and(
      eq(threadEvents.threadId, threadId),
      eq(threadEvents.eventType, "systemMarkerRecorded"),
      sql`json_extract(${threadEvents.payloadJson}, '$.marker.markerKind') = 'delegation_requested'`,
      sql`json_extract(${threadEvents.payloadJson}, '$.marker.inputId') = ${inputId}`,
    )).limit(1).get();
}

function hasSteerBlockingTarget(db: WriteTxDb, threadId: string, row: typeof inputs.$inferSelect): boolean {
  return !!row.executionMentionsJson?.length || hasLegacyDelegationRequest(db, threadId, row.id);
}

function resolveMentionEntries(
  db: WriteTxDb,
  rawMentions: readonly ExecutionMentionMarkerEntry[],
  fallbackMentions: readonly ExecutionMentionMarkerEntry[],
  fallbackFragments: readonly PromptFragment[] | undefined,
): ExecutionMentionMarkerEntry[] {
  const knownLabels = new Map<string, string>();
  for (const frag of fallbackFragments ?? []) {
    if (frag.kind === "preset" && frag.label) knownLabels.set(`preset:${frag.presetId}`, frag.label);
    else if (frag.kind === "crew" && frag.label) knownLabels.set(`crew:${frag.crewId}`, frag.label);
    else if (frag.kind === "child_thread" && frag.label) knownLabels.set(`child_thread:${frag.childThreadId}`, frag.label);
    else if (frag.kind === "target" && frag.label) knownLabels.set(executionMentionKey({ kind: "target", target: frag.target }), frag.label);
  }
  for (const entry of fallbackMentions) {
    if (entry.label) knownLabels.set(executionMentionKey(entry), entry.label);
  }
  const seen = new Set<string>();
  const resolved: ExecutionMentionMarkerEntry[] = [];
  for (const entry of rawMentions) {
    const key = executionMentionKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    if (entry.label) {
      resolved.push(entry);
      continue;
    }
    let label = knownLabels.get(key);
    if (!label) {
      if (entry.kind === "preset") {
        label = db.select({ name: agentPresets.name }).from(agentPresets).where(eq(agentPresets.id, entry.presetId)).get()?.name;
      } else if (entry.kind === "crew") {
        label = db.select({ name: crews.name }).from(crews).where(eq(crews.id, entry.crewId)).get()?.name;
      } else if (entry.kind === "child_thread") {
        label = db.select({ title: threads.title }).from(threads).where(eq(threads.id, entry.childThreadId)).get()?.title;
      } else {
        label = `${entry.target.instanceId}/${entry.target.model}`;
      }
    }
    resolved.push(label ? { ...entry, label } : entry);
  }
  return resolved;
}

export function createQueueStore(db: SqliteDb): Pick<HostExecutionStore, "nextInput" | "finishPreflight" | "mutateInput" | "finishSteer"> {
  const queued = pendingQueuedInput(db);
  const order = [inputs.position, inputs.createdAt, inputs.id] as const;
  const inbox = (threadId: string) => db.select().from(inputs).where(and(queued, eq(inputs.threadId, threadId))).orderBy(...order).all();
  // An edit in the same clock tick must invalidate an earlier promotion.
  const nextRevision = (previous: string, at: string) =>
    Date.parse(at) > Date.parse(previous) ? at : new Date(Date.parse(previous) + 1).toISOString();
  const updatePositions = (rows: ReturnType<typeof inbox>, at: string) => rows.forEach((entry, position) => {
    if (entry.position !== position) db.update(inputs).set({ position, updatedAt: nextRevision(entry.updatedAt, at) }).where(eq(inputs.id, entry.id)).run();
  });
  function eligibleHead(threadId?: string, retryOnly = false, skipThreads?: ReadonlySet<string>) {
    const row = db.select({ input: inputs }).from(inputs).innerJoin(threads, eq(inputs.threadId, threads.id))
      .where(and(queued, threadId ? eq(threads.id, threadId) : undefined,
        skipThreads?.size ? notInArray(inputs.threadId, [...skipThreads]) : undefined,
        isNull(threads.archivedAt), isNull(threads.settledAt),
        retryOnly ? and(eq(threads.queueState, "paused"), eq(threads.queuePauseReason, "preflight_failed"), eq(threads.readOnly, false))
          : eq(threads.queueState, "active"),
        sql`not exists (select 1 from ${inputs} reserved
          where reserved.thread_id = ${threads.id} and reserved.status = 'queued' and reserved.target_run_id is not null)`,
        notExists(db.select().from(runs)
          .where(and(eq(runs.threadId, threads.id), inArray(runs.status, [...ACTIVE_RUN_STATUSES]))))))
      .orderBy(...order).get()?.input;
    // An uncertain steer reserves the head; never skip past it, even during recovery.
    return row && row.targetRunId === null ? toThreadInput(row) : null;
  }
  const nextInput: HostExecutionStore["nextInput"] = (skipThreads, retryThreadId) =>
    eligibleHead(retryThreadId, retryThreadId !== undefined, skipThreads);
  return {
    nextInput,
    finishPreflight: (head, result, at, pending = false, options) => observedWrite(db, (db, decided) => {
      if (!isDeepStrictEqual(eligibleHead(head.threadId, options?.retryOnly), head)) return null;
      const { threadId } = head;
      const prompt = head.prompt;
      const thread = db.select().from(threads).where(eq(threads.id, threadId)).get()!;
      const expected = db.select({ binding: inputs.expectedBindingJson }).from(inputs).where(eq(inputs.id, head.id)).get()?.binding;
      const currentBinding = normalizeThreadBinding(thread);
      const current = readWorkspaceBinding(db, currentBinding);
      const currentRoot = current.slot?.checkoutPath ?? current.project?.workspaceRoot;
      if (pending) {
        const { code, message } = new RuntimeError("Runtime:PendingRequestBlocksAction");
        result = { error: { code, message } };
      } else if (
        (expected && (!isDeepStrictEqual(normalizeThreadBinding(expected), currentBinding) ||
          (expected.checkoutRoot !== undefined && expected.checkoutRoot !== currentRoot))) ||
        ("binding" in result && !isDeepStrictEqual(result.binding, current))
      ) {
        const { code, message } = new RuntimeError("Runtime:ThreadBindingChanged");
        result = { error: { code, message } };
      }
      const restart = head.continuation?.kind === "restart_auto";
      const child = thread.readOnly ? db.select().from(delegations).where(and(
        isNull(delegations.settledAt), isNull(delegations.cancelRequestedAt),
        eq(delegations.childThreadId, threadId), restart
          ? and(eq(delegations.boundRunId, head.continuation.sourceRunId), eq(delegations.status, "awaiting_restart_continuation"))
          : and(eq(delegations.followUpInputId, head.id), isNull(delegations.boundRunId), eq(delegations.status, "queued")),
      )).get() : undefined;
      if (thread.readOnly && !child) {
        db.update(inputs).set({ status: "cancelled", updatedAt: at }).where(eq(inputs.id, head.id)).run();
        cancelNotificationBatch(db, head.id, at);
        return null;
      }
      if (child && !("error" in result) && (
        result.firstContext.policy.runtimeMode !== child.runtimeMode ||
        (head.selection && executionTargetKey(result.firstContext.selection) !== executionTargetKey(head.selection))
      ))
        result = { error: { code: "Runtime:PolicyNotAllowed", message: "Delegation scope or target mismatch" } };
      if (child && restart && "error" in result) {
        settleDelegationCas(db, { delegationId: child.id, boundRunId: child.boundRunId!, boundAttemptId: child.boundAttemptId },
          { status: "interrupted", errorCode: "restartPreflightFailed", errorMessage: result.error.message }, at);
        return null;
      }
      if ("error" in result) {
        db.update(inputs).set({ lastPreflightErrorJson: result.error, updatedAt: at }).where(eq(inputs.id, head.id)).run();
        pauseForPreflight(db, threadId, at);
        decided({ source: "runtime", stage: "preflight_paused" }, { threadId, inputId: head.id, reason: result.error.code ?? "unknown" });
        return null;
      }
      const run = { id: randomUUID(), inputId: head.id, threadId, firstContext: result.firstContext, status: "queued", createdAt: at } satisfies Run;
      const writerBlocked =
        result.firstContext.policy.runtimeMode !== "read-only" &&
        options?.isWriterBlockedForCwd?.(result.firstContext.policy.cwd) === true;
      const blocked = writerBlocked || (options?.retryOnly && result.firstContext.policy.runtimeMode !== "read-only" &&
        checkoutWriters(db, result.firstContext.policy.cwd).some(writer => writer.cleanup === "pending"));
      if (options?.retryOnly && blocked) {
        db.update(inputs).set({ lastPreflightErrorJson: { code: "Workspace:Busy", message: "原写者退出状态未确认或工作区正在清理。" }, updatedAt: at })
          .where(eq(inputs.id, head.id)).run();
        return null;
      }
      db.insert(runs).values({ ...run, firstContextJson: run.firstContext }).run();
      const available = !blocked && admitCheckout(db, run.id, result.firstContext.policy);
      if (child) {
        const recovering = db.update(delegations).set({ status: restart ? "recovering" : available ? "starting" : "queued", boundRunId: run.id, boundAttemptId: null, updatedAt: at })
          .where(eq(delegations.id, child.id)).returning().get();
        if (recovering) publishDelegationEvent(db, recovering, at);
      }
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      if (!available) return null;
      db.update(inputs).set({ status: "dispatched", targetRunId: run.id, lastPreflightErrorJson: null, updatedAt: at }).where(eq(inputs.id, head.id)).run();
      if (head.sourceKind === "delegation_result") claimNotifications(db, head.id, run.id, at);
      return { runId: run.id, inputId: head.id, references: head.references, threadId, prompt, attachmentRefs: head.attachments, firstContext: run.firstContext };
    }),
    mutateInput: (threadId, id, action, steerRunId, at, resolvedMentions) => withWriteTx(db, db => {
      const targetThread = db.select({ archivedAt: threads.archivedAt, readOnly: threads.readOnly, collaborationEnabled: threads.collaborationEnabled })
        .from(threads).where(eq(threads.id, threadId)).get();
      if (targetThread?.archivedAt != null) throw new RuntimeError("Thread:Archived");
      const managed = targetThread?.readOnly && managedChild(db, threadId);
      if (targetThread?.readOnly && !managed) throw new RuntimeError("Thread:ReadOnly");
      const rows = inbox(threadId);
      const index = rows.findIndex(r => r.id === id);
      const row = rows[index];
      if (!row || (row.targetRunId !== null && !(action.kind === "cancel" && row.lastPreflightErrorJson?.code === "Runtime:OutcomeUnknown"))) throw new RuntimeError("Runtime:QueueConflict");
      if (managed && row.sourceKind !== "user") throw new RuntimeError("Thread:ReadOnly");
      if (managed && action.kind === "edit" && (
        action.policy || action.selection || action.executionMentions ||
        action.promptFragments?.some(f => f.kind === "preset" || f.kind === "crew" || f.kind === "child_thread" || f.kind === "target")
      ))
        throw new RuntimeError("Runtime:PolicyNotAllowed");
      if (row.sourceKind === "delegation_result" && (action.kind === "promote_to_steer" || action.kind === "edit"))
        throw new RuntimeError("Runtime:QueueConflict");
      if (action.kind === "edit") {
        const nextPrompt = action.prompt ?? row.prompt;
        if (!nextPrompt.trim() && !(action.attachments ?? row.attachmentsJson).length) throw new RuntimeError("Runtime:QueueConflict");
        const oldReferences = row.referencesJson ?? [];
        const oldFragments = row.promptFragmentsJson ?? undefined;
        const oldCitations = citationsOf(oldFragments);
        const oldMentions = resolveMentionEntries(db, row.executionMentionsJson ?? [], [], oldFragments);
        const contentOrChipChange = action.prompt !== undefined || action.references !== undefined || action.executionMentions !== undefined;
        let nextReferences = action.references ?? oldReferences;
        let nextMentionEntries = oldMentions;
        let mentionsUpdated = false;
        let nextFragments: readonly PromptFragment[] | null | undefined;

        if (oldCitations.length && (contentOrChipChange || action.promptFragments !== undefined) &&
            (action.citationVersion !== CITATION_VERSION || action.promptFragments === undefined))
          throw new RuntimeError("Runtime:QueueConflict");

        if (action.promptFragments !== undefined) {
          const citations = citationsOf(action.promptFragments);
          if (citations.length) {
            if (targetThread?.readOnly) throw new RuntimeError("Thread:ReadOnly");
            checkCitations(db, threadId, citations, oldCitations);
          }
          const derivedReferences = action.references ?? extractThreadRefsFromFragments(action.promptFragments);
          const derivedMentions = action.executionMentions ?? extractExecutionRefsFromFragments(action.promptFragments);
          const issue = validatePromptFragmentsConsistency({
            prompt: nextPrompt,
            promptFragments: action.promptFragments,
            references: derivedReferences,
            executionMentions: derivedMentions,
            checkReferences: true,
            checkExecutionMentions: true,
          });
          if (issue) throw new RuntimeError("Runtime:QueueConflict");
          nextReferences = derivedReferences;
          nextMentionEntries = resolveMentionEntries(db, resolvedMentions ?? derivedMentions, oldMentions, action.promptFragments);
          mentionsUpdated = true;
          nextFragments = action.promptFragments.length ? action.promptFragments : null;
        } else if (oldFragments?.length && contentOrChipChange) {
          // Whole-package promptFragments is the single source of truth for chip-bearing queued inputs.
          throw new RuntimeError("Runtime:QueueConflict");
        } else if (action.executionMentions !== undefined) {
          nextMentionEntries = resolveMentionEntries(db, resolvedMentions ?? action.executionMentions, oldMentions, oldFragments);
          mentionsUpdated = true;
        }

        const thread = db.select({ projectId: threads.projectId, worktreeId: threads.worktreeId })
          .from(threads).where(eq(threads.id, threadId)).get();
        const expectedBindingJson = row.expectedBindingJson ?? (thread ? normalizeThreadBinding(thread) : null);
        checkReferences(db, { threadId, references: nextReferences });
        db.update(inputs).set({
          referencesJson: action.promptFragments !== undefined ? (nextReferences.length ? [...nextReferences] : null) : action.references,
          prompt: action.prompt,
          attachmentsJson: action.attachments,
          ...(mentionsUpdated && { executionMentionsJson: nextMentionEntries.length > 0 ? nextMentionEntries : null }),
          ...(nextFragments !== undefined && { promptFragmentsJson: nextFragments }),
          ...(action.selection !== undefined && { selectionJson: action.selection }),
          ...(action.policy !== undefined && { policyJson: action.policy }),
          expectedBindingJson,
          updatedAt: nextRevision(row.updatedAt, at),
        }).where(eq(inputs.id, id)).run();
        if (mentionsUpdated && nextMentionEntries.length > 0) {
          db.update(threads).set({ collaborationEnabled: true, updatedAt: at }).where(eq(threads.id, threadId)).run();
          if (!targetThread?.collaborationEnabled) {
            invalidateBoard(db, threadId, at);
            publishThreadState(db, threadId, at);
          }
        }
      } else if (action.kind === "promote_to_steer") {
        if (action.expected && (action.expected.runId !== steerRunId || action.expected.updatedAt !== row.updatedAt))
          throw new RuntimeError("Runtime:QueueConflict");
        const target = steerRunId && db.select({ inputId: runs.inputId, context: runs.firstContextJson }).from(runs)
          .innerJoin(threads, eq(threads.id, runs.threadId))
          .where(and(eq(runs.id, steerRunId), eq(runs.threadId, threadId), eq(runs.status, "running"),
            eq(threads.queueState, "active"), notExists(db.select().from(attempts)
              .where(and(eq(attempts.runId, runs.id), isNotNull(attempts.cancelRequestedAt)))))).get();
        if (!target || row.referencesJson?.length || hasSteerBlockingTarget(db, threadId, row) || !canSteerPrompt(row.prompt) ||
          (!row.selectionJson || executionTargetKey(row.selectionJson) !== executionTargetKey(target.context.selection)) ||
          row.policyJson?.runtimeMode !== target.context.policy.runtimeMode ||
          row.policyJson?.interactionMode !== target.context.policy.interactionMode)
          throw new RuntimeError("Runtime:SteerUnavailable");
        db.update(inputs).set({ targetRunId: steerRunId, updatedAt: at }).where(eq(inputs.id, id)).run();
      } else {
        rows.splice(index, 1);
        if (action.kind === "reorder") rows.splice(action.position, 0, row);
        else {
          db.update(inputs).set({ status: "cancelled", updatedAt: at }).where(eq(inputs.id, id)).run();
          cancelNotificationBatch(db, id, at);
          if (managed) cancelPendingFollowUp(db, id, at);
        }
        updatePositions(rows, at);
        if (!rows.length && !db.select({ id: runs.id }).from(runs)
          .where(and(eq(runs.threadId, threadId), eq(runs.status, "queued"))).get()) {
          db.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at }).where(eq(threads.id, threadId)).run();
          publishThreadState(db, threadId, at);
        }
      }
      return row.prompt;
    }),
    finishSteer: (id, ok, at) => withWriteTx(db, db => {
      const reserved = and(eq(inputs.id, id), eq(inputs.status, "queued"), isNotNull(inputs.targetRunId));
      const row = db.select().from(inputs).where(reserved).get();
      if (!row) return;
      if (ok === "unknown") return pauseUnknownSteer(db, id, row.threadId, at);
      const delivered = ok === true;
      const fallback = ok === "unavailable" && row.deliveryMode === "auto";
      const outcome = delivered ? { status: "dispatched", deliveryMode: "steer", position: 0 } as const
        : row.deliveryMode === "queue" || fallback ? { deliveryMode: "queue" as const, targetRunId: null }
        : { status: "cancelled", deliveryMode: "steer" } as const;
      db.update(inputs).set({ ...outcome, updatedAt: at }).where(reserved).run();
      if (outcome.status === "cancelled") cancelPendingFollowUp(db, id, at);
      if (delivered && row.targetRunId) {
        const updated = db.update(delegations).set({ status: "running", updatedAt: at })
          .where(and(eq(delegations.followUpInputId, id), eq(delegations.status, "queued"))).returning().get();
        if (updated) {
          publishDelegationEvent(db, updated, at);
          settleSteeredFollowUps(db, row.targetRunId, at);
        }
      }
      if (fallback) {
        db.update(commandReceipts).set({ runId: null }).where(eq(commandReceipts.inputId, id)).run();
      }
      if (!delivered || row.deliveryMode === "steer") return;
      const remaining = inbox(row.threadId);
      updatePositions(remaining, at);
      if (!remaining.length) {
        const cleared = db.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at })
          .where(and(eq(threads.id, row.threadId), eq(threads.queueState, "paused"))).run();
        if (cleared.changes) publishThreadState(db, row.threadId, at);
      }
    }),
  };
}
