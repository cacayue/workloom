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
  readonly briefedByAttempt?: ReadonlyMap<string, ReadonlySet<string>>;
  readonly attemptDispatchSeq: ReadonlyMap<string, number>;
}

export interface ThreadHistoryReadOptions {
  /** Only include inputs whose acceptance event rowid is <= maxEventRowId (prevents future message leaks). */
  readonly maxEventRowId?: number;
  /** Exclude private child delegation_result notification inputs on cross-thread peer reads. */
  readonly excludeDelegationResults?: boolean;
}

export interface ThreadHistory {
  /** Newest accepted rounds first. A cursor belongs to exactly one thread. */
  page(threadId: string, limit: number, beforeInputId?: string, options?: ThreadHistoryReadOptions): {
    rounds: readonly HistoryRound[];
    nextBeforeInputId: string | null;
  } | null;
  expand(threadId: string, inputId: string, options?: ThreadHistoryReadOptions): (HistoryRound & {
    assistantMessageIds: readonly string[];
    cwd: string | undefined;
    inputs: readonly ThreadInput[];
  }) | null;
  /** Authoritative ledger inputs in SQLite acceptance order with restored sourceKind and event seqs. */
  continuityLedger?(threadId: string): ThreadContinuityLedger | null;
  /** Lightweight authorized round index metadata bounded by ThreadHistoryReadOptions. */
  authorizedInputIdsThrough?(threadId: string, options: ThreadHistoryReadOptions): {
    readonly count: number;
    readonly latestInputId: string | null;
    readonly allowedInputIds: ReadonlySet<string>;
  } | null;
}
