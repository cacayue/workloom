import type { DelegationListResponse, DelegationSummary, PendingRequest } from "@workloom/contracts";

type Pending = (threadId: string) => readonly PendingRequest[];

export function withChildRequests(list: DelegationListResponse, pending: Pending): DelegationListResponse {
  return { ...list, items: list.items.map(row => {
    if (row.settledAt || !row.boundAttemptId || row.status !== "blocked") return row;
    const pendingRequests = pending(row.childThreadId).filter(request => request.attemptId === row.boundAttemptId);
    return { ...row, pendingRequests };
  }) };
}

export function agentRequests(row: DelegationSummary) {
  return row.pendingRequests?.map(request => {
    const identity = { requestId: request.id, attemptId: request.attemptId, kind: request.kind };
    if (request.kind === "approval") return { ...identity, prompt: request.prompt, requiresUser: true };
    if (request.questions.some(question => question.isSecret)) return { ...identity, requiresUser: true };
    return { ...identity, questions: request.questions };
  });
}
