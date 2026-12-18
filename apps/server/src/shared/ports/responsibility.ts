import type {
  DeliverableCandidateBaseline,
  DeliverableResponsibility,
  HandoffReadQuery,
  HandoffReadResponse,
  HandoffTransferBody,
  HandoffTransferResult,
  IsoDateTime,
  ResponsibilityTransferAction,
} from "@workloom/contracts";

export interface ResponsibilityApprovalScope {
  readonly deliverableRef: string;
  readonly action: ResponsibilityTransferAction;
  readonly expectedVersion: number;
  readonly fromThreadId: string | null;
  readonly toThreadId: string;
}

export interface VerifiedResponsibilityApproval {
  readonly grantId: string;
  readonly scope: ResponsibilityApprovalScope;
}

export interface ResponsibilityConfirmationRequestContext {
  readonly scope: ResponsibilityApprovalScope;
  readonly payloadHash: string;
  readonly effectiveCandidate?: DeliverableCandidateBaseline;
  readonly fromThreadTitle: string | null;
  readonly toThreadTitle: string;
  readonly existingTitle?: string | null;
  readonly existingScopeBoundary?: string | null;
}

export interface ResponsibilityReadScope {
  readonly callerThreadId: string;
  readonly callerKind: "agent" | "user";
  readonly projectId: string | null;
  readonly worktreeId: string | null;
  readonly authorizedPeerThreadIds?: ReadonlySet<string>;
  readonly currentCandidate?: DeliverableCandidateBaseline;
}

export interface ResponsibilityTransferAuth {
  readonly callerThreadId: string;
  readonly callerKind: "agent" | "user";
  readonly callerRunId?: string;
  readonly operator: string;
  readonly authorizedPeerThreadIds?: ReadonlySet<string>;
  readonly verifiedApproval?: VerifiedResponsibilityApproval;
  readonly requestConfirmation?: (
    context: ResponsibilityConfirmationRequestContext,
  ) => HandoffTransferResult;
  readonly recheck?: () => void;
}

export interface ResponsibilityTransferPreflight {
  readonly writerUnknown?: boolean;
  readonly writerUnknownReason?: string;
  readonly candidateMissing?: boolean;
  readonly candidateMissingReason?: string;
  readonly candidateChanged?: boolean;
  readonly candidateChangedReason?: string;
  readonly verifiedCandidate?: DeliverableCandidateBaseline;
}

export interface ResponsibilityStore {
  readonly read: (query: HandoffReadQuery, scope: ResponsibilityReadScope) => HandoffReadResponse;
  readonly get: (deliverableRef: string) => DeliverableResponsibility | null;
  readonly transfer: (
    input: HandoffTransferBody,
    at: IsoDateTime,
    auth: ResponsibilityTransferAuth,
    preflight?: ResponsibilityTransferPreflight,
  ) => HandoffTransferResult;
}
