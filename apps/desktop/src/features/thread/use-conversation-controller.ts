import { filterActivePendingRequests } from "./decision-receipt-lifecycle";
import { branchDefaults } from "./history-owner";
import type { TurnResumeControl } from "./conversation-stream";
import { runningRunId } from "@/features/thread/run-activity";
import { useConversationEntries } from "./message-entry";
import { useRefreshProviders } from "@/api/use-refresh-providers";
import { defaultCrew, useThreadSettings } from "./thread-settings";
import { useTranslation } from "react-i18next";
import { releaseAttachment } from "./attachment-client";
import type { AttachmentRef, ResumeTarget } from "@workloom/contracts";
import { optimisticMessage } from "./thread-reducer";
import { currentThread, getView } from "./thread-store";
import type { useThreadStream } from "./use-thread-stream";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CITATION_VERSION, RUNTIME_ERROR_CODES, executionTargetKey, THREAD_RUNTIME_MODE, type QueueAction, allowedRuntimeModes, type Project, type ModelSelection, type Run, type ServerProvider, type ThreadBinding, type ThreadSummary } from "@workloom/contracts";
import { api, ApiClientError, apiQuery } from "@/api/orpc-client";
import { withSendClick } from "@/api/send-measurement";
import { pendingBinding, pendingStop, reconcileStops, requestBinding, requestStop } from "./binding-stop-command";
import { checkedHistory, composerApi, slotsQuery, threads } from "./api";
import { setLastRuntimeMode, setQueueEdit, saveBeforeSend, rememberModelOptions, editDraft, editDraftInput, emptyThreadInput, generalBinding, promoteDraft, rememberProject, updateThreadInput, useDraftStore, withoutCommand, commitAcceptedSend, type CrewMixSelection } from "./draft-store";
import { hasLegacyFrozenCommand } from "./legacy-draft-migration";
import type { JSONContent } from "@tiptap/core";
import { queuedDocument } from "./reference-clipboard";
import { composerChips, docHasCitationBlock, extractExecutionMentionRefs, extractSessionPromptHistory, syncCrewMixWithDoc } from "./composer-ergonomics";
import type { ComposerSubmission } from "./tiptap-composer";
import { useDraftSaveError } from "./draft-persistence";
import { originalDoc, recoverSubmission, startNextDraft } from "./send-draft";
import { useTurnRetry } from "./use-turn-retry";
import type { ComposerPrimaryActionProps } from "./composer-primary-action";
import { composerAction, STOP_COOLDOWN_MS, STOP_TIMEOUT_MS, type ComposerRunControl } from "./composer-action";
import { useWorkspaceBranches } from "./use-workspace-branches";
import { resolveOptions, unsupportedOptions, readyModels, selectDefaultModel, usableSlot } from "./composer-options";
import { isSendRejected, isThreadNotFound, isWorkspaceUnavailable, toThreadFailure } from "./thread-failure";
import { heldRunId } from "@/lib/thread-status";
import { dismissResume, requestResume, useResumeCommand } from "./resume-command";
import { beginInFlightSend, endInFlightSend } from "./rewind-notice";
import { cancelledBeforeStart, canReviseQueued, originalRunTarget, pendingQueueAction, queuedHead, queuedInputs, requestQueueAction, resumeTarget, useQueueEditFocus, visibleActionFailure, type ActionFailure } from "./queue-actions";

const slotErrorCode = "Runtime:WorktreeUnavailable";

type StopRequestState = {
  threadId: string;
  runId: string;
  attempt: number;
  phase: "waiting" | "timeout";
};

export function isAttemptCancelPending(snapshot: ReturnType<typeof useThreadStream>["snapshot"], runId: string) {
  return !!snapshot?.attempts.some(attempt =>
    attempt.runId === runId && (attempt.cancellation?.delivery === "pending" || attempt.cancellation?.delivery === "acknowledged"));
}

function isAttemptCancelUnconfirmed(snapshot: ReturnType<typeof useThreadStream>["snapshot"], runId: string) {
  return !!snapshot?.attempts.some(attempt =>
    attempt.runId === runId && attempt.cancellation?.delivery === "unconfirmed");
}

export function useConversationController({ model, actions, stream }: {
  stream: ReturnType<typeof useThreadStream>;
  model: {
    lifecycleTarget: HTMLDivElement | null;
    titleInBar?: boolean;
    threadId: string | undefined;
    draftId: string | undefined;
    threadRows: readonly ThreadSummary[];
    initialThread: ThreadSummary | undefined;
    active: boolean;
    settling: boolean;
    projectList: UseQueryResult<readonly Project[]>;
    projectsWaiting: boolean;
    hostOffline?: boolean;
    providers: readonly ServerProvider[];
    providersLoading: boolean;
    retryProviders?: () => void;
    retrySettings?: () => void;
  };
  actions: {
    onThreadChange: (thread: ThreadSummary) => void;
    onSettle: (id: string) => Promise<ThreadSummary | undefined>;
    onUnsettle: (id: string) => Promise<ThreadSummary | undefined>;
    onRestore: (id: string) => Promise<ThreadSummary | undefined>;
    onDelete?: ((thread: ThreadSummary) => Promise<boolean> | void) | undefined;
    onForked?: (thread: ThreadSummary) => void;
    onPromoted: (draftId: string, thread: ThreadSummary) => void;
  };
}) {
  function editInput(input: typeof emptyThreadInput, settings = false): typeof emptyThreadInput {
    if (!input.pendingCommand && !input.commandId) return withoutCommand(input);
    return { ...input, editedSinceSend: settings && input.editedSinceSend !== true ? "settings" : true };
  }
  const { lifecycleTarget, threadId: id, draftId, initialThread, active, settling, projectList, providers, providersLoading } = model;
  const { onThreadChange, onSettle, onUnsettle, onPromoted, onForked } = actions;
  const { t } = useTranslation("workbench");
  const { t: tErr } = useTranslation("errors");
  const client = useQueryClient();
  const { snapshot, error, refresh, live, notices, requestsReady } = stream;
  const missing = isThreadNotFound(error?.cause);
  const localDraft = useDraftStore(state => draftId ? state.drafts[draftId] : undefined);
  const draft = useDraftStore(state => id ? state.threadInputs[id] ?? emptyThreadInput : emptyThreadInput);
  const entries = useConversationEntries(id);
  const lastUsedProjectId = useDraftStore(state => state.lastUsedProjectId);
  const [pendingByThread, setPendingByThread] = useState<Record<string, "bind" | "verify" | "send" | "queue" | undefined>>({});
  const resumeState = useResumeCommand(snapshot?.thread.id === id ? snapshot : undefined);
  const pending = resumeState?.status === "pending" ? "queue" : id ? pendingByThread[id] : undefined;
  function setPending(value: typeof pending) {
    if (id) setPendingByThread(previous => {
      const next = { ...previous };
      if (value) next[id] = value; else delete next[id];
      return next;
    });
  }
  const stopAttemptRef = useRef(0);
  const [stopRequest, setStopRequest] = useState<StopRequestState>();
  const [actionFailure, setActionFailure] = useState<{ target: string | undefined; failure: ActionFailure } | null>(null);
  const [blockedSlot, setBlockedSlot] = useState<Pick<ThreadSummary, "id" | "projectId" | "worktreeId"> & { observedAt: number }>();
  const currentTarget = id ?? draftId;
  const setFailure = (failure: ActionFailure | null) =>
    setActionFailure(failure ? { target: currentTarget, failure } : null);

  const thread = currentThread(snapshot, initialThread);
  const binding = localDraft?.binding ?? thread;
  const activeRun = thread?.activeRun;
  const requests = currentRequests(stream,thread);
  const runState = activeRun ? activeRun.status : draft.acceptedRun ? "queued" : undefined;
  const runId = activeRun?.runId ?? draft.acceptedRun;
  const lastRun = snapshot?.runs.at(-1);
  const lastContextRun = snapshot?.runs.findLast(run => run.firstContext !== undefined);
  const { data: projects = [], isSuccess: projectsRead, isError: projectsFailed } = projectList;
  const activeProjects = projects.filter(option => option.status === "active");
  const project = projects.find(option => option.id === binding?.projectId);
  const fallbackProject = activeProjects.find(option => option.id === lastUsedProjectId) ?? activeProjects[0];
  const { overview, branches, slots: slotsRead, branchControl, branchReview, switching } = useWorkspaceBranches(project, localDraft, active, true);
  const slots = slotsRead.data ?? [];
  const slot = slots.find(option => option.id === binding?.worktreeId);
  const [verifiedRun, setVerifiedRun] = useState<string>();
  const [workspaceReview, setWorkspaceReview] = useState<{
    owner: string; key: string; phase: "checking" | "failed" | "ready";
  }>();
  const currentReview = workspaceReview?.owner === currentTarget ? workspaceReview : undefined;
  const prepareFailed = lastRun?.status === "failed" && lastRun.error.code === slotErrorCode
    && thread?.projectId === lastRun.firstContext?.projectId && thread?.worktreeId === lastRun.firstContext?.worktreeId
    && thread && thread.updatedAt <= lastRun.finishedAt && lastRun.id !== verifiedRun;
  // A fresh main-checkout read supersedes a previous preparation rejection, never a slot failure.
  const recoveredRoot = !binding?.worktreeId && overview.isSuccess && overview.dataUpdatedAt > (blockedSlot && blockedSlot.id === id ? blockedSlot.observedAt : 0) &&
    overview.data.isGit && !!project?.repositoryIdentity && overview.isFetchedAfterMount;
  const slotInvalid = !!binding?.projectId && (
    project?.status === "archived" || (projectsRead && !project)
    || (!binding.worktreeId && isWorkspaceUnavailable(overview.error))
    || !!binding.worktreeId && slotsRead.isSuccess && (!slot || !!project && !usableSlot(slot, project))
    || !recoveredRoot && !!blockedSlot && blockedSlot.id === id && blockedSlot.projectId === binding.projectId && blockedSlot?.worktreeId === binding.worktreeId
    || !recoveredRoot && prepareFailed
  );
  const recoveryId = draft.pendingCommand?.commandId ?? draft.commandId;
  const originalBinding = draft.pendingBinding;
  const sameTarget = (current: ThreadSummary | undefined) => !!originalBinding && !!current && current.id === id &&
    current.projectId === originalBinding.projectId && current.worktreeId === originalBinding.worktreeId;
  const [unverified, setUnverified] = useState<string>();
  const slotUnknown = !!binding?.projectId && (!projectsRead || !project || !(binding.worktreeId ? slotsRead.isSuccess : overview.isSuccess));
  const bindingBlocked = !!recoveryId && (!draft.pendingCommand || !sameTarget(thread) || !sameTarget(snapshot?.thread) || slotInvalid || slotUnknown);
  const inherited = snapshot && branchDefaults(snapshot);
  const settings = useThreadSettings();
  const rememberedMode = useDraftStore(state => state.lastRuntimeMode);
  const defaultBaseSelection = localDraft && !settings ? undefined : selectDefaultModel(providers, settings, binding?.projectId);
  const defaultBaseMode = (binding?.projectId && settings?.projectOverrides[binding.projectId]?.defaultRuntimeMode) || settings?.defaultRuntimeMode || rememberedMode;
  const presetBaseline = (localDraft ?? draft).presetBaseline;
  const hasPresetBaseline = localDraft ? Boolean(localDraft.mainPresetId) : presetBaseline !== undefined;
  const baselineSelection = presetBaseline !== undefined ? presetBaseline?.selection
    : localDraft ? defaultBaseSelection : lastRun?.firstContext?.selection ?? inherited?.selection ?? defaultBaseSelection;
  const historyPreviousMode = lastContextRun?.firstContext?.policy.runtimeMode ?? inherited?.policy.runtimeMode;
  const previousMode = lastContextRun?.continuationRuntimeMode ?? historyPreviousMode;
  const baselineMode = localDraft || presetBaseline !== undefined ? presetBaseline?.runtimeMode ?? defaultBaseMode
    : previousMode ?? defaultBaseMode;
  const frozen = localDraft ? (localDraft.editedSinceSend ? undefined : localDraft.pending) : draft.editedSinceSend ? undefined : draft.pendingCommand;
  const legacyBlocked = !frozen && Boolean((localDraft ?? draft).legacyPermission);
  const continuationBlocked = !localDraft && !frozen && !draft.runtimeMode && lastContextRun?.continuationBlocked === true;
  const reselectionRequired = legacyBlocked || continuationBlocked;
  const rawSelection = frozen?.selection ?? (localDraft ?? draft).selection ?? baselineSelection;
  const currentProvider = providers.find(provider => provider.instanceId === rawSelection?.instanceId);
  const supported = currentProvider?.supportedRuntimeModes ?? [];
  const allowed = allowedRuntimeModes(supported, slot?.readonly ? "read-only" : undefined);
  const threadMode = draft.runtimeMode ?? (presetBaseline !== undefined ? baselineMode : previousMode ?? rememberedMode);
  const mode = frozen ? frozen.policy?.runtimeMode ?? THREAD_RUNTIME_MODE : slot?.readonly ? "read-only"
    : localDraft ? localDraft.runtimeMode ?? presetBaseline?.runtimeMode ?? defaultBaseMode : threadMode;
  // A promoted summary admits this thread, but carries no execution policy yet.
  const awaitingThread = !localDraft && (!snapshot || stream.seeded);
  const policyFailed = currentReview?.phase === "failed" || (!localDraft && error) || (binding?.worktreeId && slotsRead.isError);
  const policyPending = currentReview?.phase === "checking" || (localDraft && !settings && !frozen) || awaitingThread || (binding?.worktreeId && !slotsRead.isSuccess);
  const policyState = policyFailed ? "failed" as const : policyPending ? "pending" as const : undefined;
  const modeAllowed = allowed.includes(mode);
  const currentModel = currentProvider && readyModels(currentProvider).find(model => model.slug === rawSelection?.model);
  const selection = rawSelection && resolveOptions(rawSelection, currentModel);
  const staleOptions = !!currentModel && unsupportedOptions(selection, currentModel).length > 0;
  const sending = localDraft ? localDraft.phase === "promoting" : pending === "send" || pending === "queue";
  const currentThreadRef = useRef(id);
  const currentRunRef = useRef(runId);
  useLayoutEffect(() => {
    currentThreadRef.current = id;
    currentRunRef.current = runId;
  }, [id, runId]);
  function isStopping(run: Run) {
    if (run.status !== "running") return false;
    const match = id && stopRequest?.threadId === id && stopRequest.runId === run.id ? stopRequest : undefined;
    if (match) return match.phase === "waiting";
    return isAttemptCancelPending(snapshot, run.id);
  }
  const running = snapshot?.runs.find(run => run.id === runId);
  const edit = useDraftStore(state => id ? state.edits[id] : undefined);
  const preference = useDraftStore(state => state.followUpBehavior);
  const [localNotice, setNotice] = useState<{ id: string; text: string; recall?: boolean }>();
  const notice = id && resumeState?.status === "blocked" ? { id, text: t(resumeState.reason) } : localNotice;
  const [cooldown, setCooldown] = useState(false);
  const previous = useRef({ id, runId });
  useLayoutEffect(() => {
    const ended = previous.current.id === id && !!previous.current.runId && !runId;
    previous.current = { id, runId };
    setCooldown(ended);
    if (ended) {
      const timer = setTimeout(() => setCooldown(false), STOP_COOLDOWN_MS);
      return () => clearTimeout(timer);
    }
  }, [id, runId]);
  const starting = !!queuedHead(snapshot) || (runState === "queued" && !!runId && runId === draft.acceptedRun);
  const queued = queuedInputs(snapshot);
  const [checkingBinding, setCheckingBinding] = useState(false);
  const bindingCheck = id && (pending !== "bind" || checkingBinding) ? pendingBinding(id) : undefined;
  const stopDelivery = snapshot?.attempts.findLast(item => item.runId === runId)?.cancellation?.delivery;
  const currentStop = id && runId && stopRequest?.threadId === id && stopRequest.runId === runId ? stopRequest : undefined;
  const stopCheck = id && runId && currentStop?.phase !== "waiting" &&
    (currentStop?.phase === "timeout" || (stopDelivery !== "acknowledged" && stopDelivery !== "pending")) && stopDelivery !== "rejected" &&
    pendingStop(id, runId) ? runId : undefined;
  const queueChecks = snapshot && !pending ? queued.filter(input => pendingQueueAction(snapshot, input)) : [];
  const [review, setReview] = useState<{ owner: string; key: string }>();
  const [confirmQueue, setConfirmQueue] = useState<string>();
  if (!active && (review || confirmQueue)) {
    setReview(undefined);
    setConfirmQueue(undefined);
  }
  const staleEdit = !!edit && !!snapshot && !queued.some(item => item.id === edit.inputId && canReviseQueued(item));
  const failedEdit = !!edit && actionFailure?.target === id && actionFailure?.failure.editInputId === edit.inputId;
  useQueueEditFocus(id, edit?.inputId, !pending && (staleEdit || failedEdit));
  useLayoutEffect(() => {
    if (!id || !edit || !staleEdit || pending) return;
    if (edit.prompt !== edit.originalPrompt || (edit.attachments ?? []).map(ref => ref.id).join(",") !== (edit.originalAttachmentIds ?? []).join(",")) {
      if (draft.prompt || draft.attachments?.length) return;
      updateThreadInput(id, input => ({ ...editInput(input), prompt: edit.prompt, chipDoc: edit.chipDoc, attachments: edit.attachments ?? [] }));
      queueMicrotask(() => setNotice({ id, text: t("editRecovered") }));
    }
    setQueueEdit(id);
  }, [id, edit, staleEdit, pending, draft.prompt, draft.attachments, t]);
  const ctx = running?.firstContext;
  const steerProvider = providers.find(p => p.instanceId === ctx?.selection.instanceId);
  const steerReady = !!ctx && !!steerProvider?.supportsSteer && !!runningRunId(thread) && thread?.queueState !== "paused";
  const mainPresetId = localDraft ? (localDraft.mainPresetId ?? null) : null;
  function setMainPresetId(presetId: string | null, presetSelection?: ModelSelection, presetRuntimeMode?: typeof mode) {
    if (!localDraft) return;
    editDraft(localDraft.id, {
      mainPresetId: presetId,
      presetBaseline: presetId && presetSelection
        ? { selection: presetSelection, ...(presetRuntimeMode !== undefined && { runtimeMode: presetRuntimeMode }) }
        : undefined,
      selection: presetSelection,
      runtimeMode: presetRuntimeMode ?? defaultBaseMode,
    });
  }
  const emptyCrewMix: CrewMixSelection = { baseCrewId: null, selectedPresetIds: [] };
  const crewMix = edit ? emptyCrewMix : ((localDraft ?? draft).crewMix ?? emptyCrewMix);
  function setCrewMix(next: CrewMixSelection) {
    if (localDraft) editDraft(localDraft.id, { crewMix: next });
    else if (id && !edit) updateThreadInput(id, input => ({ ...editInput(input), crewMix: next }));
  }
  function undoOverride(presetSelection?: ModelSelection, presetRuntimeMode?: typeof mode) {
    if (localDraft) {
      editDraft(localDraft.id, {
        selection: presetSelection,
        runtimeMode: presetRuntimeMode ?? defaultBaseMode,
      });
    } else if (id) {
      updateThreadInput(id, input => {
        const next = { ...editInput(input, true), selection: undefined, runtimeMode: undefined };
        delete next.legacyPermission;
        return next;
      });
    }
  }
  const chipDoc = (edit ?? localDraft ?? draft).chipDoc;
  const prompt = edit?.prompt ?? localDraft?.prompt ?? draft.prompt;
  const attachments = (edit ? edit.attachments : localDraft ? localDraft.attachments : draft.attachments) ?? [];
  function clearDraftFailure() {
    if (failure?.kind === "sendRejected" || failure?.kind === "sendUnconfirmed") setFailure(null);
  }
  function clearCommandFailure(commandId: string) {
    if (failure?.commandId === commandId) setFailure(null);
  }
  function changeAttachments(change: (items: AttachmentRef[]) => AttachmentRef[]) {
    const state = useDraftStore.getState();
    if (draft.pendingCommand && !edit) clearDraftFailure();
    if (id && edit) { const current = state.edits[id]; if (current?.inputId === edit.inputId) setQueueEdit(id, { ...current, attachments: change(current.attachments ?? []) }); }
    else if (localDraft) editDraftInput(localDraft.id, { attachments: change(state.drafts[localDraft.id]?.attachments ?? []) });
    else if (id) updateThreadInput(id, input => ({ ...editInput(input), attachments: change(input.attachments ?? []) }));
  }
  function cancelEdit() { if (id && edit) { for (const ref of attachments) void releaseAttachment(ref.id).catch(() => undefined); setQueueEdit(id); } }
  const hostPending = !!running && running.status === "running" && isAttemptCancelPending(snapshot, running.id);
  const hostUnconfirmed = !!running && running.status === "running" && isAttemptCancelUnconfirmed(snapshot, running.id);
  const activeRunState = runState === "running" || runState === "queued";
  const stopTimedOut = !!id && !!runId && activeRunState && (
    currentStop?.phase === "timeout" ||
    (currentStop?.phase !== "waiting" && hostUnconfirmed && !hostPending)
  );
  const stopping = !!runId && activeRunState && (
    currentStop?.phase === "waiting" ||
    (currentStop?.phase !== "timeout" && hostPending)
  );
  const activeStopAttempt = currentStop?.phase === "waiting" ? currentStop.attempt : null;
  const stopTimerKey = currentStop?.phase === "waiting"
    ? `req:${currentStop.threadId}:${currentStop.runId}:${currentStop.attempt}`
    : !currentStop && hostPending && id && runId
      ? `host:${id}:${runId}`
      : undefined;
  useEffect(() => {
    if (!stopTimerKey || !id || !runId) return;
    const targetThreadId = id;
    const targetRunId = runId;
    const timerAttempt = activeStopAttempt ?? stopAttemptRef.current;
    const timer = setTimeout(() => {
      if (currentThreadRef.current !== targetThreadId || currentRunRef.current !== targetRunId || stopAttemptRef.current !== timerAttempt) {
        return;
      }
      setStopRequest(prev => {
        if (prev && prev.threadId === targetThreadId && prev.runId === targetRunId && prev.attempt !== timerAttempt) {
          return prev;
        }
        return { threadId: targetThreadId, runId: targetRunId, attempt: timerAttempt, phase: "timeout" };
      });
      refresh(true);
    }, STOP_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [stopTimerKey, activeStopAttempt, id, runId, refresh]);
  const awaitingDefaults = localDraft && !localDraft.pending && (!settings || (project?.repositoryIdentity && !localDraft.environmentInitialized && !localDraft.isolateInWorktree && !localDraft.binding.worktreeId && (settings.projectOverrides[project.id]?.defaultThreadEnvMode ?? settings.defaultThreadEnvMode) === "worktree"));
  const unsaved = useDraftSaveError(state => state === "unsaved");
  const sendBlocked = !!((localDraft && switching) || bindingCheck || (edit && queueChecks.some(item => item.id === edit.inputId)) || unsaved || awaitingDefaults || sending || pending || settling || staleEdit || requests.length || policyState ||
      slotInvalid || slotUnknown || (!localDraft?.pending && !draft.pendingCommand && (reselectionRequired || !modeAllowed || !currentModel || staleOptions)));
  const held = heldRunId(thread);
  const resume = thread && snapshot && !thread.settledAt && (!activeRun || held)
    ? resumeTarget(snapshot, thread, queued, held ?? null)
    : undefined;
  const resumeKey = resume && JSON.stringify(resume);
  if (confirmQueue && confirmQueue !== JSON.stringify([id, resume])) setConfirmQueue(undefined);
  const cancelHeld = !!held;
  const instructionOnly = resume?.kind === "manual_resume" && !!snapshot && cancelledBeforeStart(snapshot);
  const original = snapshot && thread && originalRunTarget(snapshot, thread, queued);
  const resumeSourceRun = resume && "sourceRunId" in resume ? snapshot?.runs.find(run => run.id === resume.sourceRunId) : undefined;
  const resumeBlocked = Boolean(continuationBlocked || resumeSourceRun?.continuationBlocked);
  const turnResumeControl: TurnResumeControl | undefined =
    snapshot && !error && !stopping && !cooldown && !runState && !pending && !edit && !requests.length && !settling && !resumeBlocked
      ? original ? { sourceRunId: original.sourceRunId, invoke: () => void continueThread(original) }
        : instructionOnly && resume?.kind === "manual_resume" && !recoveryId && !sendBlocked
          ? { sourceRunId: resume.sourceRunId, instructionOnly: true, invoke: () => void continueThread(resume) }
          : undefined
      : undefined;
  const runControl: ComposerRunControl | undefined = stopCheck || stopping || cooldown ? undefined
    : runId && (runState === "running" || starting || stopTimedOut) ? { mode: "stop", target: cancelHeld ? "held:" + runId : runId, cancelHeld, invoke: stop }
    : resume && resumeKey && !runState && !edit && !recoveryId && !sendBlocked && !resumeBlocked && (resume.kind === "paused_queue" || !original)
      ? { mode: "resume", target: resumeKey, invoke: () => void continueThread(),
        ...(resume.kind === "manual_resume" && { manual: instructionOnly ? "instruction" : "run" }) }
      : undefined;
  const citationSupported = snapshot?.citationVersion === CITATION_VERSION;
  const action = (invert: boolean, content: Pick<ComposerSubmission, "prompt" | "chipDoc"> = { prompt, chipDoc }, inputBlocked = false): ComposerPrimaryActionProps => {
    if (stopTimedOut && !stopCheck && !stopping && !cooldown) return { mode: "stop", cancelHeld };
    if (draft.pendingCommand && !edit && !sendBlocked && !inputBlocked && !stopping && !cooldown) {
      const delivery = draft.pendingCommand.deliveryMode;
      return { mode: delivery === "steer" || delivery === "queue" ? delivery : "send" };
    }
    if (stopCheck && !edit && (starting || sendBlocked || inputBlocked || (!content.prompt.trim() && !attachments.length))) return { mode: "blocked" };
    if (starting && !edit && !stopping && !cooldown) return { mode: "stop", cancelHeld };
    const hasSteerBlockingChip = composerChips(content.chipDoc).some(
      chip => chip.kind === "thread" || chip.kind === "preset" || chip.kind === "crew" || chip.kind === "child_thread" || chip.kind === "target",
    );
    const runningMode = running?.continuationRuntimeMode ?? ctx?.policy.runtimeMode;
    return composerAction({
      runState, stopping, cooldown, stopUnconfirmed: stopTimedOut && !stopCheck, prompt: content.prompt, hasAttachments: !!attachments.length,
      hasCitations: docHasCitationBlock(content.chipDoc), preference, editing: !!edit,
      blocked: sendBlocked || inputBlocked,
      steerCompatible: !reselectionRequired && !running?.continuationBlocked && !hasSteerBlockingChip && steerReady && !!ctx && !!selection && executionTargetKey(ctx.selection) === executionTargetKey(selection) && runningMode === mode && ctx.policy.interactionMode === "default",
      pausedQueue: thread?.queueState === "paused" && queued.length > 0,
      interrupted: resume?.kind === "manual_resume" && !instructionOnly && !original, settled: !!thread?.settledAt,
    }, invert);
  };

  const retryTurn = useTurnRetry(selection, mode, {
    blocked: !!(sendBlocked || runState || cooldown || edit || queued.length || draft.pendingCommand || draft.commandId),
    review: (owner, key) => setReview({ owner, key }),
    setBusy: busy => setPending(busy ? "send" : undefined), refresh,
  });

  const reviseHead = useTurnRetry(selection, mode, {
    blocked: !!(sendBlocked || runState || cooldown || draft.pendingCommand || draft.commandId),
    setBusy: busy => setPending(busy ? "queue" : undefined), review: (owner, key) => setReview({ owner, key }), refresh,
  });

  function editQueued(key: string) {
    const item = queued.find(i => i.id === key);
    if (id && item && canReviseQueued(item) && !edit && !queueChecks.includes(item)) {
      if (actionFailure?.target === id && actionFailure.failure.editInputId) setFailure(null);
      setNotice(undefined);
      dismissResume(id);
      setQueueEdit(id, {
        inputId: key,
        prompt: item.prompt,
        chipDoc: queuedDocument(item.prompt, item.references, item.executionMentions, item.promptFragments),
        attachments: [...item.attachments],
        originalAttachmentIds: item.attachments.map(ref => ref.id),
        originalPrompt: item.prompt,
      });
    }
  }

  async function continueThread(target: ResumeTarget | undefined = resume, confirmed = false) {
    if (target?.kind === "paused_queue" && !confirmed) {
      setConfirmQueue(JSON.stringify([id, target]));
      return;
    }
    if (!id || snapshot?.thread.id !== id || pending) return;
    setFailure(null);
    setNotice(undefined);
    if (target) await requestResume(snapshot, target, queued);
    else setNotice({ id, text: t("resumeTargetChanged") });
    refresh(true);
  }

  async function mutate(inputId: string, change: QueueAction) {
    if (!id || snapshot?.thread.id !== id || pending) return;
    if ((change.kind === "edit" || change.kind === "promote_to_steer") &&
      !queued.some(item => item.id === inputId && canReviseQueued(item))) return;
    setFailure(null);
    setNotice(undefined);
    dismissResume(id);
    setPending("queue");
    try {
      const applied = await requestQueueAction(snapshot, inputId, change);
      if (!applied) {
        const original = queued.find(item => item.id === inputId);
        if (original && pendingQueueAction(snapshot, original)) setReview({ owner: id, key: inputId });
        else setNotice({ id, text: t("queueChangeBlocked") });
      }
      if (applied && change.kind === "edit" && useDraftStore.getState().edits[id] === edit) setQueueEdit(id);
    } catch (error) {
      if (change.kind === "edit" && useDraftStore.getState().edits[id] !== edit) return;
      if (isSendRejected(error)) setFailure({
        ...toThreadFailure("queueActionFailed", error),
        ...(change.kind === "edit" && { editInputId: inputId }),
      });
    } finally {
      refresh(true);
      setPending(undefined);
    }
  }

  const bindingScope = useMemo(() => ({ id, draftId }), [id, draftId]);
  const bindingOwner = useRef<typeof bindingScope | undefined>(bindingScope);
  useLayoutEffect(() => {
    bindingOwner.current = bindingScope;
    return () => { bindingOwner.current = undefined; };
  }, [bindingScope]);
  async function reviewWorkspace(updated: ThreadBinding) {
    if (!currentTarget || bindingOwner.current !== bindingScope) return;
    // A new generation must never start from a cached successful execution check.
    const key = crypto.randomUUID();
    setWorkspaceReview({ owner: currentTarget, key, phase: "checking" });
    function finish(phase: "failed" | "ready") {
      setWorkspaceReview(previous => previous?.key === key ? { ...previous, phase } : previous);
    }
    try {
      if (bindingOwner.current !== bindingScope) return finish("failed");
      if (updated.projectId && updated.worktreeId) {
        const query = slotsQuery(updated.projectId);
        await client.cancelQueries({ queryKey: query.queryKey });
        await client.fetchQuery({ ...query, staleTime: 0, retry: false });
      }
      if (id) {
        if (bindingOwner.current !== bindingScope) return finish("failed");
        await stream.checkSnapshot();
        const latest = getView(id)?.snapshot.thread;
        if (!latest || latest.projectId !== updated.projectId || latest.worktreeId !== updated.worktreeId) return finish("failed");
        // A reference can point to this conversation or originate from it.
        const diffs = [{ queryKey: ["turn-diff", id] }, { queryKey: ["inspector-diff", id] }];
        await Promise.all(diffs.map(filter => client.cancelQueries(filter)));
        const [working] = await Promise.all([
          updated.projectId && client.fetchQuery({
            queryKey: ["inspector-diff", id, "working", undefined, updated.projectId, updated.worktreeId],
            queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId: id }, query: { scope: "working" } }, { signal }),
            staleTime: 0, retry: false,
          }),
          client.resetQueries({
            predicate: ({ queryKey: [kind, target, source] }) =>
              kind === "thread-reference" && (target === id || source === id),
          }, { throwOnError: true }),
          ...diffs.map(filter => client.invalidateQueries(filter, { throwOnError: true, cancelRefetch: false })),
        ]);
        if (working && working.kind === "unavailable") return finish("failed");
      }
      finish("ready");
    } catch {
      // The binding was already committed. Retrying this read must never issue another write.
      finish("failed");
    }
  }
  const proofKey = JSON.stringify([currentTarget, binding?.projectId, binding?.worktreeId, selection, mode, recoveryId,
    blockedSlot?.observedAt, lastRun?.id, project?.workspaceRoot]);
  const activeProof = useRef<{ key: string } | null>(null);
  useLayoutEffect(() => {
    activeProof.current = { key: proofKey };
    return () => { activeProof.current = null; };
  }, [proofKey]);
  async function verifyCheckout(cwd: string) {
    const proofOwner = activeProof.current;
    if (!id || !thread || !selection || !project || recoveryId || proofOwner?.key !== proofKey) return;
    try {
      await composerApi.workspace({ cwd, instanceId: selection.instanceId, files: [], references: [], includeSkills: false,
        execution: { selection, policy: { runtimeMode: mode } } }, AbortSignal.timeout(10000));
      const latest = (await threads.snapshot(id, AbortSignal.timeout(10000), false)).thread;
      if (activeProof.current !== proofOwner || latest.id !== id || latest.projectId !== project.id ||
        latest.worktreeId !== thread.worktreeId || latest.archivedAt || latest.readOnly) return;
      if (thread.worktreeId) {
        const fresh = client.getQueryData(slotsQuery(project.id).queryKey)?.find(item => item.id === thread.worktreeId);
        if (!fresh || fresh.checkoutPath !== cwd || !usableSlot(fresh, project)) return;
      } else if (project.workspaceRoot !== cwd) return;
      setBlockedSlot(previous => previous === blockedSlot ? undefined : previous);
      if (prepareFailed) setVerifiedRun(lastRun.id);
      setActionFailure(previous => previous?.target === id && previous.failure.kind === "sendRejected" &&
        previous.failure.code === slotErrorCode ? null : previous);
      await reviewWorkspace(thread);
    } catch {
      // A list result alone proves neither execution permissions nor the current binding.
      return;
    }
  }
  const canIsolate = !localDraft && !!thread?.projectId && !thread.worktreeId && !thread.readOnly && !thread.archivedAt &&
    !slotInvalid && !slotUnknown && !branchReview && !bindingCheck && !recoveryId;
  async function bind(next: ThreadBinding, confirmed = false, isolation?: { baseBranch?: string }, readOnly = false) {
    const { projectId, worktreeId } = next;
    if (localDraft) {
      if (bindingOwner.current !== bindingScope || localDraft.pending || sending) return false;
      editDraft(localDraft.id, { binding: next, ...(confirmed && { environmentInitialized: true, isolateInWorktree: false, isolateBaseBranch: null }), ...(localDraft.binding.projectId !== projectId && {
        preferredCrewId: defaultCrew(settings, projectId),
      }) });
      if (projectId) rememberProject(projectId);
      if (confirmed) await reviewWorkspace(next);
      return true;
    }
    if ((!readOnly && (requests.length || runState || settling)) || pending || error || !thread || !id || thread.id !== id || bindingOwner.current !== bindingScope || thread.readOnly || thread.archivedAt) return false;
    const current = useDraftStore.getState().threadInputs[id];
    if (!readOnly && (current?.pendingCommand || current?.commandId || pendingBinding(id))) return false;
    // An existing binding can only change via confirmed recovery or same-project isolation.
    if (!readOnly && thread.projectId && !confirmed &&
      !(canIsolate && isolation && projectId === thread.projectId)) return false;
    const unchanged = thread.projectId === projectId && thread.worktreeId === worktreeId && !slotInvalid && !confirmed && !isolation;
    setCheckingBinding(readOnly);
    setPending("bind");
    setFailure(null);
    try {
      const expectedBinding = thread.projectId
        ? { projectId: thread.projectId, worktreeId: thread.worktreeId } : generalBinding;
      const result = await requestBinding(id, isolation && projectId
        ? { projectId, worktreeId, isolateWorktree: isolation }
        : { ...next, expectedBinding }, unchanged, readOnly);
      if (bindingOwner.current !== bindingScope) return false;
      if (!result) {
        if (!readOnly && pendingBinding(id)) setReview({ owner: id, key: "binding" });
        refresh(true);
        return false;
      }
      const { updated, isolated, checked } = result;
      if (thread.projectId !== updated.projectId) updateThreadInput(id, input => ({ ...input, preferredCrewId: null }));
      if (updated.projectId) rememberProject(updated.projectId);
      onThreadChange(updated);
      if (isolated && updated.projectId) void client.invalidateQueries({ queryKey: slotsQuery(updated.projectId).queryKey });
      setBlockedSlot(old => old?.id === id ? undefined : old);
      await reviewWorkspace(updated);
      return !checked || (updated.projectId === projectId && updated.worktreeId === worktreeId);
    } catch (error) {
      if (bindingOwner.current !== bindingScope) return false;
      if (readOnly) throw error;
      setFailure(toThreadFailure("bindContext", error));
      if (isolation) refresh(true);
      return false;
    } finally {
      setCheckingBinding(false);
      setPending(undefined);
    }
  }

  function selectSlot(worktreeId: string | null) {
    if (!project) return;
    return bind({ projectId: project.id, worktreeId }, false, canIsolate && worktreeId ? {} : undefined);
  }
  const workspaceBranchControl = canIsolate ? {
    ...branchControl,
    canIsolate: true,
    isolateBaseBranch: settings ? branchControl.isolateBaseBranch : null,
    onSetIsolate: (isolated: boolean, baseBranch?: string) => {
      if (isolated && baseBranch && thread.projectId)
        void bind({ projectId: thread.projectId, worktreeId: null }, false, { baseBranch });
    },
  } : branchControl;

  async function selectProject(projectId: string | null) {
    if (projectId === null) { await bind(generalBinding); return; }
    await bind({ projectId, worktreeId: null });
  }

  async function send(invert: boolean, submission?: ComposerSubmission) {
    if (pending === "bind" || bindingCheck || (edit && queueChecks.some(item => item.id === edit.inputId))) return;
    const frozen = edit ? undefined : localDraft?.pending ?? draft.pendingCommand;
    const operation = action(invert, frozen ? { prompt: frozen.prompt, chipDoc } : submission).mode;
    if (operation === "edit_save" && edit && submission) {
      const original = queued.find(item => item.id === edit.inputId);
      const editHasCitations = Boolean(submission.promptFragments?.some(f => f.kind === "citation"))
        || Boolean(original?.promptFragments?.some(f => f.kind === "citation"));
      if (editHasCitations && !citationSupported && id) {
        setNotice({ id, text: t("citationUnsupportedHost") });
        return;
      }
      if (original && original === queued[0] && original.sourceKind === "user" && original.lastPreflightError &&
        snapshot?.thread.queuePauseReason === "preflight_failed") {
        if (!id || !selection || !reviseHead) return;
        const mentions = extractExecutionMentionRefs(submission.chipDoc);
        return reviseHead(original, setFailure, {
          body: {
            prompt: submission.prompt, attachments, selection, policy: { runtimeMode: mode },
            ...(submission.promptFragments?.length && { promptFragments: submission.promptFragments }),
            ...(mentions.length && { executionMentions: mentions }),
          },
          accepted: () => setQueueEdit(id),
        });
      }
      return mutate(edit.inputId, {
        kind: "edit",
        ...(citationSupported && { citationVersion: CITATION_VERSION }),
        ...(original?.sourceKind === "user" && !original.selection && selection && { selection }),
        prompt: submission.prompt,
        promptFragments: submission.promptFragments ?? [],
        attachments,
      });
    }
    if (slotInvalid || slotUnknown || (operation !== "send" && operation !== "steer" && operation !== "queue")) return;
    const deliveryMode = operation === "send" ? undefined : operation;
    if (localDraft) {
      await promoteDraft(localDraft.id, onPromoted, submission, selection, mode, threadId => getView(threadId)?.snapshot);
      return;
    }
    if (!thread || !id || bindingBlocked) return;
    if (draft.pendingCommand) {
      if (hasLegacyFrozenCommand(useDraftStore.getState().legacyFrozenCommands, "thread_pending_command", id, draft.pendingCommand.commandId)) {
        // Legacy frozen full-access command must have its receipt verified before any replay.
        setUnverified(draft.pendingCommand.commandId);
        return;
      }
      if (pending) return;
      setPending("verify");
      try {
        // FollowUpCommand carries no binding. Never infer its original target from a later read.
        if (originalBinding?.projectId) {
          const projectId = originalBinding.projectId;
          if (originalBinding.worktreeId) {
            const fresh = await client.fetchQuery({ ...slotsQuery(projectId), staleTime: 0, retry: false });
            const originalSlot = fresh.find(item => item.id === originalBinding.worktreeId);
            if (!project || project.status !== "active" || !originalSlot || !usableSlot(originalSlot, project)) {
              setUnverified(draft.pendingCommand.commandId);
              return;
            }
          } else {
            await client.fetchQuery({ ...apiQuery.projects.gitOverview.queryOptions({ input: { params: { projectId } } }), staleTime: 0, retry: false });
          }
        }
        const latest = await threads.snapshot(id, AbortSignal.timeout(10000), false);
        if (!sameTarget(latest.thread) || latest.thread.archivedAt || latest.thread.readOnly ||
            !sameTarget(getView(id)?.snapshot.thread) ||
            useDraftStore.getState().threadInputs[id]?.pendingCommand?.commandId !== draft.pendingCommand.commandId) {
          setUnverified(draft.pendingCommand.commandId);
          refresh(true);
          return;
        }
        setUnverified(undefined);
      } catch {
        setUnverified(draft.pendingCommand.commandId);
        return;
      } finally {
        setPending(undefined);
      }
    }
    const existingId = draft.pendingCommand?.commandId;
    const commandId = existingId ?? crypto.randomUUID();
    return withSendClick(id, commandId, !!existingId, async click => {
      const mentionDoc = draft.pendingCommand ? originalDoc(draft) : submission?.chipDoc;
      const executionMentions = extractExecutionMentionRefs(mentionDoc);
      const chipLabels = new Map(composerChips(mentionDoc)
        .filter(chip => chip.kind && chip.value)
        .map(chip => [`${chip.kind}:${chip.value}`, String(chip.label ?? "")]));
      const optimisticMentions = executionMentions.map(ref => {
        if (ref.kind === "preset") return { kind: "preset" as const, presetId: ref.presetId, label: chipLabels.get(`preset:${ref.presetId}`) ?? ref.presetId };
        if (ref.kind === "crew") return { kind: "crew" as const, crewId: ref.crewId, label: chipLabels.get(`crew:${ref.crewId}`) ?? ref.crewId };
        if (ref.kind === "target") {
          const key = executionTargetKey(ref.target);
          return { kind: "target" as const, target: ref.target, label: chipLabels.get(`target:${key}`) ?? `${ref.target.instanceId} / ${ref.target.model}` };
        }
        return { kind: "child_thread" as const, childThreadId: ref.childThreadId, label: chipLabels.get(`child_thread:${ref.childThreadId}`) ?? ref.childThreadId };
      });
      const command = draft.pendingCommand ?? (selection && submission && {
        commandId, prompt: submission.prompt, selection, policy: { runtimeMode: mode },
        ...(deliveryMode && { deliveryMode }), attachments,
        ...(submission.promptFragments && { promptFragments: submission.promptFragments }),
      });
      if (!command) return;
      if (command.promptFragments?.some(f => f.kind === "citation") && !citationSupported) {
        setNotice({ id, text: t("citationUnsupportedHost") });
        return;
      }
      const message = {
        ...optimisticMessage(command.commandId, command.prompt),
        previousRunId: lastRun?.id ?? null,
        attachments: command.attachments,
        ...(command.promptFragments?.length && { promptFragments: command.promptFragments }),
        ...(optimisticMentions.length > 0 && { executionMentions: optimisticMentions }),
      };
      if (!saveBeforeSend(() => updateThreadInput(id, input => ({ ...input,
        ...(!existingId && { ...startNextDraft(input, command), selection: input.presetBaseline ? undefined : command.selection }), pendingCommand: command,
        pendingBinding: { projectId: thread.projectId, worktreeId: thread.worktreeId },
        ...(!command.deliveryMode && { pendingMessage: message }) })))) return;
      setPending("send");
      beginInFlightSend(id);
      setFailure(null);
      try {
        const result = await threads.send(id, command, undefined, click);
        if (useDraftStore.getState().threadInputs[id]?.pendingCommand?.commandId !== command.commandId) return;
        if (result.kind === "accepted") {
          setNotice(undefined);
          dismissResume(id);
          const { runId } = result.receipt;
          const entrance = entries.get("user:" + command.commandId);
          if (runId && entrance) entries.set("user:" + runId, entrance);
          const latest = getView(id);
          commitAcceptedSend(id, { commandId: command.commandId, inputId: result.receipt.inputId,
            runId, snapshot: latest?.snapshot, terminalRunId: latest?.settling?.runId, executionMentions: optimisticMentions,
            promptFragments: command.promptFragments });
        } else {
          updateThreadInput(id, input => withoutCommand(recoverSubmission(input, command, true)));
          setFailure({ kind: "sendCommandConflict" });
        }
      } catch (error) {
        if (useDraftStore.getState().threadInputs[id]?.pendingCommand?.commandId !== command.commandId) return;
        // A refused replay cannot disprove acceptance of the earlier request.
        const rejected = !existingId && isSendRejected(error);
        updateThreadInput(id, input => {
          const next = recoverSubmission(input, command, rejected);
          if (rejected) return withoutCommand(next);
          if (next.pendingMessage?.runId === command.commandId) delete next.pendingMessage;
          return next;
        });
        if (error instanceof ApiClientError && error.errorInfo.code === slotErrorCode) {
          setBlockedSlot({ id, projectId: thread.projectId, worktreeId: thread.worktreeId, observedAt: Date.now() });
          if (project) void client.invalidateQueries({ queryKey: thread.worktreeId ? slotsQuery(project.id).queryKey :
            apiQuery.projects.gitOverview.key({ input: { params: { projectId: project.id } } }) });
        }
        setFailure({ ...toThreadFailure(rejected ? "sendRejected" : "sendUnconfirmed", error), commandId });
      } finally {
        endInFlightSend(id);
        refresh(true);
        setPending(undefined);
      }
    });
  }

  // A later delivery fact supersedes the receipt, even if a subsequent read omits the attempt.
  if (runId && currentStop?.phase === "waiting" && snapshot?.thread.id === id) {
    const delivery = snapshot?.attempts.findLast(item => item.runId === runId)?.cancellation?.delivery;
    if (delivery === "rejected" || delivery === "unconfirmed") {
      setStopRequest(undefined);
      if (delivery === "unconfirmed" && id) setReview({ owner: id, key: runId });
      if (!actionFailure || actionFailure.failure.stopRunId === runId) {
        setFailure(delivery === "rejected"
          ? { kind: "stopRejected", code: RUNTIME_ERROR_CODES.CancelRejected, stopRunId: runId }
          : { kind: "stopUnconfirmed", stopRunId: runId });
      }
    }
  }
  useEffect(() => {
    if (!snapshot || snapshot.thread.id !== id) return;
    reconcileStops(snapshot);
  }, [id, snapshot]);
  async function stop() {
    if (!id || !runId || stopping || stopCheck || previous.current.id !== id || previous.current.runId !== runId) return;
    const targetThreadId = id;
    const targetRunId = runId;
    const attempt = ++stopAttemptRef.current;
    const isCurrent = () =>
      currentThreadRef.current === targetThreadId &&
      currentRunRef.current === targetRunId &&
      stopAttemptRef.current === attempt;
    setStopRequest({ threadId: targetThreadId, runId: targetRunId, attempt, phase: "waiting" });
    setFailure(null);
    try {
      const status = await requestStop(targetThreadId, targetRunId);
      if (!isCurrent() || status === "requested") return;
      setStopRequest(undefined);
      if (status === "unknown") setReview({ owner: id, key: runId });
      if (status === "rejected") setFailure({ kind: "stopRejected", code: RUNTIME_ERROR_CODES.CancelRejected, stopRunId: runId });
    } catch (error) {
      if (!isCurrent()) return;
      setStopRequest(undefined);
      if (isSendRejected(error)) setFailure({ ...toThreadFailure("stopRejected", error), stopRunId: runId });
      else setNotice({ id, text: t("operationNotSaved") });
    } finally {
      if (currentThreadRef.current === targetThreadId) refresh(true);
    }
  }

  const isSettled = !!thread && thread.settledAt !== null;
  const settleBlocked = !!(activeRun || runState);
  async function changeLifecycle() {
    if (!id) return;
    if (thread?.archivedAt) {
      const restored = await actions.onRestore(id);
      // The thread stream usually applies restoration before the command returns.
      if (restored && getView(id)?.snapshot.thread.archivedAt) refresh(true);
      return;
    }
    await (isSettled ? onUnsettle(id) : onSettle(id));
    refresh(true);
  }

  const contextDisabled = localDraft ? !!localDraft.pending : !!bindingCheck || !!recoveryId || !!requests.length || !thread || awaitingThread || !!error || !!runState || !!pending || settling;
  const onNativeEdit = !edit && (localDraft?.pending || draft.pendingCommand) ? () => {
    const state = useDraftStore.getState();
    if (localDraft?.pending && state.drafts[localDraft.id]?.pending === localDraft.pending) {
      if (state.drafts[localDraft.id]?.editedSinceSend !== true) editDraftInput(localDraft.id, {});
    } else if (id && draft.pendingCommand && state.threadInputs[id]?.pendingCommand === draft.pendingCommand) {
      if (state.threadInputs[id]?.editedSinceSend !== true) updateThreadInput(id, editInput);
      clearDraftFailure();
    }
  } : undefined;
  const [editingSelection, setEditingSelection] = useState(false);
  function setPrompt(prompt: string, chipDoc?: JSONContent) {
    if (!editingSelection) setEditingSelection(true);
    if (failure?.params?.referenceId) setFailure(null);
    else if (draft.pendingCommand && !edit) clearDraftFailure();
    if (id && edit) setQueueEdit(id, { ...edit, prompt, chipDoc });
    else if (localDraft) {
      // The team dialog commits the selection before replacing the chips in the same event.
      const currentMix = useDraftStore.getState().drafts[localDraft.id]?.crewMix;
      const nextCrewMix = currentMix ? syncCrewMixWithDoc(chipDoc, currentMix) : undefined;
      editDraftInput(localDraft.id, { prompt, chipDoc, ...(nextCrewMix && { crewMix: nextCrewMix }) });
    } else if (id) {
      updateThreadInput(id, input => ({
        ...editInput(input),
        prompt,
        chipDoc,
        ...(input.crewMix && { crewMix: syncCrewMixWithDoc(chipDoc, input.crewMix) }),
      }));
    }
  }
  function setMode(value: typeof mode) {
    if (value === mode && !reselectionRequired) return;
    const permission = { runtimeMode: value };
    if (localDraft) editDraftInput(localDraft.id, permission);
    else {
      if (id && draft.pendingCommand) clearDraftFailure();
      if (id) updateThreadInput(id, input => {
        const next = { ...editInput(input, true), ...permission };
        delete next.legacyPermission;
        return next;
      });
      if (!presetBaseline && !draft.selection && !draft.runtimeMode) setLastRuntimeMode(value);
    }
  }
  const { mutate: refreshOptions, variables: probed, isPending: probing } = useRefreshProviders();
  const optionProbe = useRef<string | undefined>(undefined);
  const instanceId = rawSelection?.instanceId;
  const selectedModel = rawSelection?.model;
  const mayProbeOptions = !!localDraft || editingSelection;
  useEffect(() => {
    const key = JSON.stringify([instanceId, selectedModel]);
    if (optionProbe.current !== key || !currentModel?.optionsPending) optionProbe.current = undefined;
    if (!active || !mayProbeOptions || !instanceId || !selectedModel || !currentModel?.optionsPending || optionProbe.current === key) return;
    // Reading a saved thread never probes the execution provider.
    optionProbe.current = key;
    refreshOptions({ instanceId, model: selectedModel });
  }, [active, mayProbeOptions, instanceId, selectedModel, currentModel, refreshOptions]);
  // The POST can succeed with an error snapshot. Use the refreshed catalog, never the mutation's old model list.
  const retryOptions = active && !probing && typeof probed === "object" &&
    probed.instanceId === instanceId && probed.model === selectedModel &&
    (currentModel?.optionsPending || currentProvider?.status === "error")
    ? () => refreshOptions(probed) : undefined;
  function setSelection(selection: ModelSelection) {
    setEditingSelection(true);
    if (draft.pendingCommand) clearDraftFailure();
    if (!localDraft?.mainPresetId && !presetBaseline) rememberModelOptions(selection);
    if (localDraft) editDraftInput(localDraft.id, { selection });
    else if (id) updateThreadInput(id, input => {
      const next = { ...editInput(input, true), selection };
      delete next.legacyPermission;
      return next;
    });
  }
  const { pendingMessage: draftPendingMessage } = draft;
  // SSE can win the race with the POST. Suppress only the visual echo;
  // never settle a command or choose a cancellation target by prompt.
  const echo = draftPendingMessage && !draftPendingMessage.inputId && lastRun &&
    lastRun.id !== draftPendingMessage.previousRunId && snapshot?.inputs?.some(input =>
      input.id === lastRun.inputId && input.sourceKind === "user" && input.prompt === draftPendingMessage.text &&
      input.attachments.length === draftPendingMessage.attachments?.length &&
      input.attachments.every((file, index) => file.id === draftPendingMessage.attachments?.[index]?.id));
  const localMessage = useMemo(() => id && draftPendingMessage ? { ...draftPendingMessage, threadId: id } : undefined,
    [id, draftPendingMessage]);
  const pendingMessage = echo ? undefined : localMessage;
  const recordedFailure = localDraft ? localDraft.failure : visibleActionFailure(
    actionFailure?.target === currentTarget ? actionFailure?.failure : resumeState?.status === "failed" ? resumeState.failure : undefined,
    snapshot, staleEdit ? undefined : edit?.inputId,
  );
  // Keep the rejection, but do not ask the user to sign in again after recovery.
  const failure: ActionFailure | undefined = recoveredRoot && recordedFailure?.code === slotErrorCode && recordedFailure.kind === "sendRejected"
    ? undefined : recordedFailure?.commandId && recordedFailure.code === RUNTIME_ERROR_CODES.ModelUnavailable && recordedFailure.params?.reason === "unauthenticated" &&
    currentProvider?.auth.status === "authenticated" && currentModel && modeAllowed && !staleOptions
    ? { kind: recordedFailure.kind, commandId: recordedFailure.commandId, params: recordedFailure.params }
    : recordedFailure;
  const rejectedModel = failure?.code === RUNTIME_ERROR_CODES.ModelUnavailable ? failure.commandId
    : lastRun?.status === "failed" && lastRun.error.params?.reason === "unauthenticated" ? lastRun.id : undefined;
  useEffect(() => {
    if (rejectedModel) {
      void client.invalidateQueries({ queryKey: apiQuery.providers.list.key() });
      void client.invalidateQueries({ queryKey: ["composer-target", { instanceId }] });
    }
  }, [client, rejectedModel, instanceId]);
  const composerHint = stopTimedOut && !stopCheck ? t("stopRetryHint")
    : presetBaseline === null && !selection ? t("presetBaselineUnknown")
    : localDraft?.error ?? "";
  const navigationKey = localDraft ? `draft:${localDraft.id}` : snapshot ? `hydrated:${snapshot.thread.id}` : `pending:${id ?? "none"}`;
  const promptHistory = useMemo(() => extractSessionPromptHistory(snapshot), [snapshot]);
  const olderPrompts = id && snapshot?.runsOffset ? async () => {
    try {
      const history = await client.fetchQuery({ queryKey: ["prompt-recall", id, snapshot.throughSeq], gcTime: 0, retry: false,
        queryFn: async ({ signal }) => {
          const source = await checkedHistory(id, signal, threads.snapshot(id, signal, false, null));
          if (source.thread.id !== id) throw new Error("Conversation changed");
          return extractSessionPromptHistory(source);
        } });
      if (bindingOwner.current !== bindingScope) return [];
      setNotice(previous => previous?.id === id && previous.recall ? undefined : previous);
      return history;
    } catch {
      if (bindingOwner.current === bindingScope) setNotice({ id, text: t("recallFailed"), recall: true });
      return [];
    }
  } : undefined;
  const explicitMode = (localDraft ? localDraft.runtimeMode : draft.runtimeMode);
  const permissionMenu = {
    baseline: baselineMode,
    projectDefault: presetBaseline?.runtimeMode === undefined && Boolean(binding?.projectId && settings?.projectOverrides[binding.projectId]?.defaultRuntimeMode),
    explicitSelected: explicitMode !== undefined && explicitMode !== baselineMode,
    effectiveMode: !reselectionRequired && modeAllowed ? mode : undefined,
    reselectionRequired,
    statusNote: reselectionRequired
      ? t("policyLegacyBlocked")
      : lastContextRun?.continuationRuntimeMode &&
          lastContextRun.continuationRuntimeMode !== lastContextRun.firstContext?.policy.runtimeMode
        ? t("policyLegacyConverted")
        : undefined,
    showSameSelectionHint: true,
  };
  return {
    layout: { missing, t, tErr, error, projectsFailed, navigationKey, entries, localDraft, thread, lifecycleTarget, isSettled, settling, pending, settleBlocked, changeLifecycle, project, fallbackProject, contextDisabled, selectProject },
    transcript: { stop, id, onForked, prompt, retryTurn, providers, notices, live: live ?? null, snapshot, isStopping, pendingMessage, requests, requestsReady, refresh, lastContextRun, turnResumeControl },
    composer: { bind, reviewWorkspace, verifyCheckout, workspaceReview: currentReview, overview, branches, slotUnknown, runControl, citationSupported, previousMode: historyPreviousMode, permissionMenu, clearCommandFailure, policyState, retryOptions, recoveryId, bindingBlocked, unverified, sendBlocked, chipDoc, mainPresetId, hasPresetBaseline, setMainPresetId, crewMix, setCrewMix, baselineSelection, baselineMode, undoOverride, selection, branchControl: workspaceBranchControl, selectSlot, slotInvalid, edit, attachments, changeAttachments, projectsRead, binding, projects, slots, slotsRead, providersLoading: providersLoading || !!(localDraft && !settings && !selection), setMode, setSelection, setPrompt, onNativeEdit, promptHistory, olderPrompts, action, cancelEdit, sending, send, failure, composerHint, staleEdit, draft, notice, mode, supported, allowed },
    checks: {
      review: review?.owner === id ? review?.key : undefined, dismiss: () => setReview(undefined),
      branchReview, bindingCheck, stopCheck, queueChecks, checkSnapshot: stream.checkSnapshot,
      checkBinding: () => bind(generalBinding, false, undefined, true),
      confirmQueue: !!confirmQueue && confirmQueue === JSON.stringify([id, resume]),
      closeQueue: () => setConfirmQueue(undefined),
      releaseQueue: () => {
        setConfirmQueue(undefined);
        if (resume?.kind === "paused_queue" && confirmQueue === JSON.stringify([id, resume])) void continueThread(resume, true);
      },
    },
    queue: { resumeState, resumeKey, held, resumeQueue: resume?.kind === "paused_queue" ? () => void continueThread(resume) : undefined, queued, ctx, steerReady, stopping, cooldown, activeRun, mutate, editQueued },
  };
}

export function currentRequests({ snapshot, live }: ReturnType<typeof useThreadStream>, thread: ThreadSummary | undefined) {
  // HTTP requests block sending until the first live snapshot; explicit null retires them.
  const requests = live === undefined ? snapshot?.pendingRequests ?? []
    : live && live.runId === thread?.activeRun?.runId ? live.pendingRequests : [];
  return filterActivePendingRequests(requests, snapshot?.requestReviews, snapshot?.requestDecisions);
}
