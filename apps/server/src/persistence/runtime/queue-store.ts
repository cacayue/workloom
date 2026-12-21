import { observedWrite } from "./observed-write.ts";
import { claimNotifications, cancelNotificationBatch } from "./delegation-history.ts";
import { cancelPendingFollowUp, settleSteeredFollowUps, publishDelegationEvent, settleDelegationCas, settleStaleDelegation } from "./delegation-store.ts";
import { checkInputResponsibilityStale, reconcileQueuedDelegationNotifications, resolveInputAssociation } from "./responsibility-store.ts";
import { checkReferences } from "./thread-reference.ts";
import { toThreadInput } from "./input-row.ts";
import { publishThreadState } from "./thread-read-store.ts";
import { ACTIVE_RUN_STATUSES, POLICY_NOT_ALLOWED_REASONS, canSteerPrompt, executionMentionKey, executionTargetKey, extractExecutionRefsFromFragments, extractThreadRefsFromFragments, validatePromptFragmentsConsistency, type PolicyNotAllowedReason } from "@workloom/contracts";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { alias } from "drizzle-orm/sqlite-core";
import { or, sql, and, eq, inArray, isNotNull, isNull, ne, notExists } from "drizzle-orm";
import type { ExecutionMentionMarkerEntry, PromptFragment, Run, ThreadInput } from "@workloom/contracts";
import type { HostExecutionStore } from "../../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { type WriteTxDb, type SqliteDb, withWriteTx } from "../sqlite.ts";
import { agentPresets, attempts, commandReceipts, crews, delegations, runs, threadEvents, threadInputs as inputs, threads } from "./schema.ts";
import { appendThreadEvent, invalidateBoard } from "./thread-events.ts";
import { managedChild, normalizeThreadBinding, readWorkspaceBinding } from "./workspace-store.ts";

// The input transition to dispatched reserves the checkout before provider startup.
// Both claim paths check this predicate and reserve inside the same BEGIN IMMEDIATE.
export function canClaimCheckout(db: WriteTxDb) {
  const owner = alias(runs, "write_owner");
  const reserved = alias(inputs, "reserved_input");
  const cleanup = alias(delegations, "pending_cleanup");
  return or(sql`json_extract(${runs.firstContextJson}, '$.policy.runtimeMode') = 'read-only'`,
    notExists(db.select({ id: owner.id }).from(owner).innerJoin(reserved, eq(owner.inputId, reserved.id))
      .leftJoin(cleanup, eq(cleanup.boundRunId, owner.id))
      .where(and(or(inArray(owner.status, [...ACTIVE_RUN_STATUSES]), eq(cleanup.cleanupState, "pending")), eq(reserved.status, "dispatched"),
        sql`json_extract(${owner.firstContextJson}, '$.policy.runtimeMode') <> 'read-only'`,
        sql`json_extract(${owner.firstContextJson}, '$.policy.cwd') = json_extract(${runs.firstContextJson}, '$.policy.cwd')`))));
}

/** Includes queued inbox messages reserved for an in-flight promotion; excludes direct steer commands. */
export function pendingQueuedInput(db: SqliteDb) {
  return and(eq(inputs.status, "queued"), ne(inputs.deliveryMode, "steer"),
    notExists(db.select().from(runs).where(eq(runs.inputId, inputs.id))));
}

export function pauseUnknownSteer(db: WriteTxDb, id: string, threadId: string, at: string) {
  db.update(inputs).set({ deliveryMode: "queue", updatedAt: at, lastPreflightErrorJson: {
    code: "Runtime:OutcomeUnknown", message: "未能确认插话是否送达，请核对后再恢复队列。",
  } }).where(eq(inputs.id, id)).run();
  db.update(threads).set({ queueState: "paused", queuePauseReason: "preflight_failed", updatedAt: at }).where(eq(threads.id, threadId)).run();
  publishThreadState(db, threadId, at);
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
  const updatePositions = (rows: ReturnType<typeof inbox>, at: string) => rows.forEach((entry, position) => {
    if (entry.position !== position) db.update(inputs).set({ position, updatedAt: at }).where(eq(inputs.id, entry.id)).run();
  });
  const nextInput = (): ThreadInput | null => {
    const row = db.select({ input: inputs }).from(inputs).innerJoin(threads, eq(inputs.threadId, threads.id))
      .where(and(queued, isNull(threads.archivedAt), isNull(inputs.targetRunId), eq(threads.queueState, "active"), notExists(db.select().from(runs)
        .where(and(eq(runs.threadId, threads.id), inArray(runs.status, [...ACTIVE_RUN_STATUSES]))))))
      .orderBy(...order).get()?.input;
    return row ? toThreadInput(row) : null;
  };
  return {
    nextInput,
    finishPreflight: (head, result, at, pending = false, options) => observedWrite(db, (db, decided) => {
      if (!isDeepStrictEqual(nextInput(), head)) return null;
      const { threadId } = head;
      let prompt = head.prompt;
      const thread = db.select().from(threads).where(eq(threads.id, threadId)).get()!;
      const headRow = db.select({ expectedBindingJson: inputs.expectedBindingJson }).from(inputs).where(eq(inputs.id, head.id)).get();
      const currentBinding = normalizeThreadBinding(thread);
      if (head.sourceKind === "delegation_result") {
        const reconciled = reconcileQueuedDelegationNotifications(db, { inputId: head.id }, at);
        if (reconciled.cancelledInputIds.includes(head.id)) return null;
        if (reconciled.changed) {
          const refreshed = db.select({ prompt: inputs.prompt }).from(inputs).where(eq(inputs.id, head.id)).get();
          if (!refreshed) return null;
          prompt = refreshed.prompt;
        }
      }
      if (pending) {
        const { code, message } = new RuntimeError("Runtime:PendingRequestBlocksAction");
        result = { error: { code, message } };
      } else if (
        (headRow?.expectedBindingJson && !isDeepStrictEqual(headRow.expectedBindingJson, currentBinding)) ||
        ("binding" in result && !isDeepStrictEqual(result.binding, readWorkspaceBinding(db, currentBinding)))
      ) {
        const { code, message } = new RuntimeError("Runtime:ThreadBindingChanged");
        result = { error: { code, message } };
      }
      const restart = head.continuation?.kind === "restart_auto";
      const child = thread.readOnly ? db.select().from(delegations).where(and(
        eq(delegations.childThreadId, threadId), restart
          ? and(eq(delegations.boundRunId, head.continuation.sourceRunId), eq(delegations.status, "awaiting_restart_continuation"))
          : and(eq(delegations.followUpInputId, head.id), eq(delegations.status, "queued")),
      )).get() : undefined;
      if (thread.readOnly && !child) {
        db.update(inputs).set({ status: "cancelled", updatedAt: at }).where(eq(inputs.id, head.id)).run();
        cancelNotificationBatch(db, head.id, at);
        return null;
      }
      if (child && !("error" in result) && result.firstContext.policy.runtimeMode !== child.runtimeMode)
        result = { error: { code: "Runtime:PolicyNotAllowed", message: "Delegation scope mismatch" } };
      if (child && restart && "error" in result) {
        settleDelegationCas(db, { delegationId: child.id, boundRunId: child.boundRunId!, boundAttemptId: child.boundAttemptId },
          { status: "interrupted", errorCode: "restartPreflightFailed", errorMessage: result.error.message }, at);
        return null;
      }
      // Guard queued writes against stale/transferred deliverable responsibility without pausing unrelated work on this thread.
      const effectiveRuntimeMode =
        ("firstContext" in result ? result.firstContext.policy.runtimeMode : undefined) ??
        child?.runtimeMode ??
        head.policy?.runtimeMode;
      const stale = checkInputResponsibilityStale(db, head.id, threadId, undefined, child ?? null, effectiveRuntimeMode);
      if (stale.stale) {
        cancelNotificationBatch(db, head.id, at);
        db.update(inputs).set({
          status: "cancelled",
          lastPreflightErrorJson: {
            code: "Runtime:PolicyNotAllowed",
            message: `交付物 ${stale.deliverableRef} 责任已移交或结案，已拒绝旧责任写入，未冻结本线程其余工作。`,
          },
          updatedAt: at,
        }).where(eq(inputs.id, head.id)).run();
        if (child) {
          settleStaleDelegation(db, child, stale, at);
        }
        appendThreadEvent(db, threadId, {
          kind: "systemMarkerRecorded",
          marker: {
            markerKind: "stale_responsibility_blocked",
            deliverableRef: stale.deliverableRef,
            expectedVersion: stale.expectedVersion,
            currentOwnerThreadId: stale.currentOwnerThreadId,
            currentVersion: stale.currentVersion,
            source: "queue_preflight",
            inputId: head.id,
          },
        }, at);
        return null;
      }
      if ("error" in result) {
        db.update(inputs).set({ lastPreflightErrorJson: result.error, updatedAt: at }).where(eq(inputs.id, head.id)).run();
        db.update(threads).set({ queueState: "paused", queuePauseReason: "preflight_failed", updatedAt: at }).where(eq(threads.id, threadId)).run();
        publishThreadState(db, threadId, at);
        decided({ source: "runtime", stage: "preflight_paused" }, { threadId, inputId: head.id, reason: result.error.code ?? "unknown" });
        return null;
      }
      const run = { id: randomUUID(), inputId: head.id, threadId, firstContext: result.firstContext, status: "queued", createdAt: at } satisfies Run;
      db.insert(runs).values({ ...run, firstContextJson: run.firstContext }).run();
      const writerBlocked =
        result.firstContext.policy.runtimeMode !== "read-only" &&
        options?.isWriterBlockedForCwd?.(result.firstContext.policy.cwd) === true;
      const available = !writerBlocked &&
        Boolean(db.select({ id: runs.id }).from(runs).where(and(eq(runs.id, run.id), canClaimCheckout(db))).get());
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
    mutateInput: (threadId, id, action, steerRunId, at, resolvedMentions) => {
      const outcome = withWriteTx(db, (db): { readonly prompt: string } | { readonly staleError: string; readonly staleReason?: PolicyNotAllowedReason } => {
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
        action.policy || action.references || action.executionMentions ||
        action.promptFragments?.some(f => f.kind === "thread" || f.kind === "preset" || f.kind === "crew" || f.kind === "child_thread" || f.kind === "target")
      ))
        throw new RuntimeError("Runtime:PolicyNotAllowed");
      if (row.sourceKind === "delegation_result" && (action.kind === "promote_to_steer" || action.kind === "edit"))
        throw new RuntimeError("Runtime:QueueConflict");
      if (action.kind === "edit") {
        const nextPrompt = action.prompt ?? row.prompt;
        if (!nextPrompt.trim() && !(action.attachments ?? row.attachmentsJson).length) throw new RuntimeError("Runtime:QueueConflict");
        const oldReferences = row.referencesJson ?? [];
        const oldFragments = row.promptFragmentsJson ?? undefined;
        const oldMentions = resolveMentionEntries(db, row.executionMentionsJson ?? [], [], oldFragments);
        const contentOrChipChange = action.prompt !== undefined || action.references !== undefined || action.executionMentions !== undefined;
        let nextReferences = action.references ?? oldReferences;
        let nextMentionEntries = oldMentions;
        let mentionsUpdated = false;
        let nextFragments: readonly PromptFragment[] | null | undefined;

        if (action.promptFragments !== undefined) {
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
        const expectedBindingJson = thread ? normalizeThreadBinding(thread) : null;
        if (expectedBindingJson) checkReferences(db, { threadId, references: nextReferences }, expectedBindingJson);
        db.update(inputs).set({
          referencesJson: action.promptFragments !== undefined ? (nextReferences.length ? [...nextReferences] : null) : action.references,
          prompt: action.prompt,
          attachmentsJson: action.attachments,
          ...(mentionsUpdated && { executionMentionsJson: nextMentionEntries.length > 0 ? nextMentionEntries : null }),
          ...(nextFragments !== undefined && { promptFragmentsJson: nextFragments }),
          ...(action.selection !== undefined && { selectionJson: action.selection }),
          ...(action.policy !== undefined && { policyJson: action.policy }),
          expectedBindingJson,
          updatedAt: at,
        }).where(eq(inputs.id, id)).run();
        if (mentionsUpdated && nextMentionEntries.length > 0) {
          db.update(threads).set({ collaborationEnabled: true, updatedAt: at }).where(eq(threads.id, threadId)).run();
          if (!targetThread?.collaborationEnabled) {
            invalidateBoard(db, threadId, at);
            publishThreadState(db, threadId, at);
          }
        }
      } else if (action.kind === "promote_to_steer") {
        const target = steerRunId && db.select({ inputId: runs.inputId, context: runs.firstContextJson }).from(runs)
          .innerJoin(threads, eq(threads.id, runs.threadId))
          .where(and(eq(runs.id, steerRunId), eq(runs.threadId, threadId), eq(runs.status, "running"),
            eq(threads.queueState, "active"), notExists(db.select().from(attempts)
              .where(and(eq(attempts.runId, runs.id), isNotNull(attempts.cancelRequestedAt)))))).get();
        const targetRuntimeMode = target ? target.context.policy.runtimeMode : undefined;
        const rowStale = checkInputResponsibilityStale(
          db,
          row.id,
          threadId,
          undefined,
          null,
          row.policyJson?.runtimeMode ?? targetRuntimeMode,
        );
        const targetStale = target
          ? checkInputResponsibilityStale(db, target.inputId, threadId, steerRunId, null, targetRuntimeMode)
          : { stale: false as const };
        if (rowStale.stale || targetStale.stale) {
          const activeStale = rowStale.stale ? rowStale : targetStale as Extract<typeof rowStale, { readonly stale: true }>;
          const message = `交付物 ${activeStale.deliverableRef} 责任已移交或结案，已拒绝转插话。`;
          if (rowStale.stale) {
            db.update(inputs).set({
              status: "cancelled",
              lastPreflightErrorJson: { code: "Runtime:PolicyNotAllowed", message },
              updatedAt: at,
            }).where(eq(inputs.id, id)).run();
            if (managed) {
              const pendingChild = db.select().from(delegations)
                .where(and(eq(delegations.followUpInputId, id), isNull(delegations.boundRunId))).get();
              if (pendingChild) settleStaleDelegation(db, pendingChild, rowStale, at);
            }
            rows.splice(index, 1);
            updatePositions(rows, at);
          }
          appendThreadEvent(db, threadId, {
            kind: "systemMarkerRecorded",
            marker: {
              markerKind: "stale_responsibility_blocked",
              deliverableRef: activeStale.deliverableRef,
              expectedVersion: activeStale.expectedVersion,
              currentOwnerThreadId: activeStale.currentOwnerThreadId,
              currentVersion: activeStale.currentVersion,
              source: "steer",
              inputId: id,
              ...(steerRunId && { runId: steerRunId }),
            },
          }, at);
          return { staleError: message, staleReason: POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale };
        }
        if (target && targetRuntimeMode !== "read-only") {
          const rowAssoc = resolveInputAssociation(db, row.id);
          if (rowAssoc) {
            const targetAssoc = resolveInputAssociation(db, target.inputId);
            if (!targetAssoc || targetAssoc.deliverableRef !== rowAssoc.deliverableRef) {
              return {
                staleError: `目标运行未绑定同一有效交付物 ${rowAssoc.deliverableRef}，禁止用其他 deliverableRef 对旧运行转插话。`,
              };
            }
          }
        }
        if (!target || row.referencesJson?.length || hasSteerBlockingTarget(db, threadId, row) || !canSteerPrompt(row.prompt) ||
          (row.selectionJson && executionTargetKey(row.selectionJson) !== executionTargetKey(target.context.selection)) ||
          (row.policyJson?.runtimeMode && row.policyJson.runtimeMode !== target.context.policy.runtimeMode) ||
          (row.policyJson?.interactionMode && row.policyJson.interactionMode !== target.context.policy.interactionMode))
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
        if (!rows.length) {
          db.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at }).where(eq(threads.id, threadId)).run();
          publishThreadState(db, threadId, at);
        }
      }
      return { prompt: row.prompt };
      });
      if ("staleError" in outcome) {
        throw new RuntimeError(
          "Runtime:PolicyNotAllowed",
          outcome.staleError,
          outcome.staleReason ? { reason: outcome.staleReason } : undefined,
        );
      }
      return outcome.prompt;
    },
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
