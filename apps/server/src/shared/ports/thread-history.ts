import type { HistoryRound, ThreadInput } from "@workloom/contracts";

export type LedgerSourceKind =
  | ThreadInput["sourceKind"]
  | "delegation"
  | "delegation_follow_up";

export interface ThreadContinuityLedgerInput {
  readonly input: ThreadInput;
  readonly ledgerOrdinal: number;
  readonly sourceKind: LedgerSourceKind;
  readonly delegationId?: string;
  readonly acceptedSeq: number | null;
  readonly lastEventSeq: number | null;
  readonly steerDeliverySeq: number | null;
}

export interface ThreadContinuityLedger {
  readonly inputs: readonly ThreadContinuityLedgerInput[];
  readonly attemptDispatchSeq: ReadonlyMap<string, number>;
}

export interface ThreadHistory {
  /** Newest accepted rounds first. A cursor belongs to exactly one thread. */
  page(threadId: string, limit: number, beforeInputId?: string): {
    rounds: readonly HistoryRound[];
    nextBeforeInputId: string | null;
  } | null;
  expand(threadId: string, inputId: string): (HistoryRound & {
    assistantMessageIds: readonly string[];
    cwd: string | undefined;
    inputs: readonly ThreadInput[];
  }) | null;
  /** Authoritative ledger inputs in SQLite acceptance order with restored sourceKind and event seqs. */
  continuityLedger?(threadId: string): ThreadContinuityLedger | null;
}
