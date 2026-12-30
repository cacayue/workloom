import { randomUUID } from "node:crypto";
import type { ExecutionGoal, FirstExecutionContext } from "@workloom/contracts";
import type { GitRefVerificationStore } from "../../shared/ports/git-ref-verification.ts";
import { executionCursor, recordExecutionEvidence } from "./execution-outcome-store.ts";
import { type SqliteDb, withWriteTx } from "../sqlite.ts";

export function createGitRefVerificationStore(db: SqliteDb): GitRefVerificationStore {
  return {
    context(ids) {
      const row = db.$client.prepare(`SELECT a.provider_turn_id AS turn, r.first_context_json AS context
        FROM attempts a JOIN runs r ON r.id=a.run_id JOIN threads t ON t.id=r.thread_id
        WHERE a.id=? AND r.id=? AND t.id=? AND r.rewound_at IS NULL
        AND json_extract(r.first_context_json,'$.projectId') IS t.project_id
        AND NOT EXISTS (SELECT 1 FROM conversation_deletions d WHERE d.thread_id=t.id)`)
        .get(ids.attemptId, ids.runId, ids.threadId);
      if (typeof row?.turn !== "string") return null;
      return { scope: { ...ids, providerTurnId: row.turn }, context: JSON.parse(String(row.context)) as FirstExecutionContext };
    },
    start(scope, targetKey, at) {
      return withWriteTx(db, tx => {
        const previous = tx.$client.prepare(`SELECT g.payload, max(CAST(json_extract(e.payload,'$.order') AS INTEGER)) AS last_order
          FROM execution_outcome_goals g JOIN execution_outcome_evidence e
          ON e.goal_id=g.goal_id AND e.target_version=g.target_version
          WHERE g.attempt_id=? AND json_extract(g.payload,'$.kind')='git_ref_sync'
          AND json_extract(g.payload,'$.targetKey')=? GROUP BY g.goal_id,g.target_version`).get(scope.attemptId, targetKey);
        const goal: ExecutionGoal = previous ? JSON.parse(String(previous.payload)) : {
          scope, goalId: randomUUID(), kind: "git_ref_sync", criterionVersion: 1, targetVersion: 1, label: "remote_ref", targetKey,
        };
        const order = Math.ceil(Number(previous?.last_order ?? 0) / 2) * 2 + 1;
        recordExecutionEvidence(tx, goal, {
          goalId: goal.goalId, targetVersion: goal.targetVersion, evidenceId: randomUUID(), order,
          source: "trusted_host", verdict: "retrying", reason: "retry_started", calls: [], at,
        });
        return { goal, finishOrder: order + 1 };
      });
    },
    finish({ goal, finishOrder }, result, at) {
      return withWriteTx(db, tx => {
        const evidenceId = randomUUID();
        recordExecutionEvidence(tx, goal, {
          goalId: goal.goalId, targetVersion: goal.targetVersion, evidenceId, order: finishOrder,
          source: "trusted_host", calls: [], at, ...result,
        });
        return { goalId: goal.goalId, evidenceId, throughSeq: executionCursor(tx, goal.scope.threadId) };
      });
    },
  };
}
