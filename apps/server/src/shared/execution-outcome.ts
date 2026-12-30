import type { ExecutionEvidence, ExecutionGoal, ExecutionOutcome, ExecutionToolRef } from "@workloom/contracts";

function toolRefKey(ref: ExecutionToolRef) {
  return JSON.stringify([ref.threadId, ref.runId, ref.attemptId, ref.providerTurnId, ref.importBatch ?? null, ref.toolCallId]);
}

export function assessOutcome(goal: ExecutionGoal, evidence: readonly ExecutionEvidence[], throughSeq: number, settled: boolean): ExecutionOutcome {
  const ordered = evidence.filter(row => row.recordedSeq <= throughSeq && row.goalId === goal.goalId && row.targetVersion === goal.targetVersion)
    .sort((a, b) => a.order - b.order || a.evidenceId.localeCompare(b.evidenceId));
  let status: ExecutionOutcome["status"] = "pending";
  let reason: ExecutionOutcome["reason"] = "no_evidence";
  let deciding: readonly ExecutionEvidence[] = [];
  let retrying = false;
  let lastSatisfiedAt: string | undefined;
  const failures = new Map<string, ExecutionToolRef>();
  const recovered = new Map<string, ExecutionToolRef>();
  for (let start = 0; start < ordered.length;) {
    const row = ordered[start]!;
    let end = start + 1;
    while (ordered[end]?.order === row.order) end++;
    const group = ordered.slice(start, end);
    start = end;
    if (group.some(other => other.verdict !== row.verdict || other.reason !== row.reason)) {
      status = "unverified";
      reason = "conflicting_evidence";
      deciding = group;
      retrying = false;
      continue;
    }
    if (row.verdict === "retrying") {
      retrying = !settled;
      if (!deciding.length) deciding = group;
      continue;
    }
    retrying = false;
    deciding = group;
    reason = row.reason;
    status = row.verdict === "invalidated" ? "unverified" : row.verdict;
    if (status === "blocked") {
      for (const entry of group) for (const call of entry.calls) failures.set(toolRefKey(call), call);
    } else if (status === "satisfied") {
      lastSatisfiedAt = row.at;
      for (const [id, call] of failures) recovered.set(id, call);
      failures.clear();
    }
  }
  if (status === "pending" && settled) status = "unverified";
  const location = deciding.flatMap(row => row.calls)[0] ?? ordered.flatMap(row => row.calls)[0];
  return { goal, status, reason, evidence: ordered, retrying, recoveredCalls: [...recovered.values()],
    ...(location && { location }), ...(lastSatisfiedAt && { lastSatisfiedAt }) };
}
