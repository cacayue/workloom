import type { ExecutionGoal, ExecutionObservation, ExecutionScope, FirstExecutionContext, GitRefVerificationResult } from "@workloom/contracts";

export type GitVerificationScope = Pick<ExecutionScope, "threadId" | "runId" | "attemptId">;
type GitVerificationTicket = { goal: ExecutionGoal; finishOrder: number };
type GitVerificationVerdict = Pick<ExecutionObservation, "verdict" | "reason" | "gitComparison">;

export interface GitRefVerificationStore {
  context(ids: GitVerificationScope): { scope: ExecutionScope; context: FirstExecutionContext } | null;
  start(scope: ExecutionScope, targetKey: string, at: string): GitVerificationTicket;
  finish(ticket: GitVerificationTicket, result: GitVerificationVerdict, at: string): GitRefVerificationResult;
}
