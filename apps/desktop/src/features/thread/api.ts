import type { RequestedPolicy, LaunchThreadBody, RespondRuntimeRequestBody, ModelSelection, ThreadBinding } from "@workloom/contracts";
import { api, apiQuery } from "@/api/orpc-client.ts";

function wireSelection({ instanceId, model, options }: ModelSelection) {
  return { instanceId, model, ...(options && { options: [...options] }) };
}

export const threads = {
  // shortcut: Host exposes no cursor here; paginate when the HTTP contract supports it.
  list: (signal: AbortSignal) => api.threads.list({ query: { limit: "500" } }, { signal }),
  launch: ({ selection, ...body }: LaunchThreadBody) => api.threads.launch({
    body: { ...body, ...(selection && { selection: wireSelection(selection) }) },
  }),
  snapshot: (id: string, signal: AbortSignal, includeHistory = true) => api.threads.snapshot({ params: { threadId: id }, query: { includeHistory: includeHistory ? "true" : "false" } }, { signal }),
  changes: (id: string, seq: number, signal: AbortSignal) => api.threads.changes({ params: { threadId: id }, query: { afterSeq: String(seq) } }, { signal }),
  send: (id: string, commandId: string, prompt: string, selection: ModelSelection, policy?: RequestedPolicy) =>
    api.threads.send({ params: { threadId: id }, body: { commandId, prompt, ...(policy && { policy }), selection: wireSelection(selection) } }),
  respondRequest: (threadId: string, requestId: string, body: RespondRuntimeRequestBody) => api.threads.respondRequest({ params: { threadId, requestId }, body }),
  bind: (id: string, body: ThreadBinding) =>
    api.threads.setBinding({ params: { threadId: id }, body }),
  rename: (id: string, title: string) => api.threads.rename({ params: { threadId: id }, body: { title } }),
  settle: (id: string) => api.threads.settle({ params: { threadId: id } }),
  unsettle: (id: string) => api.threads.unsettle({ params: { threadId: id } }),
  cancel: (id: string, runId: string) => api.threads.cancelRun({ params: { threadId: id, runId } }),
  release: (id: string, attempt: string) => api.threads.release({ params: { threadId: id, attemptId: attempt }, body: { confirmed: true } }),
};

export const projectsQuery = () => apiQuery.projects.list.queryOptions();
export const slotsQuery = (projectId: string) => apiQuery.projects.listWorktreeSlots.queryOptions({ input: { params: { projectId } } });
