import type { DelegationResultMeta, FirstExecutionContext, ModelSelection } from "@workloom/contracts";

export const DELEGATION_ACTIVE_STATUSES = [
  "queued",
  "starting",
  "running",
  "blocked",
  "recovering",
  "awaiting_restart_continuation",
] as const;
const DELEGATION_TERMINAL_STATUSES = [
  "completed",
  "failed",
  "child_exited",
  "interrupted",
  "cancelled",
] as const;
export const DELEGATION_STATUSES = [...DELEGATION_ACTIVE_STATUSES, ...DELEGATION_TERMINAL_STATUSES] as const;
type DelegationStatus = (typeof DELEGATION_STATUSES)[number];
export const DELEGATION_CLEANUP_STATES = ["none", "pending", "done"] as const;
type DelegationCleanupState = (typeof DELEGATION_CLEANUP_STATES)[number];
export const DELEGATION_READONLY_VERIFICATIONS = ["clean", "violation", "unverifiable"] as const;
type DelegationReadonlyVerification = (typeof DELEGATION_READONLY_VERIFICATIONS)[number];

interface DelegationTarget {
  readonly instanceId: string;
  readonly model: string;
  readonly options?: ModelSelection["options"];
}

export interface DelegationRecord {
  readonly id: string;
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly shortHandle: string;
  readonly requestKey: string;
  readonly payloadHash: string;
  readonly depth: number;
  readonly requestedTarget: DelegationTarget;
  readonly actualTarget: DelegationTarget | null;
  readonly childThreadId: string;
  readonly boundRunId: string | null;
  readonly boundAttemptId: string | null;
  readonly status: DelegationStatus;
  readonly beforeFingerprint: string | null;
  readonly afterFingerprint: string | null;
  readonly readonlyVerification: DelegationReadonlyVerification | null;
  readonly resultRefJson: string | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly cancelRequestedAt: string | null;
  readonly cleanupState: DelegationCleanupState;
  readonly notifiedInputId: string | null;
  readonly readAt: string | null;
  readonly consumedByRunId: string | null;
  readonly consumedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly settledAt: string | null;
}

export interface AdmitDelegationInput {
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly requestKey: string;
  readonly payloadHash: string;
  readonly prompt: string;
  readonly title?: string;
  readonly requestedTarget: DelegationTarget;
  readonly firstContext: FirstExecutionContext;
  readonly beforeFingerprint?: string | null;
  readonly maxActiveSlots?: number;
  readonly at: string;
}

export interface AdmitDelegationResult {
  readonly kind: "admitted" | "replayed";
  readonly delegation: DelegationRecord;
}

export interface DelegationStore {
  isRoot(threadId: string): boolean;
  activeCaller(threadId: string, sessionId: string, instanceId: string): {
    runId: string; context: FirstExecutionContext;
  } | undefined;
  admit(input: AdmitDelegationInput): AdmitDelegationResult;
  getById(id: string): DelegationRecord | null;
  getByHandle(parent: string, handle: string): DelegationRecord | null;
  listByParent(parent: string): DelegationRecord[];
  hasActiveDelegations(parent: string): boolean;
  cancelDelegationCas(id: string, at: string): DelegationRecord | null;
  finishCleanup(id: string, at: string): void;
  pendingCleanup(): { delegation: DelegationRecord; cwd: string }[];
  recoverDelegations(at: string): void;
  readDelegationResult(key: DelegationResultMeta, at: string): DelegationRecord | null;
  markDelegationConsumed(key: DelegationResultMeta, runId: string, at: string): boolean;
  fingerprintTarget(runId: string): { cwd: string; before: string | null } | undefined;
}
