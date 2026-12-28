import type { ThreadChangeEntry, ThreadInput, ThreadSummary } from "@workloom/contracts";

export interface ThreadEventSource {
  subscribe(listener: (entries: readonly ThreadChangeEntry[]) => void): () => void;
  summary(threadId: string): ThreadSummary | undefined;
  indexSummary?(threadId: string): ThreadSummary | undefined;
  hydrate(threadId: string, seq: number, input: Extract<ThreadChangeEntry["change"], { kind: "inputUpdated" }>["input"]): ThreadInput | undefined;
}
