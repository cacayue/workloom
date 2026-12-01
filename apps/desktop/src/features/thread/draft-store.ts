import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_THREAD_TITLE, deriveThreadTitle, type ProviderOptionSelections, type RuntimeMode, type LaunchThreadBody, type LaunchThreadResult, type ModelSelection, type ThreadBinding, type ThreadSummary } from "@workloom/contracts";
import { ApiClientError } from "@/api/orpc-client";
import { threads } from "./api";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";

export interface DraftSession {
  id: string;
  reservedThreadId: string;
  binding: ThreadBinding;
  prompt: string;
  selection?: ModelSelection;
  phase: "editing" | "promoting";
  pending?: LaunchThreadBody;
  error?: string;
  failure?: ThreadFailure;
}

interface ThreadInput {
  prompt: string;
  selection?: ModelSelection;
  commandId?: string;
  acceptedRun?: string;
  pendingMessage?: { runId: string; text: string };
}

interface DraftState {
  optionsByModel: Record<string, ProviderOptionSelections>;
  lastRuntimeMode: RuntimeMode;
  drafts: Record<string, DraftSession>;
  threadInputs: Record<string, ThreadInput>;
  lastWorktreeByProject: Record<string, string | null>;
  lastUsedProjectId: string | null;
}

export const generalBinding = { projectId: null, worktreeId: null } as const;
export const emptyThreadInput: ThreadInput = { prompt: "" };

export const useDraftStore = create<DraftState>()(persist(
  (): DraftState => ({ optionsByModel: {}, lastRuntimeMode: "auto", drafts: {}, threadInputs: {}, lastWorktreeByProject: {}, lastUsedProjectId: null }),
  {
    name: "workloom:draft-sessions:v1",
    storage: createJSONStorage(() => localStorage),
    onRehydrateStorage: () => state => {
      if (state) state.optionsByModel ??= {};
      if (state && !state.lastRuntimeMode) state.lastRuntimeMode = "auto";
      // Reload cannot know whether an in-flight request committed. Keep the frozen payload.
      for (const draft of Object.values(state?.drafts ?? {})) {
        if (draft.phase === "promoting") draft.phase = "editing";
      }
    },
  },
));
const { getState, setState } = useDraftStore;

const modelKey = (s: ModelSelection) => s.instanceId + ":" + s.model;
export function restoreModelOptions(selection: ModelSelection): ModelSelection {
  const options = getState().optionsByModel[modelKey(selection)];
  return options ? { ...selection, options } : selection;
}
export function rememberModelOptions(selection: ModelSelection) {
  setState(state => ({ optionsByModel: { ...state.optionsByModel, [modelKey(selection)]: selection.options ?? [] } }));
}

export const setLastRuntimeMode = (lastRuntimeMode: RuntimeMode) => setState({ lastRuntimeMode });

export const draftHasUserContent = (draft: DraftSession) => /\S/.test(draft.prompt);
export function draftTitle(draft: DraftSession | undefined) {
  return draft ? deriveThreadTitle(draft.prompt) : DEFAULT_THREAD_TITLE;
}
const scopeKey = ({ projectId }: ThreadBinding) => projectId ? "project:" + projectId : "__general__";

function reusableDraft(draft: DraftSession) {
  return draft.phase === "editing" && !draft.pending && !draftHasUserContent(draft);
}

function removeDraft(drafts: DraftState["drafts"], id: string) {
  const next = { ...drafts };
  delete next[id];
  return next;
}

export function openOrReuseDraft(binding: ThreadBinding, replacing?: string) {
  const { drafts } = getState();
  const scope = scopeKey(binding);
  const replaced = replacing === undefined ? undefined : drafts[replacing];
  const reusable = (replaced && reusableDraft(replaced) && scopeKey(replaced.binding) === scope ? replaced : undefined)
    ?? Object.values(drafts).find(draft => reusableDraft(draft) && scopeKey(draft.binding) === scope);
  const id = reusable?.id ?? crypto.randomUUID();
  const removed = replaced && replaced.id !== id && reusableDraft(replaced) ? replaced.id : undefined;
  if (!reusable || removed) {
    const draft: DraftSession = reusable ?? { id, reservedThreadId: crypto.randomUUID(), binding, prompt: "", phase: "editing" };
    setState({ drafts: { ...(removed ? removeDraft(drafts, removed) : drafts), [id]: draft } });
  }
  return { id, removed };
}

export function editDraft(id: string, patch: Partial<Pick<DraftSession, "prompt" | "binding" | "selection">>) {
  const { drafts } = getState();
  const current = drafts[id];
  if (!current || current.phase !== "editing" || current.pending) return [];
  const draft = { ...current, ...patch };
  delete draft.error;
  delete draft.failure;
  const removed = reusableDraft(draft) ? Object.values(drafts).filter(other =>
    other.id !== id && reusableDraft(other) && scopeKey(other.binding) === scopeKey(draft.binding)).map(other => other.id) : [];
  const next = { ...drafts, [id]: draft };
  for (const other of removed) delete next[other];
  setState({ drafts: next });
  return removed;
}

export function discardDraft(id: string) {
  const { drafts } = getState();
  const draft = drafts[id];
  if (!draft || draft.phase !== "editing" || draft.pending) return false;
  setState({ drafts: removeDraft(drafts, id) });
  return true;
}

export function updateThreadInput(id: string, update: (input: ThreadInput) => ThreadInput) {
  setState(state => ({ threadInputs: { ...state.threadInputs, [id]: update(state.threadInputs[id] ?? emptyThreadInput) } }));
}

export function rememberWorktree(projectId: string, worktreeId: string | null) {
  setState(state => ({
    lastUsedProjectId: projectId,
    lastWorktreeByProject: { ...state.lastWorktreeByProject, [projectId]: worktreeId },
  }));
}

function beginPromotion(id: string, selection?: ModelSelection, runtimeMode = getState().lastRuntimeMode) {
  const { drafts } = getState();
  const draft = drafts[id];
  if (!draft || draft.phase !== "editing" || !draftHasUserContent(draft)) return;
  const pending = draft.pending ?? {
    commandId: crypto.randomUUID(),
    threadId: draft.reservedThreadId,
    binding: draft.binding,
    prompt: draft.prompt,
    policy: { runtimeMode },
    ...(selection && { selection }),
  };
  const nextDraft: DraftSession = { ...draft, pending, phase: "promoting" };
  delete nextDraft.error;
  delete nextDraft.failure;
  setState({ drafts: { ...drafts, [id]: nextDraft } });
  return pending;
}

function rollbackPromotion(id: string, commandId: string, failure: ThreadFailure, rejected: boolean, collision = false) {
  const { drafts } = getState();
  const draft = drafts[id];
  if (draft?.pending?.commandId !== commandId) return;
  const next: DraftSession = { ...draft, phase: "editing", failure };
  delete next.error;
  if (rejected) delete next.pending;
  if (collision) next.reservedThreadId = crypto.randomUUID();
  setState({ drafts: { ...drafts, [id]: next } });
}

type OnPromoted = (draftId: string, thread: ThreadSummary) => void;

function finalizePromotion(id: string, pending: LaunchThreadBody, result: Extract<LaunchThreadResult, { kind: "accepted" }>, onPromoted: OnPromoted) {
  const { drafts, threadInputs } = getState();
  if (drafts[id]?.pending?.commandId !== pending.commandId) return;
  const { receipt, thread } = result;
  if (receipt.scope !== "local" || receipt.commandId !== pending.commandId || receipt.threadId !== pending.threadId || thread.id !== pending.threadId) {
    rollbackPromotion(id, pending.commandId, { kind: "promoteReceiptMismatch" }, false);
    return;
  }
  const input = threadInputs[thread.id] ?? emptyThreadInput;
  const selection = input.selection ?? pending.selection;
  setState({
    threadInputs: { ...threadInputs, [thread.id]: {
      ...input,
      ...(selection && { selection }),
      pendingMessage: { runId: receipt.runId, text: pending.prompt },
    } },
    drafts: removeDraft(drafts, id),
  });
  onPromoted(id, thread);
}

export async function promoteDraft(id: string, onPromoted: OnPromoted, selection?: ModelSelection, runtimeMode = getState().lastRuntimeMode) {
  const payload = beginPromotion(id, selection, runtimeMode);
  if (!payload) return;
  let result: LaunchThreadResult;
  try {
    result = await threads.launch(payload);
  } catch (error) {
    const code = error instanceof ApiClientError ? error.errorInfo.code : undefined;
    const collision = code === "Thread:AlreadyExists";
    const rejected = collision || code === "Http:InvalidInput" || code === "Http:ForbiddenCrossSite" ||
      code === "Runtime:PolicyNotAllowed" || code === "Runtime:ModelUnavailable" || code === "Runtime:WorktreeUnavailable";
    rollbackPromotion(id, payload.commandId, toThreadFailure(rejected ? "promoteRejected" : "promoteUnconfirmed", error), rejected, collision);
    return;
  }
  if (result.kind === "commandConflict") {
    rollbackPromotion(id, payload.commandId, { kind: "promoteCommandConflict" }, true, true);
    return;
  }
  finalizePromotion(id, payload, result, onPromoted);
}

const reconciledCommands = new Set<string>();
export function reconcilePromotedDrafts(rows: readonly ThreadSummary[], onPromoted: OnPromoted) {
  const ids = new Set(rows.map(row => row.id));
  for (const draft of Object.values(getState().drafts)) {
    const pending = draft.pending;
    if (!pending || draft.phase !== "editing" || !ids.has(draft.reservedThreadId) || reconciledCommands.has(pending.commandId)) continue;
    reconciledCommands.add(pending.commandId);
    void promoteDraft(draft.id, onPromoted);
  }
}
