import { putView } from "./thread-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_DRAFT_RUNTIME_MODE, DEFAULT_THREAD_TITLE, deriveThreadTitle, launchRecovery, matchesLaunchReceipt, type AttachmentRef, type ProviderOptionSelections, type RuntimeMode, type LaunchThreadBody, type LaunchThreadResult, type ModelSelection, type ThreadBinding, type ThreadSummary } from "@workloom/contracts";
import { ApiClientError } from "@/api/orpc-client";
import { threads, type FollowUpCommand } from "./api";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";

export interface DraftSession {
  id: string;
  reservedThreadId: string;
  runtimeMode?: RuntimeMode;
  isolateInWorktree: boolean;
  environmentInitialized?: boolean;
  isolateBaseBranch: string | null;
  binding: ThreadBinding;
  attachments?: AttachmentRef[];
  prompt: string;
  selection?: ModelSelection;
  phase: "editing" | "promoting";
  pending?: LaunchThreadBody;
  error?: string;
  failure?: ThreadFailure;
}

export interface ThreadInput {
  attachments?: AttachmentRef[];
  prompt: string;
  selection?: ModelSelection;
  commandId?: string; // Legacy inputs retain their original id until acknowledged or edited.
  pendingCommand?: FollowUpCommand;
  acceptedRun?: string;
  pendingMessage?: { runId: string; text: string; attachments?: AttachmentRef[] };
}

interface DraftState {
  followUpBehavior: "steer" | "queue";
  edits: Record<string, { inputId: string; prompt: string; attachments?: AttachmentRef[]; originalAttachmentIds?: string[]; originalPrompt: string } | undefined>;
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
  (): DraftState => ({ followUpBehavior: "steer", edits: {}, optionsByModel: {}, lastRuntimeMode: DEFAULT_DRAFT_RUNTIME_MODE, drafts: {}, threadInputs: {}, lastWorktreeByProject: {}, lastUsedProjectId: null }),
  {
    name: "workloom:draft-sessions:v1",
    storage: createJSONStorage(() => localStorage),
    onRehydrateStorage: () => state => {
      if (state) state.optionsByModel ??= {};
      if (state && !state.lastRuntimeMode) state.lastRuntimeMode = DEFAULT_DRAFT_RUNTIME_MODE;
      for (const input of Object.values(state?.threadInputs ?? {})) {
        if (input.acceptedRun && input.pendingMessage?.runId !== input.acceptedRun) {
          input.pendingMessage = { runId: input.acceptedRun, text: input.prompt, attachments: input.attachments ?? [] };
          delete input.attachments;
          input.prompt = "";
          delete input.commandId;
        }
      }
      // Reload cannot know whether an in-flight request committed. Keep the frozen payload.
      for (const draft of Object.values(state?.drafts ?? {})) {
        draft.isolateInWorktree ??= false;
        draft.isolateBaseBranch ??= null;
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

export const draftHasUserContent = (draft: DraftSession) => /\S/.test(draft.prompt) || !!draft.attachments?.length;
export function draftTitle(draft: DraftSession | undefined) {
  return draft ? deriveThreadTitle(draft.prompt) : DEFAULT_THREAD_TITLE;
}

function editable(draft: DraftSession) {
  return draft.phase === "editing" && !draft.pending;
}

function reusableDraft(draft: DraftSession) {
  return editable(draft) && !draftHasUserContent(draft);
}

function removeDraft(drafts: DraftState["drafts"], id: string) {
  const next = { ...drafts };
  delete next[id];
  return next;
}

export function openOrReuseDraft(binding: ThreadBinding, replacing?: string) {
  const { drafts } = getState();
  const replaced = replacing === undefined ? undefined : drafts[replacing];
  const reusable = (replaced && reusableDraft(replaced) && replaced.binding.projectId === binding.projectId ? replaced : undefined)
    ?? Object.values(drafts).find(draft => reusableDraft(draft) && draft.binding.projectId === binding.projectId);
  const id = reusable?.id ?? crypto.randomUUID();
  const removed = replaced && replaced.id !== id && reusableDraft(replaced) ? replaced.id : undefined;
  let draft: DraftSession = reusable ?? { id, isolateInWorktree: false, isolateBaseBranch: null, reservedThreadId: crypto.randomUUID(), binding, prompt: "", phase: "editing" };
  if (reusable && reusable.binding.worktreeId !== binding.worktreeId) {
    draft = { ...reusable, binding, environmentInitialized: binding.worktreeId !== null, isolateInWorktree: false, isolateBaseBranch: null };
  }
  if (draft !== reusable || removed) {
    setState({ drafts: { ...(removed ? removeDraft(drafts, removed) : drafts), [id]: draft } });
  }
  return { id, removed };
}

export function editDraft(id: string, patch: Partial<Pick<DraftSession, "environmentInitialized" | "runtimeMode" | "attachments" | "prompt" | "binding" | "selection" | "isolateInWorktree" | "isolateBaseBranch">>) {
  const { drafts } = getState();
  const current = drafts[id];
  if (!current || !editable(current)) return;
  const draft = { ...current, ...patch };
  if (patch.binding && (current.binding.projectId !== patch.binding.projectId || patch.binding.worktreeId !== null)) {
    draft.environmentInitialized = patch.binding.worktreeId !== null;
    draft.isolateInWorktree = false;
    draft.isolateBaseBranch = null;
  }
  delete draft.error;
  delete draft.failure;
  const removed = reusableDraft(draft) ? Object.values(drafts).filter(other =>
    other.id !== id && reusableDraft(other) && other.binding.projectId === draft.binding.projectId).map(other => other.id) : [];
  const next = { ...drafts, [id]: draft };
  for (const other of removed) delete next[other];
  setState({ drafts: next });
}

export function canDiscardDraft(draft: DraftSession) {
  return draft.phase === "editing";
}

export function discardDraft(id: string) {
  const { drafts } = getState();
  const draft = drafts[id];
  if (!draft || !canDiscardDraft(draft)) return false;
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
    binding: draft.isolateInWorktree && draft.binding.projectId && draft.isolateBaseBranch
      ? { projectId: draft.binding.projectId, worktreeId: null, isolateWorktree: { baseBranch: draft.isolateBaseBranch } } : draft.binding,
    prompt: draft.prompt,
    attachments: draft.attachments ?? [],
    policy: { runtimeMode },
    ...(selection && { selection }),
  };
  const nextDraft: DraftSession = { ...draft, pending, phase: "promoting" };
  delete nextDraft.error;
  delete nextDraft.failure;
  setState({ drafts: { ...drafts, [id]: nextDraft } });
  return pending;
}

function rollbackPromotion(id: string, commandId: string, failure: ThreadFailure, recovery: ReturnType<typeof launchRecovery>) {
  const { drafts } = getState();
  const draft = drafts[id];
  if (draft?.pending?.commandId !== commandId) return;
  const next: DraftSession = { ...draft, phase: "editing", failure };
  delete next.error;
  if (recovery !== "retryOriginal") delete next.pending;
  if (recovery === "replaceReservation") next.reservedThreadId = crypto.randomUUID();
  setState({ drafts: { ...drafts, [id]: next } });
}

type OnPromoted = (draftId: string, thread: ThreadSummary) => void;

function finalizePromotion(id: string, pending: LaunchThreadBody, result: Extract<LaunchThreadResult, { kind: "accepted" }>, onPromoted: OnPromoted) {
  const { drafts, threadInputs } = getState();
  if (drafts[id]?.pending?.commandId !== pending.commandId) return;
  const { receipt, thread } = result;
  if (!matchesLaunchReceipt(pending, result)) {
    rollbackPromotion(id, pending.commandId, { kind: "promoteReceiptMismatch" }, "retryOriginal");
    return;
  }
  const input = threadInputs[thread.id] ?? emptyThreadInput;
  const selection = input.selection ?? pending.selection;
  setState({
    threadInputs: { ...threadInputs, [thread.id]: {
      ...input,
      ...(selection && { selection }),
      ...(receipt.runId && { pendingMessage: { runId: receipt.runId, attachments: [...(pending.attachments ?? [])], text: pending.prompt } }),
    } },
    drafts: removeDraft(drafts, id),
  });
  putView({ seeded: true, snapshot: { thread, throughSeq: 0, history: null, pendingRequests: [], attempts: [], runs: [], bindings: [] } });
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
    const recovery = launchRecovery({ kind: "error", code });
    rollbackPromotion(id, payload.commandId, toThreadFailure(recovery === "retryOriginal" ? "promoteUnconfirmed" : "promoteRejected", error), recovery);
    return;
  }
  if (result.kind === "commandConflict") {
    rollbackPromotion(id, payload.commandId, { kind: "promoteCommandConflict" }, launchRecovery(result));
    return;
  }
  finalizePromotion(id, payload, result, onPromoted);
}

export function reconcilePromotedDrafts(rows: readonly ThreadSummary[], onPromoted: OnPromoted) {
  const ids = new Set(rows.map(row => row.id));
  for (const draft of Object.values(getState().drafts)) {
    const pending = draft.pending;
    if (!pending || draft.phase !== "editing" || !ids.has(draft.reservedThreadId)) continue;
    void promoteDraft(draft.id, onPromoted);
  }
}

export function setQueueEdit(id: string, edit?: DraftState["edits"][string]) {
  setState(state => ({ edits: { ...state.edits, [id]: edit } }));
}

export function toggleFollowUp() {
  setState(state => ({ followUpBehavior: state.followUpBehavior === "steer" ? "queue" : "steer" }));
}
