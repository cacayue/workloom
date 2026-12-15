import type { RuntimeMode, FollowUpBody, AttachmentRef, DeliveryMode, QueueAction, RequestedPolicy, LaunchThreadBody, RespondRuntimeRequestBody, ModelSelection, ThreadBinding } from "@workloom/contracts";
import { api, apiQuery } from "@/api/orpc-client.ts";

export function wireSelection({ instanceId, model, options }: ModelSelection) {
  return { instanceId, model, ...(options && { options: [...options] }) };
}

export interface FollowUpCommand {
  commandId: string;
  prompt: string;
  selection: ModelSelection;
  policy: RequestedPolicy;
  delegationTarget?: ModelSelection;
  deliveryMode?: DeliveryMode;
  references?: NonNullable<LaunchThreadBody["references"]>;
  attachments: AttachmentRef[];
}

export const HISTORY_PAGE = 24;
export const threads = {
  targets: (parentMode: RuntimeMode, signal: AbortSignal) => api.threads.listDelegationTargets({ query: { parentMode } }, { signal }),
  delegations: (threadId: string, signal: AbortSignal) =>
    api.threads.listDelegations({ params: { threadId }, query: { includeTerminal: "true" } }, { signal }),
  members: (threadId: string, signal: AbortSignal) =>
    api.threads.listMembers({ params: { threadId }, query: { includeTerminal: "true" } }, { signal }),
  memberDetail: (threadId: string, childThreadId: string, signal: AbortSignal) =>
    api.threads.readMemberDetail({ params: { threadId, childThreadId } }, { signal }),
  delegationResult: (threadId: string, delegationId: string, boundRunId: string, signal: AbortSignal) =>
    api.threads.readDelegationResult({ params: { threadId, delegationId }, query: { boundRunId } }, { signal }),
  cancelDelegation: (threadId: string, delegationId: string) =>
    api.threads.cancelDelegation({ params: { threadId, delegationId } }),
  followUp: (threadId: string, body: FollowUpBody) => api.threads.sendFollowUp({ params: { threadId }, body }),
  reference: (threadId: string, sourceId: string, signal: AbortSignal) =>
    api.threads.reference({ params: { threadId }, query: { sourceId } }, { signal }),
  launch: ({ selection, delegationTarget, ...body }: LaunchThreadBody) => api.threads.launch({
    body: { ...body, ...(delegationTarget && { delegationTarget: wireSelection(delegationTarget) }), ...(selection && { selection: wireSelection(selection) }) },
  }),
  snapshot: (id: string, signal: AbortSignal, includeHistory = true, page: { offset?: number; limit: number; details?: boolean } | null = { limit: HISTORY_PAGE }) =>
    api.threads.snapshot({ params: { threadId: id }, query: { includeHistory: includeHistory ? "true" : "false",
      ...(includeHistory && page && { runsLimit: String(page.limit), ...(page.offset !== undefined && { runsOffset: String(page.offset) }), ...(page.details && { details: "true" as const }) }) } }, { signal }),
  fork: (threadId: string, runId: string, targetThreadId: string) => api.threads.forkFromRun({ params: { threadId, runId }, body: { targetThreadId } }),
  send: (threadId: string, { selection, delegationTarget, ...body }: FollowUpCommand) =>
    api.threads.send({ params: { threadId }, body: { ...body, ...(delegationTarget && { delegationTarget: wireSelection(delegationTarget) }), selection: wireSelection(selection) } }),
  queueAction: (threadId: string, inputId: string, action: QueueAction) => api.threads.queueAction({ params: { threadId, inputId }, body: action }),
  resumeThread: (threadId: string, commandId: string) => api.threads.resumeThread({ params: { threadId }, body: { commandId } }),
  respondRequest: (threadId: string, requestId: string, body: RespondRuntimeRequestBody) => api.threads.respondRequest({ params: { threadId, requestId }, body }),
  bind: (id: string, body: ThreadBinding) =>
    api.threads.setBinding({ params: { threadId: id }, body }),
  rename: (id: string, title: string) => api.threads.rename({ params: { threadId: id }, body: { title } }),
  settle: (id: string) => api.threads.settle({ params: { threadId: id } }),
  unsettle: (id: string) => api.threads.unsettle({ params: { threadId: id } }),
  archive: (id: string) => api.threads.archive({ params: { threadId: id } }),
  restore: (id: string) => api.threads.restore({ params: { threadId: id } }),
  cancel: (id: string, runId: string) => api.threads.cancelRun({ params: { threadId: id, runId } }),
};

export const projectsQuery = () => apiQuery.projects.list.queryOptions();
export const slotsQuery = (projectId: string) => apiQuery.projects.listWorktreeSlots.queryOptions({ input: { params: { projectId } } });

export const projectCommands = {
  browseDirectories: (path?: string) => api.filesystem.browseDirectories({ query: path ? { path } : {} }),
  register: (body: { name: string; workspaceRoot: string }) => api.projects.register({ body }),
  create: (body: { name: string; parentDir: string; initGit: boolean }) => api.projects.create({ body }),
  rename: (projectId: string, name: string) => api.projects.update({ params: { projectId }, body: { name } }),
  archive: (projectId: string) => api.projects.archive({ params: { projectId } }),
  restore: (projectId: string) => api.projects.restore({ params: { projectId } }),
};

export const filesQuery = (projectId: string, worktreeId: string | null, query: string) =>
  apiQuery.projects.searchFiles.queryOptions({ input: { params: { projectId }, query: { query, ...(worktreeId && { worktreeId }) } } });

export const composerApi = {
  workspace: (body: { instanceId: string; cwd: string; files: string[]; references: string[] }, signal: AbortSignal) =>
    api.providers.workspace({ body }, { signal }),
  command: (body: { instanceId: string; cwd: string; name: string }) => api.providers.command({ body }),
};
