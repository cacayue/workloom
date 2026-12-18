import type {
  DeliverableCandidateBaseline,
  DeliverableResponsibility,
  HandoffReadQuery,
  HandoffReadResponse,
  HandoffTransferBody,
  HandoffTransferResult,
  IsoDateTime,
} from "@workloom/contracts";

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
