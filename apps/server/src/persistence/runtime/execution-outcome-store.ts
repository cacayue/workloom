import {
  executionGoalSchema, executionObservationSchema, type ExecutionCounts, type ExecutionEvidence,
  type ExecutionGoal, type ExecutionObservation, type ThreadExecutionOutcomes, type ThreadToolCall,
} from "@workloom/contracts";
import { isDeepStrictEqual } from "node:util";
import { assessOutcome } from "../../shared/execution-outcome.ts";
import type { SqliteDb, WriteTxDb } from "../sqlite.ts";
import { executionStatement } from "./execution-statements.ts";
import { appendThreadEvent } from "./thread-events.ts";

export function executionCursor(db: SqliteDb, threadId: string) {
  return Number(executionStatement(db, "SELECT high_water FROM thread_clocks WHERE thread_id=?").get(threadId)?.high_water ?? 0);
}

export function executionWrite<T>(tx: WriteTxDb, write: () => T) {
  tx.$client.exec("INSERT INTO execution_journal_guard VALUES (1)");
  const result = write();
  tx.$client.exec("DELETE FROM execution_journal_guard");
  return result;
}

export function journalTool(tx: WriteTxDb, attemptId: string, toolId: string, seq: number, captured = 1) {
  executionStatement(tx, `INSERT INTO execution_tool_versions
    SELECT attempt_id,tool_id,?,turn,name,status,summary,import_batch,?
    FROM conversation_tools WHERE attempt_id=? AND tool_id=?
    ON CONFLICT (attempt_id,tool_id,recorded_seq) DO UPDATE SET summary=excluded.summary`).run(seq, captured, attemptId, toolId);
}

const scopeSql = `
  FROM runs r JOIN attempts a ON a.run_id=r.id
  JOIN conversation_tools t ON t.attempt_id=a.id
  JOIN execution_tool_versions v ON v.rowid=(
    SELECT p.rowid FROM execution_tool_versions p
    WHERE p.attempt_id=t.attempt_id AND p.tool_id=t.tool_id AND p.recorded_seq<=?
    ORDER BY p.recorded_seq DESC LIMIT 1
  )
  WHERE r.thread_id=? AND r.rewound_at IS NULL`;

function decodeTool(row: Record<string, unknown>): ThreadToolCall {
  return {
    ...(typeof row.summary === "string" ? JSON.parse(row.summary) as object : {}),
    attemptId: row.attempt_id, providerTurnId: row.turn, toolCallId: row.tool_id, name: row.name, status: row.status,
    ...(typeof row.import_batch === "string" && { importBatch: row.import_batch }),
  } as ThreadToolCall;
}

export function toolsThrough(db: SqliteDb, threadId: string, attemptIds: readonly string[], throughSeq: number) {
  if (!attemptIds.length) return [];
  return executionStatement(db, `SELECT v.* ${scopeSql}
    AND v.attempt_id IN (SELECT value FROM json_each(?))
    ORDER BY (SELECT min(recorded_seq) FROM execution_tool_versions
      WHERE attempt_id=v.attempt_id AND tool_id=v.tool_id), v.rowid`)
    .all(throughSeq, threadId, JSON.stringify(attemptIds)).map(decodeTool);
}

function decodeEvidence(row: Record<string, unknown>): ExecutionEvidence {
  return { ...(JSON.parse(String(row.payload)) as ExecutionObservation), recordedSeq: Number(row.recorded_seq) };
}

const receiptVerdicts = {
  read_failed: "blocked", read_completed: "satisfied", retry_started: "retrying",
  predicate_mismatch: "blocked", prerequisite_denied: "blocked", predicate_matched: "satisfied",
  query_unavailable: "unverified", target_written: "invalidated",
} as const;

// Internal receipt boundary only: no RPC, tool result or message is allowed to call this directly.
export function recordExecutionEvidence(
  tx: WriteTxDb, inputGoal: ExecutionGoal, inputObservation: ExecutionObservation, committedSeq?: number,
) {
  const goal = executionGoalSchema.parse(inputGoal);
  const observation = executionObservationSchema.parse(inputObservation);
  const { scope, goalId, targetVersion } = goal;
  const read = goal.kind === "structured_read";
  const owner = executionStatement(tx, `SELECT a.provider_turn_id AS turn, a.instance_id AS instanceId,
      a.provider_thread_id AS nativeThread, t.project_id AS projectId
    FROM attempts a JOIN runs r ON r.id=a.run_id JOIN threads t ON t.id=r.thread_id
    WHERE a.id=? AND r.id=? AND r.thread_id=? AND r.rewound_at IS NULL
      AND json_extract(r.first_context_json,'$.projectId') IS t.project_id
      AND NOT EXISTS (SELECT 1 FROM conversation_deletions d WHERE d.thread_id=t.id)`)
    .get(scope.attemptId, scope.runId, scope.threadId);
  const source = read ? scope.importBatch ? "ordered_import" : "host_read" : "trusted_host";
  if (!owner || (owner.turn !== scope.providerTurnId && !(owner.turn === null && source === "host_read")) ||
      observation.goalId !== goalId || observation.targetVersion !== targetVersion || observation.source !== source ||
      (read ? goal.label !== "read_target" || goal.targetKey !== undefined || observation.gitComparison !== undefined || !["read_failed", "read_completed", "retry_started"].includes(observation.reason) ||
        observation.calls.length !== 1 : goal.label !== "remote_ref" || !goal.targetKey || scope.importBatch !== undefined ||
        ["read_failed", "read_completed"].includes(observation.reason)) ||
      receiptVerdicts[observation.reason] !== observation.verdict) throw new Error("Invalid execution receipt");
  if (scope.importBatch && !executionStatement(tx, `SELECT 1 FROM conversation_imports WHERE id=? AND thread_id=?
      AND project_id=? AND instance_id=? AND provider_thread_id=? AND external=0 AND state='reading'`)
    .get(scope.importBatch, scope.threadId, owner.projectId!, owner.instanceId!, owner.nativeThread!)) {
    throw new Error("Invalid execution receipt batch");
  }
  for (const { toolCallId, ...reference } of observation.calls) {
    if (!isDeepStrictEqual(reference, scope)) throw new Error("Execution receipt scope mismatch");
    const call = executionStatement(tx, `SELECT turn, import_batch, status, json_extract(summary,'$.actionKind') AS kind
      FROM conversation_tools WHERE attempt_id=? AND tool_id=?`).get(scope.attemptId, toolCallId);
    if (!call || call.turn !== scope.providerTurnId || call.import_batch !== (scope.importBatch ?? null) ||
        (read && (call.kind !== "read" ||
          call.status !== (observation.verdict === "retrying" ? "running" : observation.verdict === "blocked" ? "failed" : "completed")))) {
      throw new Error("Execution receipt call mismatch");
    }
  }
  const prior = executionStatement(tx, "SELECT payload FROM execution_outcome_goals WHERE goal_id=? ORDER BY target_version DESC LIMIT 1").get(goalId);
  if (prior) {
    const previous = JSON.parse(String(prior.payload)) as ExecutionGoal;
    if (!isDeepStrictEqual({ ...previous, targetVersion }, goal)) throw new Error("Execution goal identity mismatch");
    if (targetVersion < previous.targetVersion) return;
  }
  const existing = executionStatement(tx, "SELECT payload FROM execution_outcome_evidence WHERE evidence_id=?").get(observation.evidenceId);
  if (existing) {
    if (!isDeepStrictEqual(JSON.parse(String(existing.payload)), observation)) throw new Error("Execution evidence ID conflict");
    return;
  }
  const seq = committedSeq ?? appendThreadEvent(tx, scope.threadId, { kind: "historyChanged", executionRunId: scope.runId }, observation.at);
  executionStatement(tx, `INSERT INTO execution_outcome_goals VALUES (?,?,?,?,?,?)
    ON CONFLICT(goal_id,target_version) DO NOTHING`).run(scope.attemptId, goalId, targetVersion, scope.importBatch ?? null, seq, JSON.stringify(goal));
  executionStatement(tx, "INSERT INTO execution_outcome_evidence VALUES (?,?,?,?,?)")
    .run(observation.evidenceId, goalId, targetVersion, seq, JSON.stringify(observation));
}

// Retain the old Host projection at the same cutoff as the durable receipt.
export function projectRecoveredReads(tx: WriteTxDb, scope: ExecutionGoal["scope"], recovered: readonly string[], seq: number) {
  for (const toolId of recovered) {
    const patched = executionStatement(tx, `UPDATE conversation_tools SET summary=json_set(summary,'$.readRecovered',json('true'))
      WHERE attempt_id=? AND tool_id=? AND turn=? AND status='failed' AND import_batch IS ?
      AND json_extract(summary,'$.readRecovered') IS NOT 1`).run(scope.attemptId, toolId, scope.providerTurnId, scope.importBatch ?? null);
    if (patched.changes) journalTool(tx, scope.attemptId, toolId, seq, scope.importBatch ? 2 : 1);
  }
}

function counts(): ExecutionCounts {
  return { toolCalls: 0, failedCalls: 0, declinedCalls: 0, legacyRecoveredCalls: 0, legacyCalls: 0,
    unorderedImportCalls: 0, blockedGoals: 0, unverifiedGoals: 0, pendingGoals: 0, satisfiedGoals: 0 };
}

export function readExecutionOutcomes(db: SqliteDb, threadId: string, throughSeq: number, runId?: string): ThreadExecutionOutcomes {
  const byRun = new Map<string, { runId: string; counts: ExecutionCounts; outcomes: ReturnType<typeof assessOutcome>[] }>();
  const totals = counts();
  const entry = (id: string) => {
    const prior = byRun.get(id);
    if (prior) return prior;
    const created = { runId: id, counts: counts(), outcomes: [] };
    byRun.set(id, created);
    return created;
  };
  if (runId) entry(runId);
  const runFilter = runId ? " AND r.id=?" : "";
  const ids = runId ? [runId] : [];
  // A legacy write can carry forward a flag already projected by the new Host.
  // Classify the flag where it first appeared, within the same call scope and cutoff.
  for (const row of executionStatement(db, `SELECT r.id,
      count(*) AS toolCalls, sum(v.status='failed') AS failedCalls, sum(v.status='declined') AS declinedCalls,
      sum(CASE WHEN json_extract(v.summary,'$.readRecovered')=1 THEN (
        SELECT p.captured=0 FROM execution_tool_versions p
        WHERE p.attempt_id=v.attempt_id AND p.tool_id=v.tool_id AND p.turn=v.turn
          AND p.import_batch IS v.import_batch AND p.recorded_seq<=v.recorded_seq
          AND json_extract(p.summary,'$.readRecovered')=1
        ORDER BY p.recorded_seq LIMIT 1
      ) ELSE 0 END) AS legacyRecoveredCalls,
      sum(v.captured=0) AS legacyCalls,
      sum(v.import_batch IS NOT NULL AND v.captured<>2) AS unorderedImportCalls
    ${scopeSql}${runFilter} GROUP BY r.id`).all(throughSeq, threadId, ...ids)) {
    const { id, ...stats } = row;
    Object.assign(entry(String(id)).counts, stats);
  }
  const rows = executionStatement(db, `SELECT g.goal_id, g.payload AS goal, e.payload, e.recorded_seq,
      (r.finished_at IS NOT NULL OR a.native_outcome IS NOT NULL OR a.lost_at IS NOT NULL) AS settled
    FROM execution_outcome_goals g JOIN attempts a ON a.id=g.attempt_id JOIN runs r ON r.id=a.run_id
    LEFT JOIN execution_outcome_evidence e ON e.goal_id=g.goal_id AND e.target_version=g.target_version AND e.recorded_seq<=?
    WHERE r.thread_id=? AND r.rewound_at IS NULL AND g.recorded_seq<=?
      AND g.target_version=(SELECT max(p.target_version) FROM execution_outcome_goals p
        WHERE p.goal_id=g.goal_id AND p.recorded_seq<=?)
    ${runFilter} ORDER BY g.goal_id`).all(throughSeq, threadId, throughSeq, throughSeq, ...ids);
  let current: { goal: ExecutionGoal; facts: ExecutionEvidence[]; settled: boolean } | undefined;
  const project = () => {
    if (!current) return;
    const view = assessOutcome(current.goal, current.facts, throughSeq, current.settled);
    const run = entry(current.goal.scope.runId);
    run.outcomes.push(view);
    run.counts[`${view.status}Goals`]++;
  };
  for (const row of rows) {
    if (current?.goal.goalId !== row.goal_id) {
      project();
      current = { goal: JSON.parse(String(row.goal)) as ExecutionGoal, facts: [], settled: !!row.settled };
    }
    if (row.payload !== null) current!.facts.push(decodeEvidence(row));
  }
  project();
  const priority = { blocked: 0, unverified: 1, pending: 2, satisfied: 3 };
  for (const { counts, outcomes } of byRun.values()) {
    for (const key of Object.keys(totals) as (keyof ExecutionCounts)[]) totals[key] += counts[key];
    outcomes.sort((a, b) => priority[a.status] - priority[b.status]);
  }
  return { version: 1, throughSeq, ...(runId && { runId }), totals, runs: [...byRun.values()] };
}
