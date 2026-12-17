import type {
  DeliverableResponsibility,
  HandoffReadQuery,
  HandoffReadResponse,
  HandoffTransferBody,
  HandoffTransferResult,
  IsoDateTime,
} from "@workloom/contracts";

export interface ResponsibilityTransferPreflight {
  readonly writerUnknown?: boolean;
  readonly writerUnknownReason?: string;
  readonly candidateChanged?: boolean;
  readonly candidateChangedReason?: string;
}

export interface ResponsibilityStore {
  readonly read: (query: HandoffReadQuery) => HandoffReadResponse;
  readonly get: (deliverableRef: string) => DeliverableResponsibility | null;
  readonly transfer: (
    input: HandoffTransferBody,
    at: IsoDateTime,
    preflight?: ResponsibilityTransferPreflight,
  ) => HandoffTransferResult;
}
