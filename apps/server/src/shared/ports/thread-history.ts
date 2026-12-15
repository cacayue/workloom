import type { HistoryRound, ThreadInput } from "@workloom/contracts";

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
}
