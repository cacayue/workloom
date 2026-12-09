import { useThreadSettings } from "./thread-settings";
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";
import { releaseAttachment } from "./attachment-client";
import type { AttachmentRef } from "@workloom/contracts";
import { optimisticMessage } from "./thread-reducer";
import { useThreadStream } from "./use-thread-stream";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { THREAD_RUNTIME_MODE, type QueueAction, normalizeModelSelection, allowedRuntimeModes, type Project, type ModelSelection, type Run, type ServerProvider, type ThreadBinding, type ThreadSnapshotWithHistory, type ThreadSummary } from "@workloom/contracts";
import { ApiClientError } from "@/api/orpc-client";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { usePanelNavigationSuppression } from "@/components/ui/motion";
import { slotsQuery, threads } from "./api";
import { setQueueEdit, rememberModelOptions, editDraft, emptyThreadInput, generalBinding, promoteDraft, setLastRuntimeMode, rememberWorktree, updateThreadInput, useDraftStore, type ThreadInput } from "./draft-store";
import { TranscriptReader } from "./transcript-reader";
import { DraftHeroLayout } from "./draft-hero-layout";
import { extractSessionPromptHistory } from "./composer-ergonomics";
import { PendingInstanceSwitchDivider } from "./selection-divider";
import { RuntimeRequestCard } from "./runtime-request-card";
import { useTurnRetry } from "./use-turn-retry";
import { composerAction } from "./composer-action";
import { QueueTray } from "./queue-tray";
import { useWorkspaceBranches } from "./use-workspace-branches";
import { UnifiedComposer } from "./composer";
import { readyModels, selectDefaultModel, toQueueTrayItems, usableSlot } from "./composer-options";
import { ThreadFailureMessage } from "./thread-failure-message";
import { isThreadNotFound, toThreadFailure, type ThreadFailure } from "./thread-failure";

import { useOutlineGutter } from "./progressive-outline-rail";

const slotErrorCode = "Runtime:WorktreeUnavailable";

function withoutCommand(input: ThreadInput) {
  const next = { ...input };
  delete next.commandId;
  return next;
}

export function Conversation({ lifecycleTarget, threadId: id, draftId, initialThread, active, onSnapshot, onThreadChange, onSettle, onUnsettle,
  settling, onPromoted, onForked, projectList, providers, providersLoading, renderReconnectError }: {
  lifecycleTarget: HTMLDivElement | null;
  threadId: string | undefined;
  draftId: string | undefined;
  initialThread: ThreadSummary | undefined;
  active: boolean;
  onSnapshot: (snapshot: ThreadSnapshotWithHistory) => void;
  onThreadChange: (thread: ThreadSummary) => void;
  onSettle: (id: string) => Promise<ThreadSummary | undefined>;
  onUnsettle: (id: string) => Promise<ThreadSummary | undefined>;
  settling: boolean;
  projectList: UseQueryResult<readonly Project[]>;
  onForked?: (thread: ThreadSummary) => void;
  onPromoted: (draftId: string, thread: ThreadSummary) => void;
  providers: readonly ServerProvider[];
  providersLoading: boolean;
  renderReconnectError?: (error: unknown) => ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const { t: tErr } = useTranslation("errors");
  const client = useQueryClient();
  const { snapshot, error, refresh, live, notices } = useThreadStream(id, active, onSnapshot);
  const missing = isThreadNotFound(error?.cause);
  const localDraft = useDraftStore(state => draftId ? state.drafts[draftId] : undefined);
  const draft = useDraftStore(state => id ? state.threadInputs[id] ?? emptyThreadInput : emptyThreadInput);
  const lastUsedProjectId = useDraftStore(state => state.lastUsedProjectId);
  const [threadUpdate, setThreadUpdate] = useState<ThreadSummary>();
  const [pending, setPending] = useState<"bind" | "send" | "stop">();
  const [requestedStop, setRequestedStop] = useState<string>();
  const [actionFailure, setActionFailure] = useState<{ target: string | undefined; failure: ThreadFailure } | null>(null);
  const [blockedSlot, setBlockedSlot] = useState<Pick<ThreadSummary, "projectId" | "worktreeId">>();
  const { paneRef, sideGutter } = useOutlineGutter();
  const currentTarget = id ?? draftId;
  const setFailure = (failure: ThreadFailure | null) =>
    setActionFailure(failure ? { target: currentTarget, failure } : null);

  const serverThread = snapshot?.thread ?? initialThread;
  const thread = threadUpdate && (!serverThread || threadUpdate.updatedAt > serverThread.updatedAt) ? threadUpdate : serverThread;
  const binding = localDraft?.binding ?? thread;
  const requests = live?.pendingRequests ?? (snapshot?.thread.id === id ? snapshot?.pendingRequests ?? [] : []);
  const activeRun = thread?.activeRun;
  const runState = activeRun ? activeRun.status : draft.acceptedRun ? "queued" : undefined;
  const runId = activeRun?.runId;
  const lastRun = snapshot?.runs.at(-1);
  const lastContextRun = snapshot?.runs.findLast(run => run.firstContext !== undefined);
  const { data: projects = [], isSuccess: projectsRead, isError: projectsFailed } = projectList;
  const activeProjects = projects.filter(option => option.status === "active");
  const project = projects.find(option => option.id === binding?.projectId);
  const fallbackProject = activeProjects.find(option => option.id === lastUsedProjectId) ?? activeProjects[0];
  const { slots: slotsRead, branchControl } = useWorkspaceBranches(project, localDraft, active);
  const slots = slotsRead.data ?? [];
  const slot = slots.find(option => option.id === binding?.worktreeId);
  const prepareFailed = lastRun?.status === "failed" && lastRun.error.code === slotErrorCode
    && thread?.projectId === lastRun.firstContext?.projectId && thread?.worktreeId === lastRun.firstContext?.worktreeId
    && thread && thread.updatedAt <= lastRun.finishedAt;
  const slotInvalid = !!binding?.projectId && (
    project?.status === "archived" || (projectsRead && !project)
    || !!binding.worktreeId && slotsRead.isSuccess && (!slot || !!project && !usableSlot(slot, project))
    || blockedSlot?.projectId === binding.projectId && blockedSlot?.worktreeId === binding.worktreeId
    || prepareFailed
  );
  const slotUnknown = !!binding?.projectId && (!project || !!binding.worktreeId && !slotsRead.isSuccess);
  const worktreeIssue = slotInvalid ? t(localDraft ? "worktreeUnavailable" : "boundWorktreeUnavailable") : slotUnknown && slotsRead.isError
    ? t("worktreeVerifyFailed") : "";

  const origin = snapshot?.systemMarkers?.find(({ marker }) => marker.markerKind === "branchOrigin")?.marker;
  const inherited = origin?.markerKind === "branchOrigin" ? origin : undefined;
  const settings = useThreadSettings();
  const rawSelection = localDraft?.pending?.selection ?? localDraft?.selection ?? draft.selection
    ?? lastRun?.firstContext?.selection ?? inherited?.selection ?? selectDefaultModel(providers, settings, binding?.projectId);
  const currentProvider = providers.find(provider => provider.instanceId === rawSelection?.instanceId);
  const rememberedMode = useDraftStore(state => state.lastRuntimeMode);
  const supported = currentProvider?.supportedRuntimeModes ?? [];
  const allowed = allowedRuntimeModes(supported, slot?.readonly ? "read-only" : undefined);
  const mode = localDraft?.pending ? localDraft.pending.policy?.runtimeMode ?? THREAD_RUNTIME_MODE : slot?.readonly ? "read-only" : (!localDraft && lastContextRun?.firstContext?.policy.runtimeMode) || inherited?.policy.runtimeMode || (localDraft ? localDraft.runtimeMode || (binding?.projectId && settings?.projectOverrides[binding.projectId]?.defaultRuntimeMode) || settings?.defaultRuntimeMode : undefined) || rememberedMode;
  const modeAllowed = allowed.includes(mode);
  const currentModel = currentProvider && readyModels(currentProvider).find(model => model.slug === rawSelection?.model);
  const selection = rawSelection && normalizeModelSelection(rawSelection, currentModel);
  const sending = localDraft ? localDraft.phase === "promoting" : pending === "send";
  function isStopping(run: Run) {
    return run.status === "running" &&
      (run.id === runId && pending === "stop" || requestedStop === run.id || !!snapshot?.attempts.some(attempt =>
        attempt.runId === run.id && (attempt.cancellation?.delivery === "pending" || attempt.cancellation?.delivery === "acknowledged")));
  }
  const running = snapshot?.runs.find(run => run.id === runId);
  const edit = useDraftStore(state => id ? state.edits[id] : undefined);
  const preference = useDraftStore(state => state.followUpBehavior);
  const [notice, setNotice] = useState<{ id: string; text: string }>();
  const [cooldown, setCooldown] = useState(false);
  const previous = useRef({ id, runId });
  useLayoutEffect(() => {
    const ended = previous.current.id === id && !!previous.current.runId && !runId;
    previous.current = { id, runId };
    setCooldown(ended);
    if (ended) {
      const timer = setTimeout(() => setCooldown(false), 500);
      return () => clearTimeout(timer);
    }
  }, [id, runId]);
  const inputs = snapshot?.inputs;
  const queued = (inputs ?? []).filter(item => item.status === "queued").sort((a,b) => a.position - b.position);
  const staleEdit = !!edit && !!snapshot && !queued.some(item => item.id === edit.inputId);
  useLayoutEffect(() => {
    if (!id || !edit || !staleEdit || pending) return;
    if (edit.prompt !== edit.originalPrompt || (edit.attachments ?? []).map(ref => ref.id).join(",") !== (edit.originalAttachmentIds ?? []).join(",")) {
      if (draft.prompt || draft.attachments?.length) return;
      updateThreadInput(id, input => ({ ...input, prompt: edit.prompt, attachments: edit.attachments ?? [] }));
      queueMicrotask(() => setNotice({ id, text: t("editRecovered") }));
    }
    setQueueEdit(id);
  }, [id, edit, staleEdit, pending, draft.prompt, draft.attachments, t]);
  const ctx = running?.firstContext;
  const steerProvider = providers.find(p => p.instanceId === ctx?.selection.instanceId);
  const steerReady = !!ctx && !!steerProvider?.supportsSteer && runState === "running";
  const prompt = edit?.prompt ?? localDraft?.prompt ?? draft.prompt;
  const attachments = (edit ? edit.attachments : localDraft ? localDraft.attachments : draft.attachments) ?? [];
  function changeAttachments(change: (items: AttachmentRef[]) => AttachmentRef[]) {
    const state = useDraftStore.getState();
    if (id && edit) { const current = state.edits[id]; if (current?.inputId === edit.inputId) setQueueEdit(id, { ...current, attachments: change(current.attachments ?? []) }); }
    else if (localDraft) editDraft(localDraft.id, { attachments: change(state.drafts[localDraft.id]?.attachments ?? []) });
    else if (id) updateThreadInput(id, input => ({ ...withoutCommand(input), attachments: change(input.attachments ?? []) }));
  }
  function cancelEdit() { if (id && edit) { for (const ref of attachments) void releaseAttachment(ref.id).catch(error => setNotice({ id, text: String(error) })); setQueueEdit(id); } }
  const stopping = !!running && isStopping(running);
  const awaitingDefaults = localDraft && !localDraft.pending && (!settings || (project?.repositoryIdentity && !localDraft.environmentInitialized && !localDraft.isolateInWorktree && !localDraft.binding.worktreeId && (settings.projectOverrides[project.id]?.defaultThreadEnvMode ?? settings.defaultThreadEnvMode) === "worktree"));
  const sendBlocked = !!(awaitingDefaults || sending || pending || settling || staleEdit || requests.length || (!localDraft && (!snapshot || error)) ||
      (!localDraft?.pending && (slotInvalid || slotUnknown || !modeAllowed || !currentModel)));
  const action = (invert: boolean, text = prompt) => composerAction({
    runState, stopping, cooldown, prompt: text, hasAttachments: !!attachments.length, preference, editing: !!edit,
    blocked: sendBlocked,
    steerCompatible: steerReady && ctx?.selection.instanceId === selection?.instanceId && ctx?.policy.runtimeMode === mode && ctx.policy.interactionMode === "default" && thread?.queueState !== "paused",
    pausedQueue: thread?.queueState === "paused" && queued.length > 0,
    interrupted: lastRun?.status === "cancelled" || lastRun?.status === "failed", settled: !!thread?.settledAt,
  }, invert);

  const retryTurn = useTurnRetry(selection, mode, {
    blocked: !!(sendBlocked || runState || cooldown || edit || queued.length || draft.commandId),
    setBusy: busy => setPending(busy ? "send" : undefined), setFailure, refresh,
  });

  async function mutate(inputId?: string, change?: QueueAction) {
    if (!id || pending) return;
    setPending("send");
    setFailure(null);
    setNotice(undefined);
    try {
      if (inputId && change) {
        await threads.queueAction(id, inputId, change);
        if (change.kind === "edit") setQueueEdit(id);
      } else {
        const result = await threads.resumeThread(id, crypto.randomUUID());
        if (result.kind === "blocked" || result.kind === "commandConflict") setNotice({ id, text: t("resumeUnavailable") });
      }
      refresh();
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 409 && error.errorInfo.code === "Runtime:QueueConflict")
        setNotice({ id, text: t("queueChanged") });
      else setFailure(toThreadFailure("sendRejected", error));
    } finally {
      setPending(undefined);
    }
  }

  async function bind(next: ThreadBinding) {
    const { projectId, worktreeId } = next;
    if (localDraft) {
      if (localDraft.pending || sending) return;
      editDraft(localDraft.id, { binding: next });
      if (projectId) rememberWorktree(projectId, worktreeId);
      return;
    }
    if (requests.length || pending || runState || !thread || !id) return;
    if (thread.projectId === projectId && thread.worktreeId === worktreeId && !slotInvalid) return;
    setPending("bind");
    setFailure(null);
    try {
      const updated = await threads.bind(id, next);
      if (projectId) rememberWorktree(projectId, worktreeId);
      setBlockedSlot(undefined);
      setThreadUpdate(updated);
      onThreadChange(updated);
      refresh();
    } catch (error) {
      setFailure(toThreadFailure("bindContext", error));
    } finally {
      setPending(undefined);
    }
  }

  async function selectProject(projectId: string | null) {
    if (projectId === null) { await bind(generalBinding); return; }
    const worktreeId = useDraftStore.getState().lastWorktreeByProject[projectId] ?? null;
    await bind({ projectId, worktreeId });
  }

  async function send(invert: boolean, text = prompt) {
    const operation = action(invert, text).mode;
    if (operation === "stop") return stop();
    if (operation === "resume") return mutate();
    if (operation === "edit_save" && edit) return mutate(edit.inputId, { kind: "edit", prompt: text, attachments });
    if (operation !== "send" && operation !== "steer" && operation !== "queue") return;
    const deliveryMode = operation === "send" ? undefined : operation;
    if (localDraft) {
      await promoteDraft(localDraft.id, onPromoted, selection, mode);
      return;
    }
    if (!selection || !thread || !id) return;
    setPending("send");
    setFailure(null);
    const commandId = draft.commandId ?? crypto.randomUUID();
    updateThreadInput(id, draft => ({ ...draft, selection, commandId, ...(!deliveryMode && { pendingMessage: { ...optimisticMessage(commandId, text), attachments } }) }));
    try {
      const result = await threads.send(id, commandId, text, selection, { runtimeMode: mode }, deliveryMode, attachments);
      if (result.kind === "accepted") {
        const { runId } = result.receipt;
        updateThreadInput(id, ({ pendingMessage: _pending, ...input }) => ({
          ...withoutCommand(input),
          prompt: "", attachments: [],
          ...(!deliveryMode && runId !== null && { acceptedRun: runId, pendingMessage: { ...optimisticMessage(runId, text), attachments } }),
        }));
      } else {
        updateThreadInput(id, withoutCommand);
        setFailure({ kind: "sendCommandConflict" });
      }
    } catch (error) {
      const rejected = error instanceof ApiClientError && error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 408;
      updateThreadInput(id, ({ pendingMessage: _message, ...input }) => (rejected ? withoutCommand(input) : input));
      if (error instanceof ApiClientError && error.errorInfo.code === slotErrorCode) {
        setBlockedSlot({ projectId: thread.projectId, worktreeId: thread.worktreeId });
        if (project) void client.invalidateQueries({ queryKey: slotsQuery(project.id).queryKey });
      } else {
        setFailure(toThreadFailure(rejected ? "sendRejected" : "sendUnconfirmed", error));
      }
    } finally {
      refresh();
      setPending(undefined);
    }
  }

  async function stop() {
    if (!id || !runId || pending || !running || isStopping(running)) return;
    setPending("stop");
    setFailure(null);
    try {
      const result = await threads.cancel(id, runId);
      if (result.status === "requested") setRequestedStop(runId);
    } catch (error) {
      setFailure(toThreadFailure("stopUnconfirmed", error));
    } finally {
      refresh();
      setPending(undefined);
    }
  }

  const isSettled = !!thread && thread.settledAt !== null;
  const settleBlocked = !!(activeRun || runState);
  async function changeLifecycle() {
    if (!id) return;
    const updated = await (isSettled ? onUnsettle(id) : onSettle(id));
    if (updated) setThreadUpdate(updated);
    refresh();
  }

  const contextDisabled = localDraft ? !!localDraft.pending : !!requests.length || !thread || !!error || !!runState || !!pending || settling;
  function setPrompt(prompt: string) {
    if (id && edit) setQueueEdit(id, { ...edit, prompt });
    else if (localDraft) editDraft(localDraft.id, { prompt });
    else if (id) updateThreadInput(id, input => ({ ...withoutCommand(input), prompt }));
  }
  function setSelection(selection: ModelSelection) {
    rememberModelOptions(selection);
    if (localDraft) editDraft(localDraft.id, { selection });
    else if (id) updateThreadInput(id, input => ({ ...withoutCommand(input), selection }));
  }
  const pendingMessage = draft.pendingMessage;
  const failure = localDraft ? localDraft.failure : actionFailure?.target === currentTarget ? actionFailure?.failure : undefined;
  const composerMessage = failure ? <ThreadFailureMessage failure={failure} /> : localDraft?.error || (localDraft?.pending && !sending ? t("draftRetryHint") : "");
  const navigationKey = localDraft ? `draft:${localDraft.id}` : snapshot ? `hydrated:${snapshot.thread.id}` : `pending:${id ?? "none"}`;
  const motionSuppressed = usePanelNavigationSuppression(navigationKey);
  const promptHistory = useMemo(() => extractSessionPromptHistory(snapshot), [snapshot]);
  const olderPrompts = id && snapshot?.runsOffset ? async () => {
    try {
      return await client.fetchQuery({ queryKey: ["prompt-recall", id, snapshot.throughSeq], staleTime: Infinity,
        queryFn: async ({ signal }) => extractSessionPromptHistory(await threads.snapshot(id, signal, false)) });
    } catch { setNotice({ id, text: t("retryHistory") }); return []; }
  } : undefined;
  const banners = (error || projectsFailed) ? (
    <>
      {!!error && <Banner role="alert" tone="amber">{renderReconnectError ? renderReconnectError(error.cause) : tErr("reconnect")}</Banner>}
      {projectsFailed && <Banner role="alert" tone="amber">{t("projectsReadFailed")}</Banner>}
    </>
  ) : null;

  if (missing) return <div className="p-4"><Banner role="alert" tone="amber">{tErr("codeThreadNotFound")}</Banner></div>;
  return (
    <article ref={paneRef} data-motion-suppressed={motionSuppressed ? "true" : undefined} className="flex h-full min-h-0 min-w-0 flex-col">
      {!localDraft && <h1 className="sr-only">{thread?.title ?? t("untitled")}</h1>}
      {thread && lifecycleTarget && createPortal(<Button size="xs" aria-label={t("namedAction", { action: isSettled ? t("unsettle") : t("settle"), title: thread.title })} disabled={settling || !!pending || !!error || (!isSettled && settleBlocked)}
              onClick={() => void changeLifecycle()}>
              {isSettled ? t("unsettle") : t("settle")}
            </Button>, lifecycleTarget)}
      {thread && (isSettled || settleBlocked) && (
        <div className="shrink-0 border-b border-hairline px-4 py-1 sm:px-6">
          <div className="mx-auto flex max-w-[760px] flex-wrap items-center gap-x-2 text-xs text-secondary">
            {isSettled && <span role="note">{t("settledAutoReopen")}</span>}
            {!isSettled && settleBlocked && <span>{t("settleBlocked")}</span>}
          </div>
        </div>
      )}
      <DraftHeroLayout
        active={Boolean(localDraft)}
        banners={banners}
        projectName={project?.name}
        fallbackProject={fallbackProject}
        contextDisabled={contextDisabled}
        onSelectProject={projectId => void selectProject(projectId)}
        onStarterPrompt={text => { setPrompt(text); requestAnimationFrame(() => document.getElementById("message-input")?.focus()); }}
        conversation={
          <TranscriptReader key={id} threadId={id} sideGutter={sideGutter} banners={banners} onForked={onForked}
            onQuote={text => setPrompt([prompt, text.split("\n").map(line => "> " + line).join("\n") + "\n\n"].filter(Boolean).join("\n\n"))}
            onRetry={retryTurn} providers={providers} notices={notices} live={live} snapshot={snapshot} isStopping={isStopping} pendingMessage={pendingMessage} error={error} />
        }
        composerLead={
          <>
            {requests.length > 0 && <div className="mb-2 max-h-[35dvh] space-y-2 overflow-y-auto">
              {id && requests.map(request => <RuntimeRequestCard key={JSON.stringify([id, request.providerSessionId, request.id])} threadId={id} request={request} refresh={refresh} />)}
            </div>}
            <PendingInstanceSwitchDivider providers={providers} from={lastContextRun?.firstContext?.selection} to={selection} />
          </>
        }
        composer={
          <UnifiedComposer branchControl={{ ...branchControl, locked: !!thread && !localDraft && !slotInvalid }} key={edit?.inputId ?? id ?? localDraft?.reservedThreadId ?? localDraft?.id} attachments={attachments} changeAttachments={changeAttachments} projectsRead={projectsRead} thread={binding} projects={projects} project={project} slots={slots} slotsLoading={slotsRead.isPending}
            onProject={projectId => void selectProject(projectId)} onSlot={worktreeId => { if (project) void bind({ projectId: project.id, worktreeId }); }}
            providers={providers} providersLoading={providersLoading} selection={selection}
            onSelection={setSelection} inputLocked={!!localDraft?.pending}
            prompt={prompt} onPrompt={setPrompt}
            historyKey={id ?? localDraft?.reservedThreadId ?? localDraft?.id} promptHistory={promptHistory} olderPrompts={olderPrompts}
            action={action} motionSuppressed={motionSuppressed} tray={thread && <QueueTray items={toQueueTrayItems(queued, ctx, t("queueSteerUnavailable"))} queueState={thread.queueState} queuePauseReason={thread.queuePauseReason} canSteer={steerReady}
              busy={!!pending || stopping || cooldown || !!requests.length} editingInputId={edit?.inputId}
              onResumeQueue={!activeRun && !isSettled ? () => void mutate() : undefined}
              onPromoteToSteer={key => void mutate(key, { kind: "promote_to_steer" })}
              onEdit={key => {
                const item = queued.find(i => i.id === key);
                if (id && item && !edit) { setQueueEdit(id, { inputId: key, prompt: item.prompt, attachments: [...item.attachments], originalAttachmentIds: item.attachments.map(ref => ref.id), originalPrompt: item.prompt }); requestAnimationFrame(() => document.getElementById("message-input")?.focus()); }
              }}
              onCancelEdit={cancelEdit}
              onReorder={(key, position) => void mutate(key, { kind: "reorder", position })}
              onCancel={key => void mutate(key, { kind: "cancel" })} />} contextDisabled={contextDisabled}
            sending={sending} onEscape={cancelEdit} onSubmit={(invert, text) => void send(invert, text)}
            message={composerMessage || (staleEdit && (draft.prompt || draft.attachments?.length) ? t("editOccupied") : notice?.id === id ? notice?.text : "")} worktreeIssue={worktreeIssue}
            mode={mode} supported={supported} allowed={allowed} onMode={value => localDraft ? editDraft(localDraft.id, { runtimeMode: value }) : setLastRuntimeMode(value)} />
        }
      />
    </article>
  );
}
