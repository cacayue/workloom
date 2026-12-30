import {
  RUNTIME_REQUEST_DECISION_OUTCOMES,
  type PendingRequest,
  type RuntimeRequestDecisionOutcome,
  type RuntimeRequestDecisionRecord,
  type RuntimeRequestReview,
} from "@workloom/contracts";
import type { DecisionReceiptDisplayOutcome } from "./runtime-request-card";

const DURABLE_DECISION_OUTCOMES = new Set<string>(RUNTIME_REQUEST_DECISION_OUTCOMES);

export type DecisionReceiptItem = {
  key: string;
  requestId: string;
  sourceLabel: string;
  sourceKind: "main" | "member";
  outcome: DecisionReceiptDisplayOutcome;
  promptSummary?: string | undefined;
};

/** Strictly scopes identity to (threadId, attemptId, requestId); never merges by title or prompt. */
export function decisionKey(threadId: string, attemptId: string, requestId: string): string {
  return JSON.stringify([threadId, attemptId, requestId]);
}

export function requestIdentityKey(threadId: string, request: Pick<PendingRequest, "attemptId" | "id">): string {
  return JSON.stringify([threadId, request.attemptId, request.id]);
}

export function isDurableDecisionOutcome(outcome: string): outcome is RuntimeRequestDecisionOutcome {
  return DURABLE_DECISION_OUTCOMES.has(outcome);
}

/**
 * Drops pending requests that already have a matching review or durable decision for the exact
 * (attemptId, requestId). Requests lacking an attemptId are never matched or merged.
 */
export function filterActivePendingRequests(
  requests: readonly PendingRequest[],
  reviews: readonly RuntimeRequestReview[] | undefined,
  decisions: readonly RuntimeRequestDecisionRecord[] | undefined,
): PendingRequest[] {
  return requests.filter(request => {
    if (!request.attemptId) return true;
    if (reviews?.some(review => review.attemptId === request.attemptId && review.requestId === request.id)) {
      return false;
    }
    if (decisions?.some(decision => decision.attemptId === request.attemptId && decision.requestId === request.id)) {
      return false;
    }
    return true;
  });
}

/** Combines authoritative Host decisions with just-resolved local records, preferring Host entries. */
export function mergeDecisionRecords(
  threadId: string,
  authoritative: readonly RuntimeRequestDecisionRecord[] | undefined,
  local: ReadonlyMap<string, RuntimeRequestDecisionRecord> | undefined,
): RuntimeRequestDecisionRecord[] {
  const merged = new Map<string, RuntimeRequestDecisionRecord>();
  for (const decision of authoritative ?? []) {
    merged.set(decisionKey(threadId, decision.attemptId, decision.requestId), decision);
  }
  if (local) {
    for (const [key, decision] of local) {
      if (!merged.has(key)) merged.set(key, decision);
    }
  }
  return [...merged.values()];
}

/**
 * Never falls back to `user_input` question prompts when any question is marked secret,
 * matching the Host contract that omits secret prompt summaries.
 */
export function decisionPromptSummary(
  request: PendingRequest,
  decision?: RuntimeRequestDecisionRecord,
): string | undefined {
  if (decision?.promptSummary) return decision.promptSummary;
  if (request.kind === "approval") return request.prompt;
  if (request.questions.some(question => question.isSecret)) return undefined;
  return request.questions[0]?.prompt;
}
