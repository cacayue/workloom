import type { ThreadStatus } from "@workloom/contracts";
import { api } from "@/api/orpc-client.ts";

export const threads = {
  // shortcut: Host exposes no cursor here; paginate when the HTTP contract supports it.
  list: (status: ThreadStatus, signal: AbortSignal) => api.threads.list({ query: { status, limit: "500" } }, { signal }),
  create: () => api.threads.create({ body: {} }),
  snapshot: (id: string, signal: AbortSignal) => api.threads.snapshot({ params: { threadId: id }, query: { includeHistory: "true" } }, { signal }),
  changes: (id: string, seq: number, signal: AbortSignal) => api.threads.changes({ params: { threadId: id }, query: { afterSeq: String(seq) } }, { signal }),
  send: (id: string, commandId: string, prompt: string) => api.threads.send({ params: { threadId: id }, body: { commandId, prompt } }),
  release: (id: string, attempt: string) => api.threads.release({ params: { threadId: id, attemptId: attempt }, body: { confirmed: true } }),
};
