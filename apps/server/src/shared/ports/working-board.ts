import type { BoardBlock, BoardRead, BoardView, BoardWrite, ProposalResponseBody, ProposalResponseRecord, ProposalRevisionDelivery } from "@workloom/contracts";

export interface BoardCaller {
  threadId: string;
  instanceId: string;
  providerSessionId: string;
}

type BoardReceipt = { status: "written"; blockId: string; revision: number; cursor: number };
type BoardConflict = { status: "conflict"; current: BoardBlock };
export type ProposalTargetCheck =
  | { kind: "replay"; record: ProposalResponseRecord }
  | { kind: "ready"; block: BoardBlock };
export class BoardError extends Error {
  readonly code: "caller_not_authorized" | "invalid_arguments" | "request_key_conflict" | "not_found" | "revision_conflict" | "already_confirmed";
  constructor(code: BoardError["code"]) {
    super(code);
    this.code = code;
  }
}
export interface WorkingBoardStore {
  view(threadId: string): BoardView | null;
  read(caller: BoardCaller, query: BoardRead): Omit<BoardView, "blocks"> & {
    currentInput: { threadId: string; inputId: string };
    latestUserInput?: { threadId: string; inputId: string };
    blocks: readonly Omit<BoardBlock, "markdown">[];
  };
  write(caller: BoardCaller, input: BoardWrite, at: string): BoardReceipt | BoardConflict;
  proposalTarget?: ((threadId: string, blockId: string, input: ProposalResponseBody) => ProposalTargetCheck) | undefined;
  respondProposal?: ((
    threadId: string,
    blockId: string,
    input: ProposalResponseBody,
    at: string,
    delivery?: ProposalRevisionDelivery,
  ) => ProposalResponseRecord) | undefined;
}
