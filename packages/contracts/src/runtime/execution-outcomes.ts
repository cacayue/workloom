import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

const id = z.string().min(1);
const seq = z.int().nonnegative();

export const executionScopeSchema = z.object({
  threadId: id, runId: id, attemptId: id, providerTurnId: id,
  importBatch: id.exactOptional(),
});
export const executionToolRefSchema = executionScopeSchema.extend({ toolCallId: id });

export const executionGoalSchema = z.object({
  goalId: z.uuid(), scope: executionScopeSchema,
  kind: z.enum(["structured_read", "git_ref_sync"]),
  criterionVersion: z.literal(1), targetVersion: z.int().positive(),
  label: z.enum(["read_target", "remote_ref"]),
  targetKey: z.string().regex(/^[a-f0-9]{64}$/).exactOptional(),
});

export const executionObservationSchema = z.object({
  evidenceId: z.uuid(), goalId: z.uuid(), targetVersion: z.int().positive(),
  // This is the verification order, not the thread's durable ingestion cursor.
  order: z.int().positive(),
  source: z.enum(["host_read", "ordered_import", "trusted_host"]),
  verdict: z.enum(["retrying", "satisfied", "blocked", "unverified", "invalidated"]),
  reason: z.enum(["read_failed", "read_completed", "retry_started", "predicate_mismatch",
    "prerequisite_denied", "predicate_matched", "query_unavailable", "target_written"]),
  at: z.iso.datetime({ offset: true }),
  calls: z.array(executionToolRefSchema),
  gitComparison: z.object({ expected: z.string().regex(/^[a-f0-9]{12}$/),
    actual: z.string().regex(/^[a-f0-9]{12}$/).nullable() }).exactOptional(),
});
const evidence = executionObservationSchema.extend({ recordedSeq: seq });

const outcome = z.object({
  goal: executionGoalSchema,
  status: z.enum(["pending", "satisfied", "blocked", "unverified"]),
  retrying: z.boolean(),
  reason: z.union([executionObservationSchema.shape.reason, z.enum(["no_evidence", "conflicting_evidence"])]),
  evidence: z.array(evidence),
  location: executionToolRefSchema.exactOptional(),
  lastSatisfiedAt: z.iso.datetime({ offset: true }).exactOptional(),
  recoveredCalls: z.array(executionToolRefSchema),
});

const counts = z.object({
  toolCalls: seq, failedCalls: seq, declinedCalls: seq, legacyRecoveredCalls: seq,
  legacyCalls: seq, unorderedImportCalls: seq, blockedGoals: seq, unverifiedGoals: seq,
  pendingGoals: seq, satisfiedGoals: seq,
});
export const threadExecutionOutcomesSchema = z.object({
  version: z.literal(1),
  throughSeq: seq,
  runId: id.exactOptional(),
  // Without runId this covers all visible local runs, independent of the history window.
  totals: counts,
  runs: z.array(z.object({ runId: id, counts, outcomes: z.array(outcome) })),
});

export type ExecutionScope = DeepReadonly<z.infer<typeof executionScopeSchema>>;
export type ExecutionToolRef = DeepReadonly<z.infer<typeof executionToolRefSchema>>;
export type ExecutionGoal = DeepReadonly<z.infer<typeof executionGoalSchema>>;
export type ExecutionObservation = DeepReadonly<z.infer<typeof executionObservationSchema>>;
export type ExecutionEvidence = DeepReadonly<z.infer<typeof evidence>>;
export type ExecutionOutcome = DeepReadonly<z.infer<typeof outcome>>;
export type ExecutionCounts = z.infer<typeof counts>;
export type ThreadExecutionOutcomes = DeepReadonly<z.infer<typeof threadExecutionOutcomesSchema>>;


export const gitRefVerificationTargetSchema = z.strictObject({
  targetKey: executionGoalSchema.shape.targetKey.unwrap(),
  remote: z.literal("origin"),
  ref: z.string().startsWith("refs/heads/"),
  expectedCommit: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
});
export const confirmGitRefVerificationSchema = gitRefVerificationTargetSchema.extend({ confirm: z.literal(true) });
export const gitRefVerificationResultSchema = z.object({
  goalId: executionGoalSchema.shape.goalId,
  evidenceId: executionObservationSchema.shape.evidenceId,
  throughSeq: seq,
});
export type GitRefVerificationTarget = z.infer<typeof gitRefVerificationTargetSchema>;
export type ConfirmGitRefVerification = z.infer<typeof confirmGitRefVerificationSchema>;
export type GitRefVerificationResult = z.infer<typeof gitRefVerificationResultSchema>;
