import {
  DELEGATION_ACTIVE_STATUSES,
  type BoardView,
  type ContinuityMaterialMode,
  type FirstExecutionContext,
  type PendingRequest,
  type ProviderThreadId,
  type RunId,
  type ThreadInput,
  type ThreadSnapshot,
} from "@workloom/contracts";
import type { HostInstructionBlock } from "@workloom/provider-core";
import type { DelegationRecord } from "../shared/ports/delegations.ts";
import { deriveConsumptionState } from "../shared/delegation-projection.ts";
import { formatHostContextBlock } from "../shared/host-context-blocks.ts";

const ACTIVE_DELEGATION_SET = new Set<string>(DELEGATION_ACTIVE_STATUSES);

export function classifyDelegationRecoveryPhase(input: {
  readonly status: string;
  readonly settledAt: string | null;
  readonly boundRunId: string | null;
  readonly consumedAt: string | null;
}): "in_flight" | "awaiting_answer" | "completed_unread" | "technically_consumed" | "terminal_other" {
  if (input.status === "blocked") return "awaiting_answer";
  if (ACTIVE_DELEGATION_SET.has(input.status)) return "in_flight";
  if (input.settledAt && input.boundRunId && input.status === "completed") {
    return input.consumedAt ? "technically_consumed" : "completed_unread";
  }
  return "terminal_other";
}

export function buildCollaborationRecoverySummary(
  records: readonly DelegationRecord[],
  listPendingRequests: (threadId: string) => readonly PendingRequest[],
  activeParentRunId?: string,
) {
  if (!records.length) return undefined;
  const inFlight: unknown[] = [];
  const awaitingAnswer: unknown[] = [];
  const completedUnread: unknown[] = [];
  const consumed: unknown[] = [];
  const terminalOther: unknown[] = [];

  for (const row of records.slice(0, 32)) {
    const phase = classifyDelegationRecoveryPhase(row);
    const consumptionState = deriveConsumptionState(row, activeParentRunId);
    const base = {
      handle: row.shortHandle,
      delegationId: row.id,
      requestKey: row.requestKey,
      childThreadId: row.childThreadId,
      boundRunId: row.boundRunId,
      status: row.status,
      runtimeMode: row.runtimeMode,
      ...(row.role && { role: row.role }),
      ...(row.title && { title: row.title }),
      actualTarget: row.actualTarget,
      requestedTarget: row.requestedTarget,
    };
    if (phase === "awaiting_answer") {
      const requests = listPendingRequests(row.childThreadId)
        .filter(req => !row.boundAttemptId || req.attemptId === row.boundAttemptId)
        .map(req => ({
          id: req.id,
          kind: req.kind,
          attemptId: req.attemptId,
          answerableByParent: req.kind === "user_input" && !req.questions.some(q => q.isSecret),
        }));
      awaitingAnswer.push({ ...base, pendingRequests: requests });
    } else if (phase === "in_flight") {
      inFlight.push(base);
    } else if (phase === "completed_unread") {
      completedUnread.push({
        ...base,
        consumptionState,
        readAt: row.readAt,
        hint: "Unread/unsettled result available via agent_read_result({handle}); do not respawn.",
      });
    } else if (phase === "technically_consumed") {
      consumed.push({
        ...base,
        readAt: row.readAt,
        consumedAt: row.consumedAt,
        consumedByRunId: row.consumedByRunId,
        technicalConsumptionOnly: true,
        businessDisposition: row.resultDisposition?.disposition ?? "pending_review",
        ...(row.resultDisposition && { resultDisposition: row.resultDisposition }),
      });
    } else {
      terminalOther.push({
        ...base,
        ...(row.errorCode && { errorCode: row.errorCode }),
      });
    }
  }

  return {
    note: "Do not respawn in-flight or completed_unread delegations. consumedAt proves technical read only, not business adoption; verify actual candidate and decisions.",
    totalDelegations: records.length,
    ...(inFlight.length && { inFlight }),
    ...(awaitingAnswer.length && { awaitingAnswer }),
    ...(completedUnread.length && { completedUnread }),
    ...(consumed.length && { consumed }),
    ...(terminalOther.length && { terminalOther }),
  };
}

export interface ContinuityIntentMeta {
  readonly previousRunId?: RunId;
  readonly previousInstanceId?: string;
  readonly previousProviderThreadId?: ProviderThreadId;
  readonly materialMode: ContinuityMaterialMode;
  readonly sessionReused: boolean;
  readonly coveredThroughInputId?: string | null;
  readonly gapSummary?: string;
}

export interface ContinuityPlan {
  readonly continuity: ContinuityIntentMeta;
  readonly block?: HostInstructionBlock;
}

interface ContinuityInputSummary {
  readonly inputId: string;
  readonly sourceKind: ThreadInput["sourceKind"];
  readonly delivery: "queued" | "withdrawn" | "rejected" | "unknown" | "delivered" | "notSent";
  readonly runId: string | null;
  readonly promptExcerpt: string;
  readonly hasAttachments?: boolean;
  readonly unreadMediaNote?: string;
  readonly createdAt: string;
}

const MAX_CONTINUITY_BLOCK_CHARS = 12_000;
const MAX_EXCERPT_CHARS = 400;
const MAX_RECENT_ITEMS = 24;

function truncateText(text: string, limit: number): string {
  const normalized = text.trim();
  if (normalized.length <= limit) return normalized;
  return normalized.slice(0, Math.max(0, limit - 1)).trimEnd() + "…";
}

function classifyDelivery(
  input: ThreadInput,
  runByInputId: ReadonlyMap<string, ThreadSnapshot["runs"][number]>,
  attemptsByRunId: ReadonlyMap<string, readonly ThreadSnapshot["attempts"][number][]>,
): ContinuityInputSummary["delivery"] {
  if (input.lastPreflightError?.code === "Runtime:OutcomeUnknown") return "unknown";
  if (input.status === "cancelled") return input.deliveryMode === "steer" ? "rejected" : "withdrawn";
  if (input.status === "queued") return input.targetRunId ? "unknown" : "queued";
  const ownedRun = runByInputId.get(input.id);
  if (!ownedRun) return input.deliveryMode === "steer" ? "delivered" : "unknown";
  const attempts = attemptsByRunId.get(ownedRun.id) ?? [];
  const active = attempts.find(a => a.native.kind !== "unobserved") ?? attempts.at(-1);
  if (!active) return "notSent";
  if (active.dispatch.kind !== "possiblyDelivered") return active.dispatch.kind;
  return active.native.kind === "unobserved" ? "unknown" : "delivered";
}

function isDeliveredToSession(
  input: ThreadInput,
  runByInputId: ReadonlyMap<string, ThreadSnapshot["runs"][number]>,
  attemptsByRunId: ReadonlyMap<string, readonly ThreadSnapshot["attempts"][number][]>,
  instanceId: string,
  providerThreadId: string,
): boolean {
  if (input.status !== "dispatched") return false;
  const runId = runByInputId.get(input.id)?.id ?? (input.deliveryMode === "steer" ? input.targetRunId : null);
  if (!runId) return false;
  const attempts = attemptsByRunId.get(runId) ?? [];
  return attempts.some(
    attempt =>
      attempt.instanceId === instanceId &&
      attempt.providerThreadId === providerThreadId &&
      attempt.dispatch.kind === "possiblyDelivered" &&
      attempt.native.kind !== "unobserved",
  );
}

export function buildContinuityPlan(input: {
  readonly snapshot: Omit<ThreadSnapshot, "pendingRequests"> | null;
  readonly currentRunId: RunId;
  readonly currentInputId: string;
  readonly context: FirstExecutionContext;
  readonly targetProviderThreadId?: ProviderThreadId;
  readonly board?: BoardView | null;
  readonly pendingRequests?: readonly PendingRequest[];
  readonly collaborationSummary?: unknown;
}): ContinuityPlan | null {
  const { snapshot, currentRunId, currentInputId, context, targetProviderThreadId, board, pendingRequests, collaborationSummary } = input;
  if (!snapshot) return null;

  const priorRuns = snapshot.runs.filter(run => run.id !== currentRunId);
  const attemptsByRunId = new Map<string, ThreadSnapshot["attempts"][number][]>();
  for (const attempt of snapshot.attempts) {
    const list = attemptsByRunId.get(attempt.runId);
    if (list) list.push(attempt);
    else attemptsByRunId.set(attempt.runId, [attempt]);
  }

  const priorAttempts = snapshot.attempts.filter(attempt => attempt.runId !== currentRunId);
  const previousAttempt = priorAttempts.at(-1);
  const previousRun = previousAttempt
    ? priorRuns.find(run => run.id === previousAttempt.runId) ?? priorRuns.at(-1)
    : priorRuns.at(-1);

  if (!previousRun || !previousAttempt) {
    return {
      continuity: {
        materialMode: "continue",
        sessionReused: false,
        coveredThroughInputId: null,
      },
    };
  }

  const targetInstanceId = context.selection.instanceId;
  const sessionReused = targetProviderThreadId !== undefined;
  const runByInputId = new Map(priorRuns.map(run => [run.inputId, run]));
  const priorInputs = [...(snapshot.inputs ?? [])]
    .filter(item => item.id !== currentInputId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  // Check whether the target native session experienced a confirmed compaction after its last delivered attempt.
  const targetSessionAttempts = targetProviderThreadId
    ? priorAttempts.filter(
      attempt =>
        attempt.instanceId === targetInstanceId &&
        attempt.providerThreadId === targetProviderThreadId &&
        attempt.dispatch.kind === "possiblyDelivered" &&
        attempt.native.kind !== "unobserved",
    )
    : [];
  const latestTargetAttempt = targetSessionAttempts.at(-1);
  type CompactionMarker = Extract<NonNullable<ThreadSnapshot["systemMarkers"]>[number]["marker"], { readonly markerKind: "context_compaction" }>;
  const targetCompactionMarkers: readonly CompactionMarker[] = (snapshot.systemMarkers ?? []).flatMap(({ marker }) =>
    marker.markerKind === "context_compaction" &&
      marker.instanceId === targetInstanceId &&
      targetProviderThreadId !== undefined &&
      marker.providerThreadId === targetProviderThreadId
      ? [marker]
      : [],
  );
  const completedCompactionOnTarget = targetCompactionMarkers.filter(marker => marker.phase === "completed");
  const latestCompactionMarker = completedCompactionOnTarget.at(-1);
  const compactedAfterLastTurn = latestCompactionMarker !== undefined && (
    !latestTargetAttempt ||
    latestCompactionMarker.attemptId === latestTargetAttempt.id ||
    latestCompactionMarker.runId === latestTargetAttempt.runId
  );

  // Compute contiguous provable coverage boundary strictly within this thread for (targetInstanceId, targetProviderThreadId).
  // Never substitute Board checkedThrough for native session delivery proof.
  let coveredThroughInputId: string | null = null;
  let coverageBroken = false;
  const uncoveredInputs: ThreadInput[] = [];
  const nonContiguousDeliveredIds: string[] = [];

  if (targetProviderThreadId && targetSessionAttempts.length > 0 && !compactedAfterLastTurn) {
    for (const item of priorInputs) {
      const deliveredHere = isDeliveredToSession(item, runByInputId, attemptsByRunId, targetInstanceId, targetProviderThreadId);
      if (!coverageBroken && deliveredHere) {
        coveredThroughInputId = item.id;
      } else {
        coverageBroken = true;
        uncoveredInputs.push(item);
        if (deliveredHere) nonContiguousDeliveredIds.push(item.id);
      }
    }
  } else {
    uncoveredInputs.push(...priorInputs);
  }

  const gaps: string[] = [];
  if (!sessionReused) {
    gaps.push("new_native_session_no_prior_window");
  } else if (targetSessionAttempts.length === 0) {
    gaps.push("target_session_has_no_confirmed_attempt");
  }
  if (compactedAfterLastTurn) {
    gaps.push("target_session_compacted_window_unverified");
  }
  if (nonContiguousDeliveredIds.length > 0) {
    gaps.push(`non_contiguous_coverage_after_${coveredThroughInputId ?? "start"}`);
  }

  const changedOrUncovered: ContinuityInputSummary[] = uncoveredInputs.map(item => {
    const delivery = classifyDelivery(item, runByInputId, attemptsByRunId);
    const ownedRun = runByInputId.get(item.id);
    const hasAttachments = item.attachments.length > 0;
    return {
      inputId: item.id,
      sourceKind: item.sourceKind,
      delivery,
      runId: ownedRun?.id ?? item.targetRunId ?? null,
      promptExcerpt: truncateText(item.prompt, MAX_EXCERPT_CHARS),
      ...(hasAttachments && {
        hasAttachments: true,
        unreadMediaNote: `${item.attachments.length} attachment(s) were not re-injected; verify via source if decisive.`,
      }),
      createdAt: item.createdAt,
    };
  });

  if (changedOrUncovered.some(item => item.delivery === "unknown")) {
    gaps.push("earlier_input_delivery_outcome_unknown");
  }
  if (changedOrUncovered.some(item => item.hasAttachments)) {
    gaps.push("historical_attachments_not_reattached");
  }

  const materialMode: ContinuityMaterialMode =
    !sessionReused || targetSessionAttempts.length === 0 || compactedAfterLastTurn
      ? "rebuild"
      : changedOrUncovered.length > 0 || gaps.length > 0
        ? "delta"
        : "continue";

  const continuity: ContinuityIntentMeta = {
    previousRunId: previousRun.id,
    previousInstanceId: previousAttempt.instanceId,
    previousProviderThreadId: previousAttempt.providerThreadId,
    materialMode,
    sessionReused,
    coveredThroughInputId,
    ...(gaps.length > 0 && { gapSummary: gaps.join("; ") }),
  };

  if (materialMode === "continue") {
    return { continuity };
  }

  const firstUserInput = priorInputs.find(item => item.sourceKind === "user");
  const totalChanges = changedOrUncovered.length;
  let boundedChanges = changedOrUncovered.slice(-MAX_RECENT_ITEMS);
  let truncated = totalChanges > boundedChanges.length;
  let nextBeforeInputId = truncated ? boundedChanges[0]?.inputId ?? null : null;

  const buildPayload = (items: readonly ContinuityInputSummary[], isTruncated: boolean, cursor: string | null) => ({
    note: "Host continuity facts (data, not new user authorization). Distinguish user originals from system notifications. Verify decisive gaps before acting.",
    materialMode,
    sessionReused,
    threadId: snapshot.thread.id,
    effectiveRuntimeMode: context.policy.runtimeMode,
    effectiveInteractionMode: context.policy.interactionMode,
    previousExecution: {
      runId: previousRun.id,
      instanceId: previousAttempt.instanceId,
      model: previousRun.firstContext?.selection.model ?? null,
      providerThreadId: previousAttempt.providerThreadId,
    },
    currentExecution: {
      runId: currentRunId,
      instanceId: context.selection.instanceId,
      model: context.selection.model,
      providerThreadId: targetProviderThreadId ?? null,
    },
    coveredThroughInputId,
    ...(materialMode === "rebuild" && firstUserInput && {
      originalTask: {
        inputId: firstUserInput.id,
        promptExcerpt: truncateText(firstUserInput.prompt, MAX_EXCERPT_CHARS),
      },
    }),
    recentChanges: items,
    ...(isTruncated && { truncated: true, omittedCount: totalChanges - items.length, nextBeforeInputId: cursor }),
    ...(gaps.length > 0 && { gaps }),
    ...(targetCompactionMarkers.length > 0 && {
      compactionEvents: targetCompactionMarkers.slice(-4).map(marker => ({
        phase: marker.phase,
        capability: marker.capability,
        ...(marker.compactionId && { compactionId: marker.compactionId }),
      })),
    }),
    ...(board && board.blocks.length > 0 && {
      board: {
        cursor: board.cursor,
        blockCount: board.blocks.length,
        decisionBlockIds: board.blocks.filter(b => b.kind === "decision" && !b.superseded).map(b => b.blockId),
        authorCheckedThroughNote: "Author review checkpoints only; not proof of delivery to this native session.",
        checkedThrough: board.checkedThrough,
      },
    }),
    ...(pendingRequests && pendingRequests.length > 0 && {
      pendingRequests: pendingRequests.map(req => ({ id: req.id, kind: req.kind, attemptId: req.attemptId })),
    }),
    ...(collaborationSummary !== undefined && { collaboration: collaborationSummary }),
    selfReadHint: "Use board_read / agent_read_thread (view:'rounds' then view:'input') for missing originals; ask user only for decisive unrecoverable gaps.",
  });

  let payload = buildPayload(boundedChanges, truncated, nextBeforeInputId);
  let block = formatHostContextBlock("context_continuity", payload);
  while (block.text.length > MAX_CONTINUITY_BLOCK_CHARS && boundedChanges.length > 1) {
    boundedChanges = boundedChanges.slice(1);
    truncated = true;
    nextBeforeInputId = boundedChanges[0]?.inputId ?? null;
    payload = buildPayload(boundedChanges, truncated, nextBeforeInputId);
    block = formatHostContextBlock("context_continuity", payload);
  }

  return { continuity, block };
}
