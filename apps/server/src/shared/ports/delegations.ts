import type { RecoveryAdmission } from "../recovery-command.ts";
import {
  DELEGATION_ACTIVE_STATUSES,
  DELEGATION_STATUSES,
  type DelegationDeliverable,
  type DelegationResultDispositionRecord,
  type DelegationResultMeta,
  type DelegationStatus,
  type DelegationTarget,
  type ExecutionAdoptionRecord,
  type FirstExecutionContext,
  type InterruptDelegationResult,
  type ModelSelection,
  type PresetSourceVersion,
  type RecordDelegationDispositionBody,
  type RuntimeMode,
} from "@workloom/contracts";

export { DELEGATION_ACTIVE_STATUSES, DELEGATION_STATUSES };
export const DELEGATION_CLEANUP_STATES = ["none", "pending", "done"] as const;
type DelegationCleanupState = (typeof DELEGATION_CLEANUP_STATES)[number];

interface FrozenSelectedSkill {
  readonly name: string;
  readonly source: "explicit" | "preset" | "prompt";
  readonly scope?: string;
  readonly path?: string;
}

export interface FrozenDelegationAdoptionSnapshot {
  readonly requestedTarget: ModelSelection;
  readonly requestedRuntimeMode: RuntimeMode;
  readonly presetSource?: PresetSourceVersion;
  readonly presetPrompt?: string;
  readonly selectedSkills?: readonly FrozenSelectedSkill[];
  readonly refs?: readonly string[];
  readonly cwd: string;
  readonly reselectionReason?: string;
}

export interface DelegationRecord {
  readonly role?: string;
  readonly title?: string;
  readonly taskSummary?: string;
  readonly runtimeMode: FirstExecutionContext["policy"]["runtimeMode"];
  readonly id: string;
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly shortHandle: string;
  readonly requestKey: string;
  readonly payloadHash: string;
  readonly depth: number;
  readonly requestedTarget: DelegationTarget;
  readonly actualTarget: DelegationTarget | null;
  readonly presetId?: string;
  readonly presetSource?: PresetSourceVersion;
  readonly adoption?: ExecutionAdoptionRecord;
  readonly childThreadId: string;
  readonly followUpInputId: string | null;
  readonly boundRunId: string | null;
  readonly boundAttemptId: string | null;
  readonly status: DelegationStatus;
  readonly resultBody: string | null;
  readonly readByRunId: string | null;
  readonly resultRefJson: string | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly cancelRequestedAt: string | null;
  readonly cleanupState: DelegationCleanupState;
  readonly notifiedInputId: string | null;
  readonly readAt: string | null;
  readonly consumedByRunId: string | null;
  readonly consumedAt: string | null;
  readonly resultDisposition?: DelegationResultDispositionRecord;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly settledAt: string | null;
}

export interface AdmitDelegationInput {
  readonly isolated?: boolean;
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly requestKey: string;
  readonly payloadHash: string;
  readonly prompt: string;
  readonly role?: string;
  readonly title?: string;
  readonly requestedTarget: DelegationTarget;
  readonly firstContext: FirstExecutionContext;
  readonly presetId?: string;
  readonly presetSource?: PresetSourceVersion;
  readonly presetPrompt?: string;
  readonly requestedRuntimeMode?: FirstExecutionContext["policy"]["runtimeMode"];
  readonly selectedSkills?: readonly {
    readonly name: string;
    readonly source: "explicit" | "preset" | "prompt";
    readonly scope?: string;
    readonly path?: string;
  }[];
  readonly refs?: readonly string[];
  readonly reselectionReason?: string;
  readonly maxActiveSlots?: number;
  readonly at: string;
}

export interface AdmitDelegationResult {
  readonly kind: "admitted" | "replayed";
  readonly delegation: DelegationRecord;
}

export interface DelegationFilters {
  readonly includeTerminal?: boolean;
  readonly handle?: string;
  readonly delegationId?: string;
  readonly boundRunId?: string;
}

export interface ActiveDelegationCounts {
  readonly activeDelegationCount: number;
  readonly blockedAttempts: readonly {
    readonly childThreadId: string;
    readonly boundAttemptId: string;
  }[];
}

export interface MemberFollowUpAuthority {
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly parentPolicy?: FirstExecutionContext["policy"];
  readonly originalIdentityUnknown: boolean;
  readonly presetRuntimeMode?: RuntimeMode;
  readonly explicitReadOnly: boolean;
  readonly legacyMode?: "approval-required";
  readonly workspaceReadonly: boolean;
  readonly childContext?: FirstExecutionContext;
}

export interface DelegationStore {
  readMemberFollowUpAuthority(threadId: string): MemberFollowUpAuthority | undefined;
  managedChild(threadId: string): { parentThreadId: string; parentRunId: string; context: FirstExecutionContext; presetRuntimeMode?: RuntimeMode } | undefined;
  rootCollaborationEnabled(threadId: string): boolean | undefined;
  activeCaller(threadId: string, sessionId: string, instanceId: string): {
    runId: string; attemptId?: string; context: FirstExecutionContext;
  } | undefined;
  admit(input: AdmitDelegationInput): AdmitDelegationResult;
  getById(id: string): DelegationRecord | null;
  getByHandle(parent: string, handle: string): DelegationRecord | null;
  getByRequestKey(parent: string, requestKey: string, filters?: DelegationFilters): DelegationRecord | null;
  ownsChild(parent: string, child: string): boolean;
  steerExecutionRunId?(row: DelegationRecord): string | undefined;
  listByParent(parent: string, childThreadId?: string): DelegationRecord[];
  listActiveCountsByParents?(parentThreadIds: readonly string[]): Map<string, ActiveDelegationCounts>;
  hasPendingWork(threadId: string): boolean;
  hasActiveDelegations(parent: string): boolean;
  cancelForThread(threadId: string, at: string, deleting: boolean): DelegationRecord[];
  cancelDelegationCas(id: string, at: string): DelegationRecord | null;
  finishCleanup(id: string, at: string): void;
  pendingCleanup(): { delegation: DelegationRecord; cwd: string }[];
  recoverDelegations(at: string): void;
  readDelegationResult(key: DelegationResultMeta, at: string, runId: string, parentAttemptId?: string, readKey?: string): DelegationRecord | null;
  markDelegationConsumed(key: DelegationResultMeta, runId: string, at: string): boolean;
  activePolicyForRun(runId: string): {
    parentRuntimeMode: FirstExecutionContext["policy"]["runtimeMode"];
    parentMaxRuntimeMode?: FirstExecutionContext["policy"]["runtimeMode"];
  } | undefined;
  getAdoptionSnapshot?(runId: string, inputId: string): FrozenDelegationAdoptionSnapshot | null;
  recordRejection(parentThreadId: string, parentRunId: string, target: DelegationTarget, errorCode: string, errorMessage: string | undefined, at: string, request?: { requestKey: string; presetId?: string }): void;
  claimInterrupt?(scope: string, requestKey: string, childThreadId: string, payload: string,
    allowNew: boolean): RecoveryAdmission<InterruptDelegationResult>;
  recordInterruptReceipt?(result: InterruptDelegationResult, at: string, reason?: string, scope?: string): void;
  recordResultDisposition?(delegationId: string, input: RecordDelegationDispositionBody, at: string, recordedByRunId?: string): DelegationResultDispositionRecord | null;
  listRegisteredDeliverables?(delegationId: string, boundRunId: string): DelegationDeliverable[];
  registerDeliverables?(
    delegationId: string,
    input: {
      readonly requestKey: string;
      readonly boundRunId: string;
      readonly items: readonly { readonly kind: "file" | "pr_link"; readonly ref: string }[];
    },
    at: string,
  ): DelegationDeliverable[] | null;
}
