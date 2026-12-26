import type { DelegationSummary } from "@workloom/contracts";

export function sameDelegationBinding(a: DelegationSummary, b: DelegationSummary) {
  return a.id === b.id && a.parentThreadId === b.parentThreadId && a.parentRunId === b.parentRunId &&
    a.childThreadId === b.childThreadId && a.boundRunId === b.boundRunId && a.boundAttemptId === b.boundAttemptId;
}
