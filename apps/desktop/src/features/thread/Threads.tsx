import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { THREAD_RUNTIME_MODE, type ModelSelection, type Run, type ServerProvider, type ThreadSnapshotWithHistory, type ThreadSummary } from "@workloom/contracts";
import { getApiErrorMessage } from "@/api/error-message";
import { ApiClientError } from "@/api/orpc-client";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { projectsQuery, slotsQuery, threads } from "./api";
import { emptyDraft, rememberWorktree, updateDraft, useComposerState, useConversationRead } from "./conversation-state";
import { ConversationStream, Reconciliation } from "./conversation-stream";
import { UnifiedComposer } from "./composer";
import { readyModels, usableSlot } from "./composer-options";

const slotErrorCode = "Runtime:WorktreeUnavailable";
const reselect = "项目或 Worktree 已不可用。请在下方重新选择；草稿会保留。";

function selectDefault(providers: readonly ServerProvider[]): ModelSelection | undefined {
  const ready = providers.filter(provider => readyModels(provider).length);
  const provider = ready.find(provider => provider.driver === "codex") ?? ready[0];
  if (!provider) return;
  const models = readyModels(provider);
  const model = models.find(model => model.isDefault) ?? models[0];
  if (model) return { instanceId: provider.instanceId, model: model.slug };
}

export function Conversation({ id, active, onSnapshot, onThreadChange, onSettle, onUnsettle, settling, onSendAccepted, providers, providersLoading }: {
  id: string;
  active: boolean;
  onSnapshot: (snapshot: ThreadSnapshotWithHistory) => void;
  onThreadChange: (thread: ThreadSummary) => void;
  onSettle: (id: string) => Promise<ThreadSummary | undefined>;
  onUnsettle: (id: string) => Promise<ThreadSummary | undefined>;
  settling: boolean;
  onSendAccepted: () => void;
  providers: readonly ServerProvider[];
  providersLoading: boolean;
}) {
  const client = useQueryClient();
  const { snapshot, error, refresh } = useConversationRead(id, active, onSnapshot);
  const draft = useComposerState(state => state.drafts[id] ?? emptyDraft);
  const lastUsedProjectId = useComposerState(state => state.lastUsedProjectId);
  const [threadUpdate, setThreadUpdate] = useState<ThreadSummary>();
  const [pending, setPending] = useState<"bind" | "send" | "stop">();
  const [requestedStop, setRequestedStop] = useState<string>();
  const [message, setMessage] = useState("");
  const [blockedSlot, setBlockedSlot] = useState<Pick<ThreadSummary, "projectId" | "worktreeId">>();
  const scroll = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const followsTail = useRef(true);

  useLayoutEffect(() => {
    if (active && followsTail.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [active, snapshot]);

  const serverThread = snapshot?.thread;
  const thread = threadUpdate && (!serverThread || threadUpdate.updatedAt > serverThread.updatedAt) ? threadUpdate : serverThread;
  const block = thread?.block;
  const runState = block?.kind === "threadBusy" ? block.status : draft.acceptedRun ? "queued" : undefined;
  const runId = block?.kind === "threadBusy" ? block.runId : undefined;
  const lastRun = snapshot?.runs.at(-1);
  const { data: projects = [], isSuccess: projectsRead } = useQuery(projectsQuery());
  const activeProjects = projects.filter(option => option.status === "active");
  const project = projects.find(option => option.id === thread?.projectId);
  const fallbackProject = activeProjects.find(option => option.id === lastUsedProjectId) ?? activeProjects[0];
  const slotsRead = useQuery({ ...slotsQuery(project?.id ?? ""), enabled: active && !!project, refetchInterval: 3000 });
  const slots = slotsRead.data ?? [];
  const slot = slots.find(option => option.id === thread?.worktreeId);
  const prepareFailed = lastRun?.status === "failed" && lastRun.error.code === slotErrorCode
    && thread?.projectId === lastRun.firstContext?.projectId && thread?.worktreeId === lastRun.firstContext?.worktreeId
    && thread && thread.updatedAt <= lastRun.finishedAt;
  const slotInvalid = !!thread?.projectId && (
    project?.status === "archived" || (projectsRead && !project)
    || !!thread.worktreeId && slotsRead.isSuccess && (!slot || !!project && !usableSlot(slot, project))
    || blockedSlot?.projectId === thread.projectId && blockedSlot?.worktreeId === thread.worktreeId
    || prepareFailed
  );
  const slotUnknown = !!thread?.projectId && (!project || !!thread.worktreeId && !slotsRead.isSuccess);
  const worktreeIssue = slotInvalid ? reselect : slotUnknown && slotsRead.isError
    ? "无法核对 Worktree。请重选，或等待 Host 重新连接。" : "";

  const selection = draft.selection ?? lastRun?.firstContext?.selection ?? selectDefault(providers);
  const currentProvider = providers.find(provider => provider.instanceId === selection?.instanceId);
  const currentModel = currentProvider && readyModels(currentProvider).find(model => model.slug === selection?.model);
  const sending = pending === "send" || !!draft.acceptedRun;
  function isStopping(run: Run) {
    return run.status === "running" &&
      (run.id === runId && pending === "stop" || requestedStop === run.id || !!snapshot?.attempts.some(attempt =>
        attempt.runId === run.id && (attempt.cancellation?.delivery === "pending" || attempt.cancellation?.delivery === "acknowledged")));
  }
  const running = snapshot?.runs.find(run => run.id === runId);
  const canSend = !!thread && !block && !error && !pending && !sending && !settling &&
    !slotInvalid && !slotUnknown && !!currentModel && !!draft.prompt.trim();

  async function bind(projectId: string | null, worktreeId: string | null) {
    if (pending || runState || !thread) return;
    if (thread.projectId === projectId && thread.worktreeId === worktreeId && !slotInvalid) return;
    setPending("bind");
    setMessage("");
    try {
      const updated = await threads.bind(id, { projectId, worktreeId });
      if (projectId) rememberWorktree(projectId, worktreeId);
      setBlockedSlot(undefined);
      setThreadUpdate(updated);
      onThreadChange(updated);
      refresh();
    } catch (error) {
      setMessage(getApiErrorMessage(error, "无法切换上下文"));
    } finally {
      setPending(undefined);
    }
  }

  async function selectProject(projectId: string | null) {
    if (projectId === null) { await bind(null, null); return; }
    const remembered = useComposerState.getState().lastWorktreeByProject[projectId] ?? null;
    await bind(projectId, remembered);
  }

  async function send() {
    if (!canSend || !selection || !thread) return;
    setPending("send");
    setMessage("");
    followsTail.current = true;
    const commandId = draft.commandId ?? crypto.randomUUID();
    updateDraft(id, draft => ({ ...draft, selection, commandId }));
    try {
      const result = await threads.send(id, commandId, draft.prompt, selection);
      if (result.kind === "accepted") {
        updateDraft(id, draft => ({ ...draft, acceptedRun: result.receipt.runId }));
        onSendAccepted();
      } else if (result.kind === "commandConflict") {
        updateDraft(id, ({ selection, prompt }) => ({ prompt, ...(selection && { selection }) }));
        setMessage("这条草稿与已受理的消息不一致，请核对后再发送。");
      } else {
        setMessage(result.kind === "threadBusy" ? "当前运行未结束，草稿已保留。" : "请先核对派发记录，草稿已保留。");
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.errorInfo.code === slotErrorCode) {
        setBlockedSlot({ projectId: thread.projectId, worktreeId: thread.worktreeId });
        if (project) void client.invalidateQueries({ queryKey: slotsQuery(project.id).queryKey });
      } else {
        const rejected = error instanceof ApiClientError && error.status === 409;
        setMessage(getApiErrorMessage(error, rejected ? "发送受阻，草稿已保留" : "发送未确认，草稿已保留"));
      }
    } finally {
      refresh();
      setPending(undefined);
    }
  }

  async function stop() {
    if (!runId || pending || !running || isStopping(running)) return;
    setPending("stop");
    setMessage("");
    try {
      const result = await threads.cancel(id, runId);
      if (result.status === "requested") setRequestedStop(runId);
    } catch (error) {
      setMessage(getApiErrorMessage(error, "无法确认停止"));
    } finally {
      refresh();
      setPending(undefined);
    }
  }

  const isSettled = !!thread && thread.settledAt !== null;
  const settleBlock = block?.kind === "needsReconciliation" ? "核对派发记录后可收尾。" : block || runState ? "运行结束或停止后可收尾。" : "";
  async function changeLifecycle() {
    const updated = await (isSettled ? onUnsettle(id) : onSettle(id));
    if (updated) setThreadUpdate(updated);
    refresh();
  }

  const contextDisabled = !thread || !!error || !!runState || !!pending || settling;
  const setPrompt = (prompt: string) => updateDraft(id, ({ selection, pendingMessage }) => ({
    prompt, ...(selection && { selection }), ...(pendingMessage && { pendingMessage }),
  }));

  return (
    <article className="flex h-full min-h-0 min-w-0 flex-col">
      {thread && (
        <div className="shrink-0 border-b border-hairline px-4 py-1 sm:px-6">
          <div className="mx-auto flex max-w-[760px] flex-wrap items-center justify-end gap-x-2 text-xs text-secondary">
            {isSettled && <span role="note" className="mr-auto">该会话已收尾，发送新消息将自动恢复活跃</span>}
            {!isSettled && settleBlock && <span>{settleBlock}</span>}
            <Button size="xs" disabled={settling || !!pending || !!error || (!isSettled && !!settleBlock)}
              onClick={() => void changeLifecycle()}>
              {isSettled ? "取消收尾" : "收尾会话"}
            </Button>
          </div>
        </div>
      )}
      <div ref={scroll} onScroll={event => {
        const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
        followsTail.current = scrollHeight - clientHeight - scrollTop < 50;
      }} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto flex min-h-full max-w-[760px] flex-col space-y-5 text-[13.5px]/[22px] [overflow-wrap:anywhere]">
          {error && <Banner role="alert" tone="amber">{error}</Banner>}
          {snapshot ? <ConversationStream snapshot={snapshot} projectName={project?.name} fallbackProject={fallbackProject}
            contextDisabled={contextDisabled} onSelectProject={projectId => void selectProject(projectId)}
            onStarterPrompt={text => { setPrompt(text); composerInput.current?.focus(); }}
            isStopping={isStopping}
            pendingMessage={draft.acceptedRun ? { runId: draft.acceptedRun, text: draft.prompt } : draft.pendingMessage} />
            : !error && <p role="status" className="my-auto text-center text-secondary">正在读取对话…</p>}
          {block?.kind === "needsReconciliation" && <Reconciliation key={block.attemptId} id={id} block={block} onReleased={refresh} />}
        </div>
      </div>
      <div className="shrink-0 px-4 pt-1 pb-3.5 sm:px-6">
        <UnifiedComposer inputRef={composerInput} thread={thread} projects={projects} project={project} slots={slots} slotsLoading={slotsRead.isPending}
          onProject={projectId => void selectProject(projectId)} onSlot={worktreeId => { if (project) void bind(project.id, worktreeId); }}
          providers={providers} providersLoading={providersLoading} selection={selection}
          onSelection={selection => updateDraft(id, ({ prompt, pendingMessage }) => ({ prompt, selection, ...(pendingMessage && { pendingMessage }) }))}
          prompt={draft.prompt} onPrompt={setPrompt}
          canSend={canSend} contextDisabled={contextDisabled}
          sending={sending} runState={runState} stopping={!!running && isStopping(running)}
          onCancel={() => void stop()} onSubmit={() => void send()} message={message} worktreeIssue={worktreeIssue}
          readOnly={(running?.firstContext?.policy.runtimeMode ?? THREAD_RUNTIME_MODE) === "read-only"} />
      </div>
    </article>
  );
}
