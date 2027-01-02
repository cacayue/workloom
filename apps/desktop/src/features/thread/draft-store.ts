import type { JSONContent } from "@tiptap/core";
import { draftStorage, useDraftSaveError } from "./draft-persistence";
import { originalDoc, promotedInput, recoverSubmission, startNextDraft, type SendDraft } from "./send-draft";
import {
  hasLegacyFrozenCommand,
  pruneLegacyFrozenCommand,
  resolveLegacyPermissions,
  upgradeDraftStateToV2,
  type LegacyDraftState,
  type LegacyFrozenCommandMarker,
  type LegacyPermissionMarker,
  type ProviderDriverRef,
} from "./legacy-draft-migration";
import { extractExecutionMentionRefs, extractPromptFragments } from "./composer-ergonomics";
import type { ComposerSubmission } from "./tiptap-composer";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_DRAFT_RUNTIME_MODE, DEFAULT_THREAD_TITLE, deriveThreadTitle, executionTargetKey, extractExecutionRefsFromFragments, normalizeDeliveryMode, launchRecovery, matchesLaunchReceipt, type DeliveryMode, type ExecutionMentionMarkerEntry, type PromptFragment, type ThreadSnapshotWithHistory, type AttachmentRef, type ProviderOptionSelections, type RuntimeMode, type CommandReceipt, type LaunchThreadBody, type LaunchThreadResult, type ModelSelection, type ThreadBinding, type ThreadSummary } from "@workloom/contracts";
import { ApiClientError } from "@/api/orpc-client";
import { withSendClick, type SendClick } from "@/api/send-measurement";
import { presetsApi, threads, type FollowUpCommand } from "./api";
import { facts } from "./run-evidence";
import { isSendRejected, toThreadFailure, type ThreadFailure } from "./thread-failure";

export interface CrewMixSelection {
  readonly baseCrewId: string | null;
  readonly selectedPresetIds: readonly string[];
}

interface PresetBaseline {
  selection: ModelSelection;
  runtimeMode?: RuntimeMode;
  legacyPermission?: LegacyPermissionMarker | undefined;
}

export interface DraftSession extends SendDraft {
  presetBaseline?: PresetBaseline | undefined;
  legacyPermission?: LegacyPermissionMarker | undefined;
  id: string;
  reservedThreadId: string;
  runtimeMode?: RuntimeMode | undefined;
  isolateInWorktree: boolean;
  environmentInitialized?: boolean;
  isolateBaseBranch: string | null;
  binding: ThreadBinding;
  attachments?: AttachmentRef[];
  prompt: string;
  mainPresetId?: string | null | undefined;
  crewMix?: CrewMixSelection | undefined;
  chipDoc?: JSONContent | undefined;
  selection?: ModelSelection | undefined;
  phase: "editing" | "promoting";
  pending?: LaunchThreadBody;
  error?: string;
  failure?: ThreadFailure;
}

export interface ThreadInput extends SendDraft {
  // null: a legacy launch was accepted, but its preset version could not be verified.
  presetBaseline?: PresetBaseline | null | undefined;
  legacyPermission?: LegacyPermissionMarker | undefined;
  pendingRetries?: Record<string, FollowUpCommand>;
  attachments?: AttachmentRef[];
  prompt: string;
  crewMix?: CrewMixSelection | undefined;
  chipDoc?: JSONContent | undefined;
  selection?: ModelSelection | undefined;
  runtimeMode?: RuntimeMode | undefined;
  commandId?: string; // Legacy ID-only drafts support inspection but cannot be replayed.
  pendingCommand?: FollowUpCommand;
  // Local only. Absence on pre-upgrade drafts is not an unbound thread.
  pendingBinding?: Pick<ThreadSummary, "projectId" | "worktreeId">;
  // Older saved drafts have names only. Keep them readable until the snapshot takes over.
  acceptedInput?: { id: string; prompt: string; attachmentNames: string[]; attachments?: readonly AttachmentRef[] };
  acceptedRun?: string;
  pendingMessage?: {
    inputId?: string;
    runId: string;
    text: string;
    chipDoc?: JSONContent | undefined;
    promptFragments?: readonly PromptFragment[] | undefined;
    attachments?: AttachmentRef[];
    executionMentions?: readonly ExecutionMentionMarkerEntry[];
    mainPresetName?: string | undefined;
  };
}

interface DraftState {
  followUpBehavior: "steer" | "queue";
  edits: Record<string, { inputId: string; chipDoc?: JSONContent | undefined; prompt: string; attachments?: AttachmentRef[]; originalAttachmentIds?: string[]; originalPrompt: string } | undefined>;
  optionsByModel: Record<string, ProviderOptionSelections>;
  lastRuntimeMode: RuntimeMode;
  legacyFrozenCommands?: readonly LegacyFrozenCommandMarker[] | undefined;
  drafts: Record<string, DraftSession>;
  memberDrafts: Record<string, Pick<ThreadInput, "prompt" | "chipDoc" | "commandId">>;
  pendingMemberCommands?: Record<string, string>;
  threadInputs: Record<string, ThreadInput>;
  lastUsedProjectId: string | null;
}

export const generalBinding = { projectId: null, worktreeId: null } as const;
export const emptyThreadInput: ThreadInput = { prompt: "" };

// A ThreadSummary is structurally assignable to ThreadBinding, but it also carries
// the previous conversation's title, identity and execution state.
function draftBinding(source: ThreadBinding): ThreadBinding {
  return source.projectId === null ? generalBinding : { projectId: source.projectId, worktreeId: source.worktreeId };
}

export const useDraftStore = create<DraftState>()(persist(
  (): DraftState => ({ followUpBehavior: "steer", edits: {}, optionsByModel: {}, lastRuntimeMode: DEFAULT_DRAFT_RUNTIME_MODE, drafts: {}, memberDrafts: {}, threadInputs: {}, lastUsedProjectId: null }),
  {
    name: "workloom:draft-sessions:v1",
    storage: createJSONStorage(() => draftStorage),
    version: 2,
    migrate(stored, version) {
      if (version !== 0 && version !== 1) throw new Error("Unsupported draft storage version");
      const state = stored as DraftState;
      if (version === 0) {
        for (const draft of Object.values(state.drafts ?? {})) {
          draft.binding = draftBinding(draft.binding);
          const pending = draft.pending;
          if (pending && !pending.binding.isolateWorktree) {
            draft.pending = { ...pending, binding: draftBinding(pending.binding) };
          }
        }
      }
      return upgradeDraftStateToV2(state as unknown as LegacyDraftState) as unknown as DraftState;
    },
    onRehydrateStorage: () => state => {
      if (state) state.optionsByModel ??= {};
      if (state && !state.lastRuntimeMode) state.lastRuntimeMode = DEFAULT_DRAFT_RUNTIME_MODE;
      for (const input of Object.values(state?.threadInputs ?? {})) {
        if (input.pendingCommand) Object.assign(input, recoverSubmission(input, input.pendingCommand, false));
        if (input.acceptedRun && input.pendingMessage?.runId !== input.acceptedRun) {
          input.pendingMessage = { runId: input.acceptedRun, text: input.prompt, attachments: input.attachments ?? [] };
          delete input.attachments;
          input.prompt = "";
          delete input.chipDoc;
          delete input.commandId;
        }
      }
      // Reload cannot know whether an in-flight request committed. Keep the frozen payload.
      for (const draft of Object.values(state?.drafts ?? {})) {
        draft.isolateInWorktree ??= false;
        draft.isolateBaseBranch ??= null;
        if (draft.pending) Object.assign(draft, recoverSubmission(draft, draft.pending, false));
        if (draft.phase === "promoting") draft.phase = "editing";
      }
    },
  },
));
const { getState, setState } = useDraftStore;

/** Resolve only v0/v1 upgraded records carrying `legacyPermission` markers once providers are known. */
export function applyLegacyPermissionMigration(providers: readonly ProviderDriverRef[]): boolean {
  const { state, changed } = resolveLegacyPermissions(getState() as unknown as LegacyDraftState, providers);
  if (changed) {
    setState({
      drafts: state.drafts as unknown as DraftState["drafts"],
      threadInputs: state.threadInputs as unknown as DraftState["threadInputs"],
      legacyFrozenCommands: state.legacyFrozenCommands,
    });
  }
  return changed;
}

// Chromium batches DOM storage writes. Flush command changes, not every keystroke.
// Subscribers run before persist writes the new value, so notify Electron after it.
if (typeof window !== "undefined" && window.workloomDesktop) {
  const desktop = window.workloomDesktop;
  useDraftStore.subscribe((state, previous) => {
    if (state.threadInputs === previous.threadInputs && state.drafts === previous.drafts) return;
    const changed = Object.keys({ ...previous.threadInputs, ...state.threadInputs }).some(id =>
      previous.threadInputs[id]?.pendingCommand?.commandId !== state.threadInputs[id]?.pendingCommand?.commandId)
      || Object.keys({ ...previous.drafts, ...state.drafts }).some(id =>
        previous.drafts[id]?.pending?.commandId !== state.drafts[id]?.pending?.commandId);
    if (changed) queueMicrotask(() => desktop.flushDrafts());
  });
}

// Zustand publishes in memory before writing localStorage. Never start a new
// command without its recovery ID. Restore the editor if saving that ID fails.
export function saveBeforeSend(write: () => void): boolean {
  const before = getState();
  write();
  if (!useDraftSaveError.getState()) return true;
  setState(before, true);
  if (!useDraftSaveError.getState()) useDraftSaveError.setState("notSent");
  return false;
}

export function updateMemberDraft(key: string, prompt: string, chipDoc?: JSONContent) {
  const memberDrafts = { ...getState().memberDrafts };
  if (prompt) memberDrafts[key] = { prompt, chipDoc };
  else delete memberDrafts[key];
  setState({ memberDrafts });
}

const modelKey = (s: ModelSelection) => s.instanceId + ":" + s.model;
export function restoreModelOptions(selection: ModelSelection): ModelSelection {
  const options = getState().optionsByModel[modelKey(selection)];
  return options ? { ...selection, options } : selection;
}
export function rememberModelOptions(selection: ModelSelection) {
  setState(state => ({ optionsByModel: { ...state.optionsByModel, [modelKey(selection)]: selection.options ?? [] } }));
}

export const setLastRuntimeMode = (lastRuntimeMode: RuntimeMode) => setState({ lastRuntimeMode });

export const draftHasUserContent = (draft: DraftSession) =>
  !!draft.pending || !!draft.savedDrafts?.length || /\S/.test(draft.prompt) || !!draft.attachments?.length || extractExecutionMentionRefs(draft.chipDoc).length > 0;
export function draftTitle(draft: DraftSession | undefined) {
  if (!draft) return DEFAULT_THREAD_TITLE;
  if (draft.pending) return deriveThreadTitle(draft.pending.prompt, draft.pending.promptFragments);
  return deriveThreadTitle(draft.prompt, draft.chipDoc && extractPromptFragments(draft.chipDoc));
}

function editable(draft: DraftSession) {
  return draft.phase === "editing" && !draft.pending;
}

function reusableDraft(draft: DraftSession) {
  return editable(draft) && !draft.mainPresetId && !draft.crewMix?.selectedPresetIds.length && !draftHasUserContent(draft);
}

function removeDraft(drafts: DraftState["drafts"], id: string) {
  const next = { ...drafts };
  delete next[id];
  return next;
}

export function openOrReuseDraft(source: ThreadBinding, replacing?: string, preferredCrewId: string | null = null, fresh = false) {
  const binding = draftBinding(source);
  const { drafts } = getState();
  const replaced = replacing === undefined ? undefined : drafts[replacing];
  const reusable = (replaced && reusableDraft(replaced) && replaced.binding.projectId === binding.projectId ? replaced : undefined)
    ?? Object.values(drafts).find(draft => reusableDraft(draft) && draft.binding.projectId === binding.projectId);
  const id = reusable?.id ?? crypto.randomUUID();
  const removed = replaced && replaced.id !== id && reusableDraft(replaced) ? replaced.id : undefined;
  let draft: DraftSession = reusable ?? { id, preferredCrewId, isolateInWorktree: false, isolateBaseBranch: null, reservedThreadId: crypto.randomUUID(), binding, prompt: "", phase: "editing" };
  if (fresh && reusable && reusable.preferredCrewId !== preferredCrewId) draft = { ...draft, preferredCrewId };
  if (reusable && (fresh || reusable.binding.worktreeId !== binding.worktreeId)) {
    draft = { ...draft, binding, environmentInitialized: binding.worktreeId !== null, isolateInWorktree: false, isolateBaseBranch: null };
  }
  if (draft !== reusable || removed) {
    setState({ drafts: { ...(removed ? removeDraft(drafts, removed) : drafts), [id]: draft } });
  }
  return { id, removed };
}

// Choosing a team does not edit message content or clear a rejected send.
export function preferDraftCrew(id: string, preferredCrewId: string | null) {
  setState(({ drafts }) => {
    const draft = drafts[id];
    return draft ? { drafts: { ...drafts, [id]: { ...draft, preferredCrewId } } } : { drafts };
  });
}

export function editDraft(id: string, patch: Partial<Pick<DraftSession, "preferredCrewId" | "mainPresetId" | "presetBaseline" | "crewMix" | "environmentInitialized" | "runtimeMode" | "attachments" | "chipDoc" | "prompt" | "binding" | "selection" | "isolateInWorktree" | "isolateBaseBranch">>) {
  const { drafts } = getState();
  const current = drafts[id];
  if (!current || !editable(current)) return;
  const draft = { ...current, ...patch };
  if ("runtimeMode" in patch || "selection" in patch) delete draft.legacyPermission;
  if (patch.binding) draft.binding = draftBinding(patch.binding);
  // A draft's permission override belongs to its project, not to the text being moved.
  if (patch.binding && current.binding.projectId !== patch.binding.projectId && !("runtimeMode" in patch)) {
    delete draft.runtimeMode;
  }
  if (patch.binding && (current.binding.projectId !== patch.binding.projectId || patch.binding.worktreeId !== null)) {
    draft.environmentInitialized = patch.environmentInitialized ?? (patch.binding.worktreeId !== null);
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

// The launch target stays frozen. Only the visible, local editor may change.
export function editDraftInput(id: string, patch: Partial<Pick<DraftSession, "prompt" | "chipDoc" | "attachments" | "crewMix" | "selection" | "runtimeMode">>) {
  const { drafts } = getState();
  const current = drafts[id];
  if (!current?.pending) return editDraft(id, patch);
  const settings = "selection" in patch || "runtimeMode" in patch;
  const editedSinceSend = settings && current.editedSinceSend !== true ? "settings" : true;
  const next: DraftSession = { ...current, ...patch, editedSinceSend };
  if (settings) delete next.legacyPermission;
  setState({ drafts: { ...drafts, [id]: next } });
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

export function discardThreadInput(id: string) {
  setState(state => {
    const { [id]: _input, ...threadInputs } = state.threadInputs;
    const { [id]: _edit, ...edits } = state.edits;
    const memberDrafts = Object.fromEntries(Object.entries(state.memberDrafts).filter(([key]) => {
      const [, , parent, child] = JSON.parse(key);
      return parent !== id && child !== id;
    }));
    return { threadInputs, edits, memberDrafts };
  });
}

export function updateThreadInput(id: string, update: (input: ThreadInput) => ThreadInput) {
  setState(state => ({ threadInputs: { ...state.threadInputs, [id]: update(state.threadInputs[id] ?? emptyThreadInput) } }));
}

// Clear selected Crew cards referencing a deleted Crew without stripping @Crew chips from the composer,
// so broken @Crew mentions turn red and block sending until manually removed or reselected.
export function clearDeletedCrewMix(crewId: string) {
  setState(state => {
    let draftsChanged = false;
    const nextDrafts: Record<string, DraftSession> = {};
    for (const [id, draft] of Object.entries(state.drafts)) {
      if (draft.crewMix?.baseCrewId === crewId) {
        draftsChanged = true;
        nextDrafts[id] = { ...draft, crewMix: undefined };
      } else {
        nextDrafts[id] = draft;
      }
    }
    let inputsChanged = false;
    const nextInputs: Record<string, ThreadInput> = {};
    for (const [id, input] of Object.entries(state.threadInputs)) {
      if (input.crewMix?.baseCrewId === crewId) {
        inputsChanged = true;
        nextInputs[id] = { ...input, crewMix: undefined };
      } else {
        nextInputs[id] = input;
      }
    }
    if (!draftsChanged && !inputsChanged) return state;
    return {
      ...(draftsChanged && { drafts: nextDrafts }),
      ...(inputsChanged && { threadInputs: nextInputs }),
    };
  });
}

function acceptedInput(id: string, { prompt, attachments = [] }: { prompt: string; attachments?: readonly AttachmentRef[] }) {
  return { id, prompt, attachments, attachmentNames: attachments.map(file => file.name) };
}

function settleThreadInput(draft: ThreadInput, snapshot: ThreadSnapshotWithHistory, terminalRunId?: string): ThreadInput {
  const accepted = draft.acceptedInput;
  if (accepted && (snapshot.inputs?.some(item => item.id === accepted.id) || snapshot.runs.some(run => run.inputId === accepted.id))) {
    draft = { ...draft };
    delete draft.acceptedInput;
  }
  const message = draft.pendingMessage;
  const runId = message?.runId ?? draft.acceptedRun;
  if (!runId) return draft;
  const run = snapshot.runs.find(run => run.id === runId);
  if (!run || run.status === "queued") {
    const active = snapshot.thread.activeRun;
    const observed = terminalRunId === runId || (active?.runId === runId && active.status === "running")
      || snapshot.outline?.some(t => t.runId === runId && t.status === "completed");
    if (draft.acceptedRun !== runId || !observed) return draft;
    const next = { ...draft };
    delete next.acceptedRun;
    return next;
  }
  if (!message) {
    const next = { ...draft };
    delete next.acceptedRun;
    return next;
  }
  const hasHistory = snapshot.attempts.some(({ id, runId, instanceId, providerThreadId, native }) =>
    runId === run.id && native.kind !== "unobserved" && snapshot.history?.some(entry =>
      entry.status === "available" && entry.binding.instanceId === instanceId &&
      entry.binding.providerThreadId === providerThreadId && entry.value.messages.some(m => m.role === "user" && (m.attemptId ? m.attemptId === id : m.providerTurnId === native.turnId))));
  const recorded = snapshot.inputs?.some(input => input.id === run.inputId && input.sourceKind === "user");
  const clearingAccepted = draft.acceptedRun === run.id;
  if (!clearingAccepted && !hasHistory && !recorded) return draft;
  const next = { ...draft };
  if (clearingAccepted) {
    delete next.acceptedRun;
    if (!next.prompt && !next.attachments?.length && run.status === "failed" && run.error.code === "Runtime:WorktreeUnavailable") {
      next.prompt = message.text;
      next.chipDoc = message.chipDoc;
      next.attachments = message.attachments ?? [];
    }
  }
  if (recorded || hasHistory) delete next.pendingMessage;
  return next;
}

export function withoutCommand(input: ThreadInput) {
  const next = { ...input };
  if (next.pendingCommand && next.pendingMessage?.runId === next.pendingCommand.commandId) delete next.pendingMessage;
  delete next.commandId;
  delete next.pendingCommand;
  delete next.pendingBinding;
  delete next.submitted;
  delete next.editedSinceSend;
  return next;
}

function clearAcceptedDraft(input: ThreadInput): ThreadInput {
  if (input.editedSinceSend === true) return withoutCommand(input);
  return {
    ...withoutCommand(input),
    ...(!input.editedSinceSend && input.presetBaseline && { selection: undefined, runtimeMode: undefined, legacyPermission: undefined }),
    prompt: "",
    crewMix: undefined,
    chipDoc: undefined,
    attachments: [],
  };
}

// Explicit user discard for a single pending turn retry; leaves other retries, pendingCommand, and input content intact.
export function discardPendingRetry(threadId: string, retryInputId: string, commandId: string): boolean {
  let discarded = false;
  setState(state => {
    const input = state.threadInputs[threadId];
    if (input?.pendingRetries?.[retryInputId]?.commandId !== commandId) return state;
    discarded = true;
    const pendingRetries = { ...input.pendingRetries };
    delete pendingRetries[retryInputId];
    const nextInput: ThreadInput = { ...input };
    if (Object.keys(pendingRetries).length > 0) nextInput.pendingRetries = pendingRetries;
    else delete nextInput.pendingRetries;
    return {
      threadInputs: { ...state.threadInputs, [threadId]: nextInput },
      legacyFrozenCommands: pruneLegacyFrozenCommand(state.legacyFrozenCommands, "thread_pending_retry", `${threadId}:${retryInputId}`, commandId),
    };
  });
  return discarded;
}

// A receipt fact establishes acceptance, not a new send or an optimistic message.
export function settleReviewedCommand(id: string, commandId: string) {
  setState(state => {
    const input = state.threadInputs[id];
    if (input?.pendingCommand?.commandId !== commandId) return state;
    return {
      threadInputs: { ...state.threadInputs, [id]: clearAcceptedDraft(input) },
      legacyFrozenCommands: pruneLegacyFrozenCommand(state.legacyFrozenCommands, "thread_pending_command", id, commandId),
    };
  });
}

export function settleThreadInputFromSnapshot(id: string, snapshot: ThreadSnapshotWithHistory, terminalRunId?: string) {
  setState(state => {
    const input = state.threadInputs[id];
    if (!input || snapshot.thread.id !== id) return state;
    // A replacement draft belongs to the editor, even when its text matches the command.
    const command = input.pendingCommand;
    const released = command && snapshot.systemMarkers?.some(({ marker }) =>
      marker.markerKind === "steer_released" && marker.commandId === command.commandId);
    const next = settleThreadInput(released ? clearAcceptedDraft(input) : input, snapshot, terminalRunId);
    if (next === input) return state;
    const pruned = released && command
      ? pruneLegacyFrozenCommand(state.legacyFrozenCommands, "thread_pending_command", id, command.commandId)
      : state.legacyFrozenCommands;
    return {
      threadInputs: { ...state.threadInputs, [id]: next },
      ...(released && command ? { legacyFrozenCommands: pruned } : {}),
    };
  });
}

export function commitAcceptedSend(id: string, receipt: {
  readonly commandId: string;
  readonly inputId: string;
  readonly deliveryMode?: DeliveryMode | undefined;
  readonly runId: string | null;
  readonly snapshot?: ThreadSnapshotWithHistory | undefined;
  readonly terminalRunId?: string | undefined;
  readonly executionMentions?: readonly ExecutionMentionMarkerEntry[] | undefined;
  readonly promptFragments?: readonly PromptFragment[] | undefined;
}) {
  setState(state => {
    const input = state.threadInputs[id];
    const command = input?.pendingCommand;
    if (!command || command.commandId !== receipt.commandId) return state;
    const next = clearAcceptedDraft(input);
    if (receipt.runId === null && normalizeDeliveryMode(receipt.deliveryMode) === "auto") {
      next.acceptedInput = acceptedInput(receipt.inputId, command);
    }
    if (normalizeDeliveryMode(receipt.deliveryMode) === "auto" && receipt.runId !== null) {
      next.pendingMessage = {
        inputId: receipt.inputId,
        runId: receipt.runId,
        text: command.prompt,
        chipDoc: originalDoc(input),
        ...(command.promptFragments?.length && { promptFragments: command.promptFragments }),
        attachments: command.attachments,
        ...(receipt.executionMentions?.length && { executionMentions: receipt.executionMentions }),
      };
      next.acceptedRun = receipt.runId;
    }
    const pruned = pruneLegacyFrozenCommand(state.legacyFrozenCommands, "thread_pending_command", id, receipt.commandId);
    return {
      threadInputs: { ...state.threadInputs, [id]: receipt.snapshot
        ? settleThreadInput(next, receipt.snapshot, receipt.terminalRunId) : next },
      legacyFrozenCommands: pruned,
    };
  });
}

export function rememberProject(projectId: string) {
  setState({ lastUsedProjectId: projectId });
}

export function bindUnboundDraft(draftId: string | undefined, projectId: string, preferredCrewId: string | null): boolean {
  rememberProject(projectId);
  if (!draftId) return false;
  const current = getState().drafts[draftId];
  if (!current || current.phase !== "editing" || current.pending || current.binding.projectId !== null) {
    return false;
  }
  editDraft(draftId, { binding: { projectId, worktreeId: null }, preferredCrewId });
  return true;
}

function beginPromotion(id: string, commandId: string, submission: ComposerSubmission | undefined, selection: ModelSelection | undefined, runtimeMode: RuntimeMode) {
  const { drafts } = getState();
  const draft = drafts[id];
  if (!draft || draft.phase !== "editing") return;
  const pending = draft.pending ?? (submission && {
    commandId,
    threadId: draft.reservedThreadId,
    binding: draft.isolateInWorktree && draft.binding.projectId && draft.isolateBaseBranch
      ? { projectId: draft.binding.projectId, worktreeId: null, isolateWorktree: { baseBranch: draft.isolateBaseBranch } } : draft.binding,
    prompt: submission.prompt,
    ...(draft.mainPresetId && { mainPresetId: draft.mainPresetId }),
    ...(submission.promptFragments && { promptFragments: submission.promptFragments }),
    attachments: draft.attachments ?? [],
    policy: { runtimeMode },
    ...(selection && { selection }),
  });
  if (!pending) return;
  const nextDraft: DraftSession = { ...draft, ...(!draft.pending && startNextDraft(draft, pending)), pending, phase: "promoting" };
  delete nextDraft.error;
  delete nextDraft.failure;
  if (saveBeforeSend(() => setState({ drafts: { ...drafts, [id]: nextDraft } }))) return pending;
}

function rollbackPromotion(id: string, commandId: string, failure: ThreadFailure, recovery: ReturnType<typeof launchRecovery>) {
  const { drafts } = getState();
  const draft = drafts[id];
  if (draft?.pending?.commandId !== commandId) return;
  // A rejected launch loses its retry payload, but the original command is still inspectable.
  const next: DraftSession = { ...recoverSubmission(draft, draft.pending, recovery !== "retryOriginal"), phase: "editing",
    failure: failure.kind === "promoteRejected" ? { ...failure, commandId } : failure };
  delete next.error;
  if (recovery !== "retryOriginal") delete next.pending;
  if (recovery === "replaceReservation") next.reservedThreadId = crypto.randomUUID();
  setState({ drafts: { ...drafts, [id]: next } });
}

type ReadSnapshot = (threadId: string) => ThreadSnapshotWithHistory | undefined;
type OnPromoted = (draftId: string, thread: ThreadSummary) => void;

async function recoverPresetBaseline(presetId: string, projectId: string | null, receipt: Pick<CommandReceipt, "threadId" | "inputId">): Promise<PresetBaseline | null> {
  // Only the accepted input identifies the preset version. The Run includes temporary overrides.
  const signal = AbortSignal.timeout(10_000);
  try {
    const [snapshot, detail] = await Promise.all([
      threads.snapshot(receipt.threadId, signal, false),
      presetsApi.getPreset(presetId, projectId, signal),
    ]);
    const applied = snapshot.inputs?.find(input => input.id === receipt.inputId)?.mainPreset?.preset;
    if (applied && applied.presetId === presetId &&
        detail.view === "preset" && detail.status === "available" && detail.preset.id === presetId &&
        detail.preset.updatedAt === applied.presetUpdatedAt) {
      return {
        selection: detail.preset.selection,
        ...(detail.preset.runtimeMode !== undefined && { runtimeMode: detail.preset.runtimeMode }),
      };
    }
  } catch (error) {
    if (!(error instanceof ApiClientError) && !signal.aborted) throw error;
  }
  return null;
}

async function finalizePromotion(id: string, pending: LaunchThreadBody, result: Extract<LaunchThreadResult, { kind: "accepted" }>, onPromoted: OnPromoted, readSnapshot?: ReadSnapshot) {
  const promotedDraft = getState().drafts[id];
  if (promotedDraft?.pending?.commandId !== pending.commandId) return;
  const { receipt, thread } = result;
  if (!matchesLaunchReceipt(pending, result) || !receipt.inputId.trim() || receipt.runId?.trim() === "") {
    rollbackPromotion(id, pending.commandId, { kind: "promoteReceiptMismatch" }, "retryOriginal");
    return;
  }
  await completePromotion(id, pending, receipt, thread, onPromoted, readSnapshot);
}

async function completePromotion(id: string, pending: LaunchThreadBody, receipt: Pick<CommandReceipt, "threadId" | "inputId" | "runId">,
  thread: ThreadSummary, onPromoted: OnPromoted, readSnapshot?: ReadSnapshot) {
  const promotedDraft = getState().drafts[id];
  if (promotedDraft?.pending?.commandId !== pending.commandId) return;
  const baseline = promotedDraft.presetBaseline ?? (pending.mainPresetId
    ? await recoverPresetBaseline(pending.mainPresetId, pending.binding.projectId, receipt) : undefined);
  if (getState().drafts[id]?.pending?.commandId !== pending.commandId) return;
  const snapshot = readSnapshot?.(thread.id);
  setState(({ drafts, threadInputs }) => {
    const current = drafts[id]!;
    const input = promotedInput(current, threadInputs[thread.id]);
    // A delayed receipt must not replace the user's next selection.
    const presetBaseline = input.presetBaseline ?? baseline;
    const selection = input.selection ?? (pending.mainPresetId ? undefined : pending.selection);
    const chipLabels = new Map(
      (originalDoc(current)?.content ?? [])
        .flatMap(b => b.content ?? [])
        .filter(n => n.type === "composerChip" && n.attrs?.kind && n.attrs?.value)
        .map(n => [`${n.attrs!.kind}:${n.attrs!.value}`, String(n.attrs!.label ?? "")]),
    );
    const mentionRefs = pending.executionMentions ?? (pending.promptFragments ? extractExecutionRefsFromFragments(pending.promptFragments) : []);
    const optimisticMentions: ExecutionMentionMarkerEntry[] | undefined = mentionRefs.length > 0 ? mentionRefs.map(ref => {
      if (ref.kind === "preset") return { kind: "preset", presetId: ref.presetId, label: chipLabels.get(`preset:${ref.presetId}`) ?? ref.presetId };
      if (ref.kind === "crew") return { kind: "crew", crewId: ref.crewId, label: chipLabels.get(`crew:${ref.crewId}`) ?? ref.crewId };
      if (ref.kind === "target") {
        const key = executionTargetKey(ref.target);
        return { kind: "target", target: ref.target, label: chipLabels.get(`target:${key}`) ?? `${ref.target.instanceId} / ${ref.target.model}` };
      }
      return { kind: "child_thread", childThreadId: ref.childThreadId, label: chipLabels.get(`child_thread:${ref.childThreadId}`) ?? ref.childThreadId };
    }) : undefined;
    const next = {
      ...input,
      ...(presetBaseline !== undefined && { presetBaseline }),
      ...(selection && { selection }),
      ...(!receipt.runId && { acceptedInput: acceptedInput(receipt.inputId, pending) }),
      ...(receipt.runId && {
        pendingMessage: {
          inputId: receipt.inputId,
          runId: receipt.runId,
          chipDoc: originalDoc(current),
          ...(pending.promptFragments?.length && { promptFragments: pending.promptFragments }),
          attachments: [...(pending.attachments ?? [])],
          text: pending.prompt,
          ...(optimisticMentions?.length && { executionMentions: optimisticMentions }),
        },
      }),
    };
    return { drafts: removeDraft(drafts, id),
      legacyFrozenCommands: pruneLegacyFrozenCommand(getState().legacyFrozenCommands, "draft_pending", id, pending.commandId),
      threadInputs: { ...threadInputs, [thread.id]: snapshot ? settleThreadInput(next, snapshot) : next } };
  });
  onPromoted(id, thread);
}

const verifyingLegacyLaunches = new Set<string>();

/** Read-only verification for legacy frozen launch commands (never calls `threads.launch`). */
async function verifyLegacyPromotedDraft(
  id: string,
  onPromoted: OnPromoted,
  readSnapshot?: ReadSnapshot,
): Promise<"accepted" | "unresolved" | "skipped"> {
  const draft = getState().drafts[id];
  const pending = draft?.pending;
  if (!draft || !pending || draft.phase !== "editing") return "skipped";
  if (verifyingLegacyLaunches.has(pending.commandId)) return "skipped";
  verifyingLegacyLaunches.add(pending.commandId);
  const signal = AbortSignal.timeout(10_000);
  try {
    const [snapshot, page] = await Promise.all([
      threads.snapshot(draft.reservedThreadId, signal, false),
      threads.runDetails({ by: "command", id: pending.commandId }, signal),
    ]);
    if (
      page !== "unavailable" &&
      snapshot.thread.id === draft.reservedThreadId &&
      !facts(page, "rejection").length
    ) {
      const command = facts(page, "command").find(row => row.command_id === pending.commandId);
      const inputId = typeof command?.input_id === "string" ? command.input_id : undefined;
      const input = inputId ? snapshot.inputs?.find(item => item.threadId === snapshot.thread.id && item.id === inputId) : undefined;
      const fact = inputId ? facts(page, "input").find(row => row.id === inputId) : undefined;
      if (input && fact && fact.status === input.status && fact.delivery_mode === input.deliveryMode) {
        const runId = snapshot.runs.find(run => run.inputId === input.id)?.id ?? null;
        await finalizePromotion(
          id,
          pending,
          {
            kind: "accepted",
            receipt: {
              scope: "local",
              commandId: pending.commandId,
              threadId: snapshot.thread.id,
              inputId: input.id,
              runId,
              acceptedAt: input.createdAt,
            },
            thread: snapshot.thread,
          },
          onPromoted,
          readSnapshot,
        );
        return "accepted";
      }
    }
  } catch {
    // Unknown or missing receipt must never trigger an automatic resend.
  } finally {
    verifyingLegacyLaunches.delete(pending.commandId);
  }
  rollbackPromotion(id, pending.commandId, { kind: "promoteUnconfirmed" }, "retryOriginal");
  return "unresolved";
}

export async function promoteDraft(id: string, onPromoted: OnPromoted, submission: ComposerSubmission | undefined, selection?: ModelSelection, runtimeMode = getState().lastRuntimeMode, readSnapshot?: ReadSnapshot) {
  const draft = getState().drafts[id];
  if (!draft) return;
  if (draft.pending && hasLegacyFrozenCommand(getState().legacyFrozenCommands, "draft_pending", id, draft.pending.commandId)) {
    await verifyLegacyPromotedDraft(id, onPromoted, readSnapshot);
    return;
  }
  const replay = !!draft.pending;
  const commandId = draft.pending?.commandId ?? crypto.randomUUID();
  async function launch(click?: SendClick) {
    const payload = beginPromotion(id, commandId, submission, selection, runtimeMode);
    if (!payload) return;
    let result: LaunchThreadResult;
    try {
      result = await threads.launch(payload, click);
    } catch (error) {
      const code = error instanceof ApiClientError ? error.errorInfo.code : undefined;
      const recovery = replay || !isSendRejected(error) ? "retryOriginal"
        : code === "Thread:AlreadyExists" ? "replaceReservation" : "edit";
      rollbackPromotion(id, payload.commandId, toThreadFailure(recovery === "retryOriginal" ? "promoteUnconfirmed" : "promoteRejected", error), recovery);
      return;
    }
    if (result.kind === "commandConflict") {
      rollbackPromotion(id, payload.commandId, { kind: "promoteCommandConflict" }, launchRecovery(result));
      return;
    }
    await finalizePromotion(id, payload, result, onPromoted, readSnapshot);
  }
  return withSendClick(draft.reservedThreadId, commandId, replay, launch);
}

export function setQueueEdit(id: string, edit?: DraftState["edits"][string]) {
  setState(state => ({ edits: { ...state.edits, [id]: edit } }));
}

export function toggleFollowUp() {
  setState(state => ({ followUpBehavior: state.followUpBehavior === "steer" ? "queue" : "steer" }));
}

// Join the local command to its authorized input. A reserved thread ID alone is not a receipt.
export async function checkSubmission(threadId: string, commandId: string, draftId: string | undefined, onPromoted: OnPromoted) {
  const signal = AbortSignal.timeout(10000);
  const page = await threads.runDetails({ by: "command", id: commandId, limit: 500 }, signal);
  if (page === "unavailable" || page.entries.some(row => row.key.startsWith("rejection:"))) return false;
  const receipt = page.entries.find(row => "fact" in row && row.key.startsWith("command:") && row.fact.command_id === commandId);
  if (!receipt || !("fact" in receipt)) return false;
  const snapshot = await threads.snapshot(threadId, signal, false, null);
  const input = snapshot.inputs?.find(item => item.id === receipt.fact.input_id && item.threadId === threadId);
  if (!input || snapshot.thread.id !== threadId) return false;
  if (draftId) {
    const pending = getState().drafts[draftId]?.pending;
    if (pending?.commandId !== commandId || pending.threadId !== threadId) return false;
    await completePromotion(draftId, pending, { threadId, inputId: input.id, runId: null }, snapshot.thread, onPromoted, () => snapshot);
  } else settleReviewedCommand(threadId, commandId);
  return true;
}
