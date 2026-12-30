import type {
  ExecutionCounts,
  ExecutionEvidence,
  ExecutionOutcome,
  ExecutionToolRef,
  ThreadExecutionOutcomes,
} from "@workloom/contracts";
import type { TFunction } from "i18next";

export type RunExecutionOutcome = ThreadExecutionOutcomes["runs"][number];

export interface LocateCallRequest {
  readonly ref: ExecutionToolRef;
  readonly seq: number;
}

const ZERO_COUNTS: ExecutionCounts = {
  toolCalls: 0,
  failedCalls: 0,
  declinedCalls: 0,
  legacyRecoveredCalls: 0,
  legacyCalls: 0,
  unorderedImportCalls: 0,
  blockedGoals: 0,
  unverifiedGoals: 0,
  pendingGoals: 0,
  satisfiedGoals: 0,
};

export function toolCallIdentityKey(
  attemptId: string | undefined,
  toolCallId: string,
  providerTurnId?: string,
  importBatch?: string | null,
): string {
  return JSON.stringify([attemptId ?? null, providerTurnId ?? null, importBatch ?? null, toolCallId]);
}

export function executionToolRefKey(ref: ExecutionToolRef): string {
  return JSON.stringify([
    ref.threadId,
    ref.runId,
    ref.attemptId,
    ref.providerTurnId,
    ref.importBatch ?? null,
    ref.toolCallId,
  ]);
}

export function getRunExecutionOutcome(
  outcomes: ThreadExecutionOutcomes | undefined,
  runId: string,
): RunExecutionOutcome | undefined {
  return outcomes?.runs.find(entry => entry.runId === runId);
}

export interface ExecutionOutcomeWatermarks {
  /** Thread-wide baseline throughSeq from the last full snapshot. */
  readonly baseline: number;
  /** Highest observed invalidation seq per run (historyChanged / terminal / confirm). */
  readonly observed: Readonly<Record<string, number>>;
  /** Highest applied throughSeq per run, including empty/deleted runs. */
  readonly applied: Readonly<Record<string, number>>;
}

export interface ExecutionOutcomesMergeResult {
  readonly outcomes: ThreadExecutionOutcomes;
  readonly watermarks: ExecutionOutcomeWatermarks;
  readonly applied: boolean;
}

const outcomeWatermarksByObject = new WeakMap<ThreadExecutionOutcomes, ExecutionOutcomeWatermarks>();

export function getExecutionOutcomeWatermarks(
  outcomes: ThreadExecutionOutcomes,
): ExecutionOutcomeWatermarks | undefined {
  return outcomeWatermarksByObject.get(outcomes);
}

export function seedExecutionOutcomeWatermarks(
  outcomes: ThreadExecutionOutcomes,
): ExecutionOutcomeWatermarks {
  const existing = outcomeWatermarksByObject.get(outcomes);
  if (existing) return existing;
  const applied: Record<string, number> = {};
  if (outcomes.runId) {
    applied[outcomes.runId] = outcomes.throughSeq;
  } else {
    for (const run of outcomes.runs) {
      applied[run.runId] = outcomes.throughSeq;
    }
  }
  const seeded: ExecutionOutcomeWatermarks = {
    baseline: outcomes.throughSeq,
    observed: {},
    applied,
  };
  outcomeWatermarksByObject.set(outcomes, seeded);
  return seeded;
}

export function recordObservedOutcomeSeq(
  watermarks: ExecutionOutcomeWatermarks,
  runId: string,
  seq: number,
): ExecutionOutcomeWatermarks {
  if (seq <= (watermarks.observed[runId] ?? 0)) return watermarks;
  return {
    ...watermarks,
    observed: { ...watermarks.observed, [runId]: seq },
  };
}

function sumRunCounts(runs: readonly RunExecutionOutcome[]): ExecutionCounts {
  const totals: ExecutionCounts = { ...ZERO_COUNTS };
  for (const run of runs) {
    for (const key of Object.keys(ZERO_COUNTS) as (keyof ExecutionCounts)[]) {
      totals[key] += run.counts[key];
    }
  }
  return totals;
}

function rememberWatermarks(
  outcomes: ThreadExecutionOutcomes,
  watermarks: ExecutionOutcomeWatermarks,
): ThreadExecutionOutcomes {
  outcomeWatermarksByObject.set(outcomes, watermarks);
  return outcomes;
}

function applyRunExecutionOutcomes(
  current: ThreadExecutionOutcomes,
  incoming: ThreadExecutionOutcomes,
  watermarks: ExecutionOutcomeWatermarks,
  minSeq = 0,
): ExecutionOutcomesMergeResult {
  const runId = incoming.runId;
  if (!runId) {
    return mergeSnapshotExecutionOutcomes(current, incoming, watermarks);
  }
  const currentApplied = watermarks.applied[runId] ?? watermarks.baseline;
  const required = Math.max(minSeq, watermarks.observed[runId] ?? 0, currentApplied);
  if (incoming.throughSeq < required) {
    return { outcomes: current, watermarks, applied: false };
  }
  const incomingEntry = incoming.runs.find(entry => entry.runId === runId);
  const nextRuns = current.runs.filter(entry => entry.runId !== runId);
  if (incomingEntry) nextRuns.push(incomingEntry);

  const nextObserved = { ...watermarks.observed };
  if ((nextObserved[runId] ?? 0) <= incoming.throughSeq) delete nextObserved[runId];
  const nextWatermarks: ExecutionOutcomeWatermarks = {
    baseline: watermarks.baseline,
    observed: nextObserved,
    applied: { ...watermarks.applied, [runId]: incoming.throughSeq },
  };
  const merged = rememberWatermarks(
    {
      version: current.version,
      throughSeq: Math.max(current.throughSeq, incoming.throughSeq),
      totals: sumRunCounts(nextRuns),
      runs: nextRuns,
    },
    nextWatermarks,
  );
  return { outcomes: merged, watermarks: nextWatermarks, applied: true };
}

export function mergeSnapshotExecutionOutcomes(
  current: ThreadExecutionOutcomes | undefined,
  incoming: ThreadExecutionOutcomes,
  prevWatermarks: ExecutionOutcomeWatermarks | undefined,
): ExecutionOutcomesMergeResult {
  if (!current || !prevWatermarks) {
    const watermarks = seedExecutionOutcomeWatermarks(incoming);
    return { outcomes: rememberWatermarks(incoming, watermarks), watermarks, applied: true };
  }
  const currentByRun = new Map(current.runs.map(entry => [entry.runId, entry]));
  const incomingByRun = new Map(incoming.runs.map(entry => [entry.runId, entry]));
  const allRunIds = new Set<string>([
    ...currentByRun.keys(),
    ...incomingByRun.keys(),
    ...Object.keys(prevWatermarks.applied),
    ...Object.keys(prevWatermarks.observed),
  ]);

  const nextRuns: RunExecutionOutcome[] = [];
  const nextApplied: Record<string, number> = {};
  const nextObserved: Record<string, number> = {};
  let keptHigher = false;

  for (const runId of allRunIds) {
    const appliedSeq = prevWatermarks.applied[runId] ?? prevWatermarks.baseline;
    const observedSeq = prevWatermarks.observed[runId] ?? 0;
    const required = Math.max(appliedSeq, observedSeq);
    if (required > incoming.throughSeq) {
      // Preserve the newer per-run state, including an empty/deleted run so it cannot resurrect.
      keptHigher = true;
      const existing = currentByRun.get(runId);
      if (existing) nextRuns.push(existing);
      if (Object.hasOwn(prevWatermarks.applied, runId)) nextApplied[runId] = prevWatermarks.applied[runId]!;
      if (observedSeq > incoming.throughSeq) nextObserved[runId] = observedSeq;
    } else {
      const fresh = incomingByRun.get(runId);
      if (fresh) nextRuns.push(fresh);
      nextApplied[runId] = incoming.throughSeq;
    }
  }

  const nextWatermarks: ExecutionOutcomeWatermarks = {
    baseline: Math.max(prevWatermarks.baseline, incoming.throughSeq),
    observed: nextObserved,
    applied: nextApplied,
  };
  const nextOutcomes = keptHigher
    ? {
        version: incoming.version,
        throughSeq: Math.max(current.throughSeq, incoming.throughSeq),
        totals: sumRunCounts(nextRuns),
        runs: nextRuns,
      }
    : incoming;
  return {
    outcomes: rememberWatermarks(nextOutcomes, nextWatermarks),
    watermarks: nextWatermarks,
    applied: true,
  };
}

/**
 * Merges a single-run execution-outcomes response (or full snapshot) into the thread-level summary.
 * Guards ordering per run so stale responses never overwrite newer state or resurrect deleted runs,
 * while still allowing lower-but-valid updates for other runs.
 * Never replaces thread-wide totals with single-run totals and never mutates snapshot.throughSeq.
 */
export function mergeRunExecutionOutcomes(
  current: ThreadExecutionOutcomes,
  incoming: ThreadExecutionOutcomes,
  options?: { watermarks?: ExecutionOutcomeWatermarks; minSeq?: number },
): ThreadExecutionOutcomes {
  const watermarks = options?.watermarks ?? seedExecutionOutcomeWatermarks(current);
  return applyRunExecutionOutcomes(current, incoming, watermarks, options?.minSeq ?? 0).outcomes;
}

export function collectOutcomeCallSets(runOutcome: RunExecutionOutcome | undefined) {
  const blocked = new Set<string>();
  const recovered = new Set<string>();
  if (!runOutcome) return { blocked, recovered };
  for (const outcome of runOutcome.outcomes) {
    for (const call of outcome.recoveredCalls) {
      recovered.add(executionToolRefKey(call));
    }
    if (outcome.status === "blocked") {
      if (outcome.location) blocked.add(executionToolRefKey(outcome.location));
      for (const item of outcome.evidence) {
        if (item.verdict === "blocked") {
          for (const call of item.calls) blocked.add(executionToolRefKey(call));
        }
      }
    }
  }
  return { blocked, recovered };
}

export function outcomeLabelText(
  label: ExecutionOutcome["goal"]["label"],
  t: TFunction<"workbench">,
): string {
  return label === "remote_ref" ? t("outcomeLabelRemoteRef") : t("outcomeLabelReadTarget");
}

export function outcomeStatusText(
  outcome: Pick<ExecutionOutcome, "status" | "retrying">,
  t: TFunction<"workbench">,
): string {
  if (outcome.retrying) return t("outcomeStatusRetrying");
  switch (outcome.status) {
    case "blocked":
      return t("outcomeStatusBlocked");
    case "unverified":
      return t("outcomeStatusUnverified");
    case "pending":
      return t("outcomeStatusPending");
    case "satisfied":
      return t("outcomeStatusSatisfied");
  }
}

export function outcomeVerdictText(
  verdict: ExecutionEvidence["verdict"],
  t: TFunction<"workbench">,
): string {
  switch (verdict) {
    case "retrying":
      return t("outcomeStatusRetrying");
    case "satisfied":
      return t("outcomeStatusSatisfied");
    case "blocked":
      return t("outcomeStatusBlocked");
    case "unverified":
      return t("outcomeStatusUnverified");
    case "invalidated":
      return t("outcomeVerdictInvalidated");
  }
}

export function outcomeReasonText(
  reason: ExecutionOutcome["reason"],
  t: TFunction<"workbench">,
): string {
  switch (reason) {
    case "read_failed":
      return t("outcomeReasonReadFailed");
    case "read_completed":
      return t("outcomeReasonReadCompleted");
    case "retry_started":
      return t("outcomeReasonRetryStarted");
    case "predicate_mismatch":
      return t("outcomeReasonPredicateMismatch");
    case "prerequisite_denied":
      return t("outcomeReasonPrerequisiteDenied");
    case "predicate_matched":
      return t("outcomeReasonPredicateMatched");
    case "query_unavailable":
      return t("outcomeReasonQueryUnavailable");
    case "target_written":
      return t("outcomeReasonTargetWritten");
    case "no_evidence":
      return t("outcomeReasonNoEvidence");
    case "conflicting_evidence":
      return t("outcomeReasonConflictingEvidence");
  }
}

export function outcomeSourceText(
  source: ExecutionEvidence["source"],
  t: TFunction<"workbench">,
): string {
  switch (source) {
    case "host_read":
      return t("outcomeSourceHostRead");
    case "ordered_import":
      return t("outcomeSourceOrderedImport");
    case "trusted_host":
      return t("outcomeSourceTrustedHost");
  }
}
