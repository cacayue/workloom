import { isAccessDenied } from "@/api/member-access";
import { isDetailUnavailable, isThreadRevoked } from "./thread-failure";
import { groupRuns } from "./stream-merge";
import {
  CITATION_VERSION, LOCAL_COMMAND_SCOPE, type CommandReceipt, type RecoveryCommandKey, type WorkspaceExecutionCheck,
  type JobControl, type BoardSourceQuery, type ConfirmGitRefVerification, type FollowUpBody, type AttachmentRef, type DeliveryMode, type MemberFollowUpPolicyRequest, type ProposalResponseBody, type QueueAction, type RequestedPolicy, type ResumeTarget,
  type LaunchThreadBody, type RespondRuntimeRequestBody, type ModelSelection, type SetThreadBindingBody,
  type ExecutionMentionRef, type PromptFragment, type ResolveTargetBody, type SaveAgentPresetBody, type SaveCrewBody,
  type InterruptDelegationBody, type RunDetailsQuery, type ConversationInsightsQuery,
} from "@workloom/contracts";
import { api, apiQuery, ApiClientError, recheckThreadAccess } from "@/api/orpc-client.ts";
import { measureSend, type SendClick } from "@/api/send-measurement";

function checkedSend<T extends { kind: string; receipt?: CommandReceipt }>(
  threadId: string, commandId: string, click: SendClick | undefined, send: Parameters<typeof measureSend<T>>[3],
) {
  return measureSend(threadId, commandId, click, async options => {
    const result = await send(options);
    const receipt = result.receipt;
    if (result.kind === "accepted" && (receipt?.scope !== LOCAL_COMMAND_SCOPE || receipt.threadId !== threadId ||
        receipt.commandId !== commandId || !receipt.inputId.trim() || receipt.runId?.trim() === "")) {
      throw new ApiClientError({ code: "Client:InvalidResponse", message: "Unexpected send receipt" });
    }
    return result;
  });
}

export function wireSelection({ instanceId, model, options }: ModelSelection) {
  return { instanceId, model, ...(options && { options: [...options] }) };
}

export interface FollowUpCommand {
  commandId: string;
  retryOfInputId?: string;
  prompt: string;
  selection: ModelSelection;
  policy: RequestedPolicy;
  deliveryMode?: DeliveryMode;
  references?: NonNullable<LaunchThreadBody["references"]>;
  executionMentions?: readonly ExecutionMentionRef[];
  promptFragments?: readonly PromptFragment[];
  attachments: AttachmentRef[];
}

export const HISTORY_PAGE = 24;
const deniedReaders = new Set<(threadId: string, error: unknown) => void>();
export function onHistoryDenied(listener: (threadId: string, error: unknown) => void) {
  deniedReaders.add(listener);
  return () => { deniedReaders.delete(listener); };
}

function reportReadDenied(threadId: string, signal: AbortSignal, error: unknown) {
  if (!signal.aborted) for (const listener of deniedReaders) listener(threadId, error);
}

export class ThreadAccessRecheckError extends Error {
  constructor(cause: unknown) { super("Could not recheck thread access", { cause }); }
}

// The body can outlive its grant in transit. Check the same local cursor before publishing it.
export async function checkedHistory<T extends { throughSeq: number }>(threadId: string, signal: AbortSignal, result: Promise<T> | T) {
  let checkingAccess = false;
  try {
    const page = result instanceof Promise ? await result : result;
    signal.throwIfAborted();
    checkingAccess = true;
    await recheckThreadAccess(threadId, page.throughSeq, signal);
    signal.throwIfAborted();
    return page;
  } catch (error) {
    if (isThreadRevoked(error)) reportReadDenied(threadId, signal, error);
    else if (checkingAccess && !signal.aborted) throw new ThreadAccessRecheckError(error);
    throw error;
  }
}

function lifecycleInput(threadId: string, expectedThroughSeq?: number) {
  return { params: { threadId }, ...(expectedThroughSeq !== undefined && { query: { expectedThroughSeq: String(expectedThroughSeq) } }) };
}

export const threads = {
  jobs: (threadId: string, signal: AbortSignal) => api.threads.jobs({ params: { threadId } }, { signal }),
  controlJob: (threadId: string, body: JobControl) => api.threads.controlJob({ params: { threadId }, body }),
  async insights(body: ConversationInsightsQuery, signal: AbortSignal) {
    try {
      return await api.runDetails.insights({ body }, { signal });
    } catch (error) {
      // A project mismatch is also a 404 here; only an explicit denial revokes the thread view.
      if (isAccessDenied(error)) reportReadDenied(body.threadId, signal, error);
      if (isDetailUnavailable(error)) return "unavailable" as const;
      throw error;
    }
  },
  async runDetails(body: RunDetailsQuery, signal: AbortSignal) {
    try {
      return await api.runDetails.query({ body }, { signal });
    } catch (error) {
      if (isDetailUnavailable(error)) return "unavailable" as const;
      throw error;
    }
  },
  async boardSource(threadId: string, body: BoardSourceQuery, signal: AbortSignal) {
    try {
      return await api.threads.boardSource({ params: { threadId }, body }, { signal });
    } catch (error) {
      if (error instanceof ApiClientError && (error.status === 403 || error.status === 404)) return null;
      throw error;
    }
  },
  board: (threadId: string, signal: AbortSignal) => api.threads.board({ params: { threadId } }, { signal }),
  respondProposal: (threadId: string, blockId: string, body: ProposalResponseBody) =>
    api.threads.respondProposal({ params: { threadId, blockId }, body }),
  delegations: (threadId: string, signal: AbortSignal) =>
    api.threads.listDelegations({ params: { threadId }, query: { includeTerminal: "true" } }, { signal }),
  members: (threadId: string, signal: AbortSignal) =>
    api.threads.listMembers({ params: { threadId }, query: { includeTerminal: "true" } }, { signal }),
  memberRoster: (threadId: string, signal: AbortSignal) =>
    api.threads.listMembers({ params: { threadId }, query: { includeTerminal: "true", accessOnly: "true" } }, { signal }),
  memberAccess: (threadId: string, childThreadId: string, delegationId: string | undefined, signal: AbortSignal) =>
    api.threads.readMemberAccess({ params: { threadId, childThreadId }, query: delegationId ? { delegationId } : {} }, { signal }),
  memberReuse: (threadId: string, childThreadId: string, signal: AbortSignal) =>
    api.threads.checkMemberReuse({ params: { threadId, childThreadId } }, { signal }),
  memberDetail: (threadId: string, childThreadId: string, signal: AbortSignal) =>
    api.threads.readMemberDetail({ params: { threadId, childThreadId } }, { signal }),
  delegationResult: (threadId: string, delegationId: string, boundRunId: string, signal: AbortSignal) =>
    api.threads.readDelegationResult({ params: { threadId, delegationId }, query: { boundRunId } }, { signal }),
  cancelDelegation: (threadId: string, delegationId: string) =>
    api.threads.cancelDelegation({ params: { threadId, delegationId } }),
  interruptDelegation: (threadId: string, delegationId: string, body: InterruptDelegationBody) =>
    api.threads.interruptDelegation({ params: { threadId, delegationId }, body }),
  previewMemberFollowUpPolicy: (threadId: string, childThreadId: string, body: MemberFollowUpPolicyRequest, signal: AbortSignal) =>
    api.threads.previewMemberFollowUpPolicy({ params: { threadId, childThreadId }, body }, { signal }),
  readMemberFollowUpReceipt: (threadId: string, childThreadId: string, commandId: string, signal?: AbortSignal) =>
    api.threads.readMemberFollowUpReceipt({ params: { threadId, childThreadId, commandId } }, signal ? { signal } : undefined),
  async followUpReceipt(childThreadId: string, commandId: string, signal: AbortSignal) {
    const snapshot = await api.threads.snapshot({
      params: { threadId: childThreadId },
      query: { includeHistory: "false", includeInputs: "false", followUpCommandId: commandId },
    }, { signal });
    return snapshot.thread.id === childThreadId ? snapshot.acceptedFollowUpInputId : undefined;
  },
  followUp: (threadId: string, body: FollowUpBody, click?: SendClick) =>
    checkedSend(body.childThreadId, body.commandId, click, options => api.threads.sendFollowUp({ params: { threadId }, body }, options)),
  referencePreview: (threadId: string, sourceId: string, signal: AbortSignal) =>
    api.threads.reference({ params: { threadId }, query: { sourceId, preview: "true" } }, { signal }),
  reference: (threadId: string, sourceId: string, signal: AbortSignal, inputId?: string) =>
    api.threads.reference({ params: { threadId }, query: { sourceId, ...(inputId && { inputId }) } }, { signal }),
  launch: ({ selection, ...body }: LaunchThreadBody, click?: SendClick) =>
    measureSend(body.threadId, body.commandId, click, options => api.threads.launch({
      body: { ...body, ...(selection && { selection: wireSelection(selection) }) },
    }, options)),
  snapshot: (id: string, signal: AbortSignal, includeHistory = true, page: { offset?: number; limit: number; details?: boolean } | null = { limit: HISTORY_PAGE }) => {
    const result = api.threads.snapshot({ params: { threadId: id }, query: { citationVersion: `${CITATION_VERSION}`, includeHistory: includeHistory ? "true" : "false",
      ...(includeHistory && page && { runsLimit: String(page.limit), ...(page.offset !== undefined && { runsOffset: String(page.offset) }), ...(page.details && { details: "true" as const }) }) } }, { signal });
    return includeHistory ? checkedHistory(id, signal, result) : result;
  },
  readInputSegment: (threadId: string, inputId: string, signal: AbortSignal, withCitations = true) =>
    api.threads.readThreadSegment({
      params: { threadId },
      body: { threadId, view: "input", inputId, ...(withCitations && { citationVersion: CITATION_VERSION }) },
    }, { signal }),
  async executionOutcomes(threadId: string, runId: string, signal: AbortSignal) {
    try {
      const result = await api.threads.executionOutcomes({ params: { threadId, runId } }, { signal });
      return await checkedHistory(threadId, signal, result);
    } catch (error) {
      if (isAccessDenied(error)) reportReadDenied(threadId, signal, error);
      if (isDetailUnavailable(error)) return null;
      throw error;
    }
  },
  async previewGitRefVerification(threadId: string, runId: string, attemptId: string, signal: AbortSignal) {
    try {
      return await api.threads.previewGitRefVerification({ params: { threadId, runId, attemptId } }, { signal });
    } catch (error) {
      if (isAccessDenied(error)) reportReadDenied(threadId, signal, error);
      throw error;
    }
  },
  async verifyGitRef(threadId: string, runId: string, attemptId: string, body: ConfirmGitRefVerification, signal: AbortSignal) {
    try {
      return await api.threads.verifyGitRef({ params: { threadId, runId, attemptId }, body }, { signal });
    } catch (error) {
      if (isAccessDenied(error)) reportReadDenied(threadId, signal, error);
      throw error;
    }
  },
  fork: (threadId: string, runId: string, targetThreadId: string) => api.threads.forkFromRun({ params: { threadId, runId }, body: { targetThreadId } }),
  send: (threadId: string, { selection, executionMentions, promptFragments, ...body }: FollowUpCommand, intent?: "retry", click?: SendClick) =>
    checkedSend(threadId, body.commandId, click, options => api.threads.send({ params: { threadId }, ...(intent && { query: { intent } }), body: {
      ...body,
      ...(promptFragments?.length && { promptFragments: [...promptFragments] }),
      ...(executionMentions?.length && { executionMentions: [...executionMentions] }),
      selection: wireSelection(selection),
    } }, options)),
  queueAction: (threadId: string, inputId: string, action: QueueAction) => api.threads.queueAction({ params: { threadId, inputId }, body: action }),
  resumeThread: (threadId: string, commandId: string | RecoveryCommandKey, expectedTarget: ResumeTarget) =>
    api.threads.resumeThread({ params: { threadId }, body: { commandId, expectedTarget } }),
  respondRequest: (threadId: string, requestId: string, body: RespondRuntimeRequestBody) => api.threads.respondRequest({ params: { threadId, requestId }, body }),
  bind: (id: string, body: SetThreadBindingBody) =>
    api.threads.setBinding({ params: { threadId: id }, body }),
  rename: (id: string, title: string, expectedThroughSeq?: number) =>
    api.threads.rename({ ...lifecycleInput(id, expectedThroughSeq), body: { title } }),
  settle: (id: string, expectedThroughSeq?: number) => api.threads.settle(lifecycleInput(id, expectedThroughSeq)),
  unsettle: (id: string, expectedThroughSeq?: number) => api.threads.unsettle(lifecycleInput(id, expectedThroughSeq)),
  archive: (id: string, expectedThroughSeq?: number) => api.threads.archive(lifecycleInput(id, expectedThroughSeq)),
  restore: (id: string, expectedThroughSeq?: number) => api.threads.restore(lifecycleInput(id, expectedThroughSeq)),
  deleteThread: (id: string, expectedThroughSeq?: number) => api.threads.deleteThread(lifecycleInput(id, expectedThroughSeq)),
  cancel: (id: string, runId: string) => api.threads.cancelRun({ params: { threadId: id, runId } }),
  resolveTarget: (body: ResolveTargetBody, signal?: AbortSignal) =>
    api.threads.resolveTarget({ body }, signal ? { signal } : undefined),
};

export async function readTurnProcess(threadId: string, runId: string, offset: number, signal: AbortSignal) {
  const result = await threads.snapshot(threadId, signal, true, { offset, limit: 1, details: true });
  if (result.thread.id !== threadId || result.runs[0]?.id !== runId || result.history === null) {
    throw new Error("Turn history unavailable");
  }
  const group = groupRuns(result);
  const unavailable = group.historyIssues.filter(entry => entry.status === "unavailable");
  if (unavailable.length) throw new Error("Turn history unavailable", { cause: unavailable });
  return {
    historyIssues: group.historyIssues,
    tools: [...group.toolsByRun.get(runId)?.values() ?? []],
    toolEntries: [...group.toolEntriesByRun.get(runId)?.values() ?? []],
    reasons: [...group.reasoningsByRun.get(runId)?.values() ?? []],
  };
}

export const presetsApi = {
  configure: api.presets.configure,
  getCatalog: (projectId: string | null, signal?: AbortSignal) =>
    api.presets.getCatalog({ query: projectId ? { projectId } : {} }, signal ? { signal } : undefined),
  getPreset: (presetId: string, projectId: string | null, signal: AbortSignal) =>
    api.presets.discoverCatalog({ query: projectId ? { projectId } : {}, body: { view: "preset", presetId } }, { signal }),
  listCrews: (projectId: string | null, signal: AbortSignal) =>
    api.presets.listCrews({ query: projectId ? { projectId } : {} }, { signal }),
  getCrew: (crewId: string, projectId: string | null, signal?: AbortSignal) =>
    api.presets.getCrew({ params: { crewId }, query: projectId ? { projectId } : {} }, signal ? { signal } : undefined),
  savePreset: (body: SaveAgentPresetBody) => api.presets.savePreset({
    body: {
      name: body.name,
      description: body.description,
      ...(body.runtimeMode !== undefined ? { runtimeMode: body.runtimeMode } : {}),
      selection: wireSelection(body.selection),
      ...(body.id !== undefined ? { id: body.id } : {}),
      ...(body.skills !== undefined ? { skills: body.skills.map(skill => ({ ...skill })) } : {}),
      ...(body.prompt !== undefined ? { prompt: body.prompt } : {}),
      ...(body.refs !== undefined ? { refs: [...body.refs] } : {}),
      ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
    },
  }),
  deletePreset: (presetId: string) => api.presets.deletePreset({ params: { presetId } }),
  saveCrew: (body: SaveCrewBody) => api.presets.saveCrew({
    body: {
      name: body.name,
      description: body.description,
      presetIds: [...body.presetIds],
      ...(body.id !== undefined ? { id: body.id } : {}),
      ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
    },
  }),
  deleteCrew: (crewId: string) => api.presets.deleteCrew({ params: { crewId } }),
};

export const projectsQuery = (projectListStarted?: () => () => void) =>
  apiQuery.projects.list.queryOptions(projectListStarted ? { context: { projectListStarted } } : {});
export const slotsQuery = (projectId: string) => apiQuery.projects.listWorktreeSlots.queryOptions({ input: { params: { projectId } } });

export const projectCommands = {
  browseDirectories: (path?: string) => api.filesystem.browseDirectories({ query: path ? { path } : {} }),
  register: (body: { name: string; workspaceRoot: string }) => api.projects.register({ body }),
  create: (body: { name: string; parentDir: string; initGit: boolean }) => api.projects.create({ body }),
  relocate: (projectId: string, expectedRoot: string, workspaceRoot: string) =>
    api.projects.update({ params: { projectId }, body: { expectedRoot, workspaceRoot } }),
  rename: (projectId: string, name: string) => api.projects.update({ params: { projectId }, body: { name } }),
  archive: (projectId: string) => api.projects.archive({ params: { projectId } }),
  restore: (projectId: string) => api.projects.restore({ params: { projectId } }),
};

export const filesQuery = (projectId: string, worktreeId: string | null, query: string) =>
  apiQuery.projects.searchFiles.queryOptions({ input: { params: { projectId }, query: { query, ...(worktreeId && { worktreeId }) } } });

export const composerApi = {
  workspace: ({ execution, ...body }: { execution?: WorkspaceExecutionCheck; includeSkills?: boolean; instanceId: string; cwd: string; files: string[]; references: string[] }, signal: AbortSignal) =>
    api.providers.workspace({ body: { ...body, ...(execution && { execution: { policy: execution.policy, selection: wireSelection(execution.selection) } }) } }, { signal }).then(result => {
      if (result.instanceId !== body.instanceId || result.cwd !== body.cwd ||
          (execution && (!result.executionChecked || !result.skillCatalogStatus ||
            (result.skillCatalogStatus === "not_requested") !== (body.includeSkills === false)))) {
        throw new ApiClientError({ code: "Client:InvalidResponse", message: "Unexpected workspace target" });
      }
      return result;
    }),
  command: (body: { instanceId: string; cwd: string; name: string }) => api.providers.command({ body }),
};
