import type { ModelSelection, ThreadSummary } from "@workloom/contracts";
import { api, apiQuery } from "@/api/orpc-client.ts";

export const threads = {
  // shortcut: Host exposes no cursor here; paginate when the HTTP contract supports it.
  list: (signal: AbortSignal) => api.threads.list({ query: { limit: "500" } }, { signal }),
  create: () => api.threads.create({ body: {} }),
  snapshot: (id: string, signal: AbortSignal) => api.threads.snapshot({ params: { threadId: id }, query: { includeHistory: "true" } }, { signal }),
  changes: (id: string, seq: number, signal: AbortSignal) => api.threads.changes({ params: { threadId: id }, query: { afterSeq: String(seq) } }, { signal }),
  send: (id: string, commandId: string, prompt: string, { instanceId, model, options }: ModelSelection) =>
    api.threads.send({ params: { threadId: id }, body: { commandId, prompt, selection: { instanceId, model, ...(options && { options: [...options] }) } } }),
  bind: (id: string, { projectId, worktreeId }: Pick<ThreadSummary, "projectId" | "worktreeId">) =>
    api.threads.setBinding({ params: { threadId: id }, body: projectId === null ? { projectId, worktreeId: null } : { projectId, worktreeId } }),
  rename: (id: string, title: string) => api.threads.rename({ params: { threadId: id }, body: { title } }),
  settle: (id: string) => api.threads.settle({ params: { threadId: id } }),
  unsettle: (id: string) => api.threads.unsettle({ params: { threadId: id } }),
  cancel: (id: string, runId: string) => api.threads.cancelRun({ params: { threadId: id, runId } }),
  release: (id: string, attempt: string) => api.threads.release({ params: { threadId: id, attemptId: attempt }, body: { confirmed: true } }),
};

export const projectsQuery = () => apiQuery.projects.list.queryOptions();
export const slotsQuery = (projectId: string) => apiQuery.projects.listWorktreeSlots.queryOptions({ input: { params: { projectId } } });
