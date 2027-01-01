import { ACTIVE_RUN_STATUSES, CITATION_VERSION, type CitationSource, type Run } from "@workloom/contracts";
import type { MessageRecord } from "./ports/conversation.ts";

export function userCitationSource(input: {
  threadId: string; id: string; status: string; sourceKind: string;
}): CitationSource | undefined {
  if (input.sourceKind === "user" && input.status === "dispatched")
    return { kind: "user", threadId: input.threadId, inputId: input.id, representationVersion: CITATION_VERSION };
}

export function answerCitationSource(
  row: Pick<MessageRecord, "id" | "threadId" | "integrity" | "source" | "version">,
  run: { inputId: string; status: Run["status"] }, terminalTurn: boolean,
): CitationSource | undefined {
  if (!terminalTurn || ACTIVE_RUN_STATUSES.some(status => status === run.status) || row.integrity !== "confirmed") return;
  return {
    kind: "assistant", threadId: row.threadId, inputId: run.inputId, messageId: row.id, revision: row.version,
    representationVersion: CITATION_VERSION, identity: row.source.startsWith("weak") ? "weak" : "stable",
  };
}
