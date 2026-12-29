import type { BoardQuote, BoardSourceQuery } from "@workloom/contracts";
import type { ThreadHistory } from "../shared/ports/thread-history.ts";
import type { WorkingBoardStore } from "../shared/ports/working-board.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";

// Read the authorized citation and its local F1 input synchronously. No native history or sibling inputs leave the Host.
export function readBoardSource(board: WorkingBoardStore, history: ThreadHistory, viewer: string, query: BoardSourceQuery): BoardQuote {
  const { blockId, threadId, inputId, acceptedSeq } = query;
  const block = board.view(viewer)?.blocks.find(item => item.blockId === blockId);
  if (!block?.sources.some(s => s.threadId === threadId && s.inputId === inputId && s.acceptedSeq === acceptedSeq))
    throw new RuntimeError("Thread:NotFound");
  const page = history.expand(threadId, inputId);
  const entry = page && [page.first, ...page.supplements].find(i => i.inputId === inputId && i.acceptedSeq === acceptedSeq);
  const input = page?.inputs.find(i => i.threadId === threadId && i.id === inputId);
  if (!page || page.threadId !== threadId || !entry || !input) throw new RuntimeError("Thread:NotFound");
  return { ...query, prompt: input.prompt, createdAt: input.createdAt, sourceKind: entry.sourceKind, supplement: entry !== page.first };
}
