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
  readonly candidateIssue?: string;
}

export interface ResponsibilityTransferAuth {
  readonly callerThreadId: string;
  readonly callerKind: "agent" | "user";
  readonly callerRunId?: string;
  readonly operator: string;
  readonly authorizedPeerThreadIds?: ReadonlySet<string>;
  readonly verifiedDelegationIds?: ReadonlySet<string>;
  readonly onTargetsPresented?: (delegationIds: readonly string[]) => void;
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
  readonly candidateCheckoutPath?: string | null;
}

export interface RelevantChildWriter {
  readonly delegationId: string;
  readonly handle: string;
  readonly childThreadId: string;
  readonly childCwd: string | null;
  readonly isActive: boolean;
  readonly reason: "associated_deliverable" | "unattributed_member_writer" | "same_checkout" | "undetermined_checkout";
}

export interface ResponsibilityStore {
  readonly read: (query: HandoffReadQuery, scope: ResponsibilityReadScope) => HandoffReadResponse;
  readonly get: (deliverableRef: string) => DeliverableResponsibility | null;
  readonly resolveCandidateSource: (input: {
    readonly callerThreadId: string;
    readonly callerKind: "agent" | "user";
    readonly mode: "read" | "transfer";
    readonly action?: "transfer" | "complete" | "terminate";
    readonly deliverableRef?: string;
    readonly explicitSourceThreadId?: string | null;
    readonly toThreadId?: string;
    readonly includeCandidate?: boolean;
    readonly authorizedPeerThreadIds?: ReadonlySet<string>;
  }) => { readonly sourceThreadId: string | null; readonly authorized: boolean };
  readonly listRelevantChildWriters: (input: {
    readonly sourceThreadId: string;
    readonly deliverableRef: string;
    readonly associatedDelegationIds?: readonly string[];
    readonly associatedInputIds?: readonly string[];
    readonly candidateCheckoutPaths: readonly string[];
  }) => readonly RelevantChildWriter[];
  readonly transfer: (
    input: HandoffTransferBody,
    at: IsoDateTime,
    auth: ResponsibilityTransferAuth,
    preflight?: ResponsibilityTransferPreflight,
  ) => HandoffTransferResult;
}
