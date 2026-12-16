import type { BoardBlock, BoardRead, BoardView, BoardWrite } from "@workloom/contracts";

export interface BoardCaller {
  threadId: string;
  instanceId: string;
  providerSessionId: string;
}

type BoardReceipt = { status: "written"; blockId: string; revision: number; cursor: number };
type BoardConflict = { status: "conflict"; current: BoardBlock };
export class BoardError extends Error {
  readonly code: "caller_not_authorized" | "invalid_arguments" | "request_key_conflict" | "not_found" | "stale_decision";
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
}
