import type { ReadOutcomes } from "../read-outcomes.ts";
import type { ThreadToolCall } from "@workloom/contracts";

export interface MessageRecord {
  id: string;
  attemptId: string;
  threadId: string;
  turn: string;
  nativeId: string;
  importBatch?: string | null;
  kind: "plan" | "process" | "answer" | "unknown";
  integrity: "partial" | "confirmed" | "conflict";
  version: number;
  body: string;
  startedAt: string;
  updatedAt: string;
  source: "live" | "weak-live" | "import" | "weak-import";
}

export interface ConversationStore {
  tool(threadId: string, attemptId: string, call: ThreadToolCall, reads?: ReadOutcomes, at?: string): void;
  tools(threadId: string, attemptIds: readonly string[], throughSeq?: number): readonly ThreadToolCall[];
  record(message: MessageRecord, settled?: {
    runId: string; providerThreadId: string; providerSessionId: string;
  }): "accepted" | "ignored" | "conflict" | "deleted";
  read(threadId: string, attemptIds: readonly string[], maxEventRowId?: number): readonly MessageRecord[];
  mark(threadId: string, state: "cleaning" | "deleted", at: string): void;
  blocked(threadId: string): boolean;
}
