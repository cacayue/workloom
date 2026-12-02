import { useTranslation } from "react-i18next";
import { threadTitle } from "./thread-index";
import { createPortal } from "react-dom";
import { useThreadStream } from "./use-thread-stream";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { normalizeModelSelection, allowedRuntimeModes, type ModelSelection, type Run, type SessionNotice, type ServerProvider, type ThreadBinding, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory, type ThreadSummary } from "@workloom/contracts";
import { ApiClientError } from "@/api/orpc-client";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { projectsQuery, slotsQuery, threads } from "./api";
import { useConversationRead } from "./conversation-state";
import { restoreModelOptions, rememberModelOptions, draftHasUserContent, editDraft, emptyThreadInput, generalBinding, promoteDraft, setLastRuntimeMode, rememberWorktree, updateThreadInput, useDraftStore } from "./draft-store";
import { ConversationStream, DraftConversation, PendingConversationMessage } from "./conversation-stream";
import { PendingInstanceSwitchDivider } from "./selection-divider";
import { RuntimeRequestCard } from "./runtime-request-card";
import { UnifiedComposer } from "./composer";
import { readyModels, usableSlot } from "./composer-options";
import { ThreadFailureMessage } from "./thread-failure-message";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";

const slotErrorCode = "Runtime:WorktreeUnavailable";

function selectDefault(providers: readonly ServerProvider[]): ModelSelection | undefined {
  const ready = providers.filter(provider => readyModels(provider).length);
  const provider = ready.find(provider => provider.driver === "codex") ?? ready[0];
  if (!provider) return;
  const models = readyModels(provider);
  const model = models.find(model => model.isDefault) ?? models[0];
  if (model) return normalizeModelSelection(restoreModelOptions({ instanceId: provider.instanceId, model: model.slug }), model);
}

function ServerConversation({ providers, notices, live, snapshot, isStopping, pendingMessage, error }: {
  providers: readonly ServerProvider[];
  notices: readonly SessionNotice[];
  live: ThreadLiveSnapshot | null;
  snapshot: ThreadSnapshotWithHistory | undefined;
  isStopping: (run: Run) => boolean;
  pendingMessage: { runId: string; text: string } | undefined;
  error: unknown;
}) {
  const { t } = useTranslation("workbench");
  if (snapshot) return <ConversationStream providers={providers} notices={notices} live={live} snapshot={snapshot} isStopping={isStopping} pendingMessage={pendingMessage} />;
  if (pendingMessage) return <PendingConversationMessage {...pendingMessage} />;
  return !error && <output className="block my-auto text-center text-secondary">{t("loading")}</output>;
}

export function Conversation({ lifecycleTarget, threadId: id, draftId, initialThread, active, onSnapshot, onThreadChange, onSettle, onUnsettle,
  settling, onSendAccepted, onPromoted, onDraftsRemoved, providers, providersLoading, renderReconnectError }: {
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
  onSendAccepted: () => void;
  onPromoted: (draftId: string, thread: ThreadSummary) => void;
  onDraftsRemoved: (ids: readonly string[]) => void;
  providers: readonly ServerProvider[];
  providersLoading: boolean;
  renderReconnectError?: (error: unknown) => ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const { t: tErr } = useTranslation("errors");
  const client = useQueryClient();
  const { snapshot, error, refresh } = useConversationRead(id, active, onSnapshot);
  const { live, notices } = useThreadStream(id, active, refresh);
  const localDraft = useDraftStore(state => draftId ? state.drafts[draftId] : undefined);
  const draft = useDraftStore(state => id ? state.threadInputs[id] ?? emptyThreadInput : emptyThreadInput);
  const lastUsedProjectId = useDraftStore(state => state.lastUsedProjectId);
  const [threadUpdate, setThreadUpdate] = useState<ThreadSummary>();
  const [pending, setPending] = useState<"bind" | "send" | "stop">();
  const [requestedStop, setRequestedStop] = useState<string>();
  const [actionFailure, setActionFailure] = useState<{ target: string | undefined; failure: ThreadFailure } | null>(null);
  const [blockedSlot, setBlockedSlot] = useState<Pick<ThreadSummary, "projectId" | "worktreeId">>();
  const scroll = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const followsTail = useRef(true);
  const currentTarget = id ?? draftId;
  const setFailure = (failure: ThreadFailure | null) =>
    setActionFailure(failure ? { target: currentTarget, failure } : null);

  useLayoutEffect(() => {
    if (active && followsTail.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [active, snapshot, id, live]);

  const serverThread = snapshot?.thread ?? initialThread;
  const thread = threadUpdate && (!serverThread || threadUpdate.updatedAt > serverThread.updatedAt) ? threadUpdate : serverThread;
  const binding = localDraft?.binding ?? thread;
  const requests = live?.pendingRequests ?? (snapshot?.thread.id === id ? snapshot?.pendingRequests ?? [] : []);
  const block = thread?.block;
  const runState = block?.kind === "threadBusy" ? block.status : draft.acceptedRun ? "queued" : undefined;
  const runId = block?.kind === "threadBusy" ? block.runId : undefined;
  const lastRun = snapshot?.runs.at(-1);
  const lastContextRun = snapshot?.runs.findLast(run => run.firstContext !== undefined);
  const { data: projects = [], isSuccess: projectsRead } = useQuery(projectsQuery());
  const activeProjects = projects.filter(option => option.status === "active");
  const project = projects.find(option => option.id === binding?.projectId);
  const fallbackProject = activeProjects.find(option => option.id === lastUsedProjectId) ?? activeProjects[0];
  const slotsRead = useQuery({ ...slotsQuery(project?.id ?? ""), enabled: active && !!project, refetchInterval: 3000 });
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
  const worktreeIssue = slotInvalid ? t("worktreeUnavailable") : slotUnknown && slotsRead.isError
    ? t("worktreeVerifyFailed") : "";

  const rawSelection = localDraft?.pending?.selection ?? localDraft?.selection ?? draft.selection
    ?? lastRun?.firstContext?.selection ?? selectDefault(providers);
  const currentProvider = providers.find(provider => provider.instanceId === rawSelection?.instanceId);
  const rememberedMode = useDraftStore(state => state.lastRuntimeMode);
  const supported = currentProvider?.supportedRuntimeModes ?? [];
  const allowed = allowedRuntimeModes(supported, slot?.readonly ? "read-only" : undefined);
  const mode = localDraft?.pending ? localDraft.pending.policy?.runtimeMode ?? "read-only" : slot?.readonly ? "read-only" : rememberedMode;
  const modeAllowed = allowed.includes(mode);
  const currentModel = currentProvider && readyModels(currentProvider).find(model => model.slug === rawSelection?.model);
  const selection = rawSelection && normalizeModelSelection(rawSelection, currentModel);
  const sending = localDraft ? localDraft.phase === "promoting" : pending === "send" || !!draft.acceptedRun;
  function isStopping(run: Run) {
    return run.status === "running" &&
      (run.id === runId && pending === "stop" || requestedStop === run.id || !!snapshot?.attempts.some(attempt =>
        attempt.runId === run.id && (attempt.cancellation?.delivery === "pending" || attempt.cancellation?.delivery === "acknowledged")));
  }
  const running = snapshot?.runs.find(run => run.id === runId);
  const canSend = localDraft
    ? !sending && draftHasUserContent(localDraft) && (!!localDraft.pending || (!slotInvalid && !slotUnknown && modeAllowed && !!currentModel))
    : !!snapshot && !requests.length && !block && !error && !pending && !sending && !settling &&
      !slotInvalid && !slotUnknown && modeAllowed && !!currentModel && /\S/.test(draft.prompt);

  async function bind(next: ThreadBinding) {
    const { projectId, worktreeId } = next;
    if (localDraft) {
      if (localDraft.pending || sending) return;
      onDraftsRemoved(editDraft(localDraft.id, { binding: next }));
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

  async function send() {
    if (!canSend) return;
    if (localDraft) {
      followsTail.current = true;
      await promoteDraft(localDraft.id, onPromoted, selection, mode);
      return;
    }
    if (!selection || !thread || !id) return;
    setPending("send");
    setFailure(null);
    followsTail.current = true;
    const commandId = draft.commandId ?? crypto.randomUUID();
    updateThreadInput(id, draft => ({ ...draft, selection, commandId }));
    try {
      const result = await threads.send(id, commandId, draft.prompt, selection, { runtimeMode: mode });
      if (result.kind === "accepted") {
        updateThreadInput(id, draft => ({ ...draft, ...(result.receipt.runId ? { acceptedRun: result.receipt.runId } : { prompt: "" }) }));
        onSendAccepted();
      } else if (result.kind === "commandConflict") {
        updateThreadInput(id, ({ selection, prompt }) => ({ prompt, ...(selection && { selection }) }));
        setFailure({ kind: "sendCommandConflict" });
      } else {
        setFailure({ kind: "runInProgress" });
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.errorInfo.code === slotErrorCode) {
        setBlockedSlot({ projectId: thread.projectId, worktreeId: thread.worktreeId });
        if (project) void client.invalidateQueries({ queryKey: slotsQuery(project.id).queryKey });
      } else {
        const rejected = error instanceof ApiClientError && error.status === 409;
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
  const settleBlocked = !!(block || runState);
  async function changeLifecycle() {
    if (!id) return;
    const updated = await (isSettled ? onUnsettle(id) : onSettle(id));
    if (updated) setThreadUpdate(updated);
    refresh();
  }

  const contextDisabled = localDraft ? !!localDraft.pending : !!requests.length || !thread || !!error || !!runState || !!pending || settling;
  function setPrompt(prompt: string) {
    if (localDraft) onDraftsRemoved(editDraft(localDraft.id, { prompt }));
    else if (id) updateThreadInput(id, ({ selection, pendingMessage }) => ({
      prompt, ...(selection && { selection }), ...(pendingMessage && { pendingMessage }),
    }));
  }
  function setSelection(selection: ModelSelection) {
    rememberModelOptions(selection);
    if (localDraft) editDraft(localDraft.id, { selection });
    else if (id) updateThreadInput(id, ({ prompt, pendingMessage }) => ({ prompt, selection, ...(pendingMessage && { pendingMessage }) }));
  }
  const pendingMessage = draft.acceptedRun ? { runId: draft.acceptedRun, text: draft.prompt } : draft.pendingMessage;
  const failure = localDraft ? localDraft.failure : actionFailure?.target === currentTarget ? actionFailure?.failure : undefined;
  const composerMessage = failure ? <ThreadFailureMessage failure={failure} /> : localDraft?.error || (localDraft?.pending && !sending ? t("draftRetryHint") : "");

  return (
    <article className="flex h-full min-h-0 min-w-0 flex-col">
      {!localDraft && <h1 className="sr-only">{threadTitle(thread ?? undefined)}</h1>}
      {thread && lifecycleTarget && createPortal(<Button size="xs" aria-label={t("namedAction", { action: isSettled ? t("unsettle") : t("settle"), title: threadTitle(thread) })} disabled={settling || !!pending || !!error || (!isSettled && settleBlocked)}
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
      <div ref={scroll} onScroll={event => {
        const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
        followsTail.current = scrollHeight - clientHeight - scrollTop < 50;
      }} className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 sm:px-6">
        <div className="mx-auto flex min-h-full max-w-[760px] flex-col space-y-5 pb-6 text-[13.5px]/[22px] [overflow-wrap:anywhere]">
          {!!error && <Banner role="alert" tone="amber">{renderReconnectError ? renderReconnectError(error.cause) : tErr("reconnect")}</Banner>}
          {localDraft ? (
            <DraftConversation projectName={project?.name} fallbackProject={fallbackProject}
              contextDisabled={contextDisabled} onSelectProject={projectId => void selectProject(projectId)}
              onStarterPrompt={text => { setPrompt(text); composerInput.current?.focus(); }} />
          ) : <ServerConversation providers={providers} notices={notices} live={live} snapshot={snapshot} isStopping={isStopping} pendingMessage={pendingMessage} error={error} />}
          {id && requests.map(request => <RuntimeRequestCard key={JSON.stringify([id, request.providerSessionId, request.id])} threadId={id} request={request} refresh={refresh} />)}
        </div>
      </div>
      <div className="shrink-0 px-4 pt-1 pb-3.5 sm:px-6">
        <PendingInstanceSwitchDivider providers={providers} from={lastContextRun?.firstContext?.selection} to={selection} />
        <UnifiedComposer inputRef={composerInput} thread={binding} projects={projects} project={project} slots={slots} slotsLoading={slotsRead.isPending}
          onProject={projectId => void selectProject(projectId)} onSlot={worktreeId => { if (project) void bind({ projectId: project.id, worktreeId }); }}
          providers={providers} providersLoading={providersLoading} selection={selection}
          onSelection={setSelection} inputLocked={!!localDraft?.pending}
          prompt={localDraft?.prompt ?? draft.prompt} onPrompt={setPrompt}
          canSend={canSend} contextDisabled={contextDisabled}
          sending={sending} runState={runState} stopping={!!running && isStopping(running)}
          onCancel={() => void stop()} onSubmit={() => void send()} message={composerMessage} worktreeIssue={worktreeIssue}
          mode={mode} supported={supported} allowed={allowed} onMode={setLastRuntimeMode} />
      </div>
    </article>
  );
}
