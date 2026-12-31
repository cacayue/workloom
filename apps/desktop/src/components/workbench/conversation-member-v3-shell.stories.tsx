import { useEffect, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Folder, GitBranch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { QueueTrayItem } from "@/features/thread/queue-tray";
import {
  RuntimeRequestDock,
  RuntimeRequestView,
} from "@/features/thread/runtime-request-card";
import { cn } from "@/lib/cn";
import {
  V3FilePreviewDialog,
  type V3FileOpenRequest,
} from "./conversation-file-preview-v3";
import { projectMemberArtifactsAndRefs } from "./conversation-member-v3-refs";
import {
  MemberFollowUpShellV3,
  MemberProgressDisclosureV3,
} from "./conversation-member-v3-shell";
import { RunDetailsPanelV3 } from "./conversation-run-details-v3";
import {
  ConversationComposerV3,
  ConversationStreamV3,
  ConversationTurnV3,
  QueuedMessagesV3,
  type ConversationTurnV3Data,
} from "./conversation-stream-v3";
import {
  buildFollowUpFixtureData,
  isV3UnsafePath,
  normalizeV3FilePath,
  resolveV3OfflineFile,
  v3ApprovalRequest,
  v3Candidate2Task,
  v3CompletedToolCalls,
  v3KnownFiles,
  v3MixedDeliverables,
  v3MixedMainPlan,
  v3MixedRawRefs,
  v3OpaqueOnlyRefs,
  v3ScreenshotReproMarkdown,
  type V3DeniedFileTarget,
} from "./conversation-stream-v3-fixtures";

type OverlayState = { title: string; body: string } | undefined;

const MEMBER_TITLE = "开发 #807 对话流 V3.1 同构候选";

function useMultiTurnComposer(isMember: boolean, initialDraft = "", initialQueue: QueueTrayItem[] = []) {
  const [draft, setDraft] = useState(initialDraft);
  const [queue, setQueue] = useState<QueueTrayItem[]>(initialQueue);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [extraTurns, setExtraTurns] = useState<ConversationTurnV3Data[]>([]);
  const timersRef = useRef<number[]>([]);
  const seqRef = useRef(1);
  const turnSeqRef = useRef(1);

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current = [];
    };
  }, []);

  const latestExtra = extraTurns.at(-1);
  const isLive = latestExtra?.status === "thinking" || latestExtra?.status === "running";

  function sendNewTurn() {
    const text = draft.trim();
    if (!text) return;
    turnSeqRef.current += 1;
    const turnSeq = turnSeqRef.current;
    const turnId = `c2-follow-${isMember ? "m" : "p"}-${turnSeq}`;
    const data = buildFollowUpFixtureData(turnSeq, text, isMember);

    setExtraTurns((prev) => [
      ...prev,
      {
        id: turnId,
        threadId: isMember ? "member-v31b-807" : "parent-v31b",
        userPrompt: text,
        status: "thinking",
        durationLabel: "已工作 0 秒",
        thinkingText: "正在思考",
        originalInstruction: text,
        hasDetails: true,
      },
    ]);
    setDraft("");

    const t1 = window.setTimeout(() => {
      setExtraTurns((prev) =>
        prev.map((item) =>
          item.id === turnId
            ? {
                ...item,
                status: "running",
                durationLabel: "已工作 1 秒",
                announcement: isMember
                  ? `收到追问「${text}」，正在核对本成员记录。`
                  : `收到「${text}」，正在执行只读核对。`,
                plan: data.plan.map((step, i) => ({
                  ...step,
                  status: i === 0 ? "inProgress" : "pending",
                })),
                currentTool: data.liveTool,
              }
            : item,
        ),
      );
    }, 650);

    const t2 = window.setTimeout(() => {
      setExtraTurns((prev) =>
        prev.map((item) =>
          item.id === turnId
            ? {
                ...item,
                status: "completed",
                durationLabel: "工作了 3 秒",
                announcement: undefined,
                currentTool: undefined,
                plan: data.plan,
                toolCalls: data.completedCalls,
                markdown: data.markdown,
                time: data.time,
                hasDetails: true,
              }
            : item,
        ),
      );
    }, 1850);

    timersRef.current.push(t1, t2);
  }

  function stopLive() {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
    if (!latestExtra || !isLive) return;
    setExtraTurns((prev) =>
      prev.map((item) =>
        item.id === latestExtra.id
          ? {
              ...item,
              status: "stopped",
              durationLabel: item.status === "thinking" ? "1 秒" : "2 秒",
              currentTool: item.currentTool
                ? { ...item.currentTool, status: "declined" }
                : undefined,
              canResume: true,
              hasDetails: true,
            }
          : item,
      ),
    );
  }

  function enqueue() {
    const text = draft.trim();
    if (!text) return;
    seqRef.current += 1;
    setQueue((prev) => [
      ...prev,
      { id: `mq-${seqRef.current}`, prompt: text, sourceKind: "user", position: prev.length },
    ]);
    setDraft("");
  }

  function saveEdit() {
    if (!editingId) return;
    const text = draft.trim();
    if (!text) return;
    setQueue((prev) =>
      prev.map((item) => (item.id === editingId ? { ...item, prompt: text } : item)),
    );
    setEditingId(null);
    setDraft("");
  }

  return {
    draft,
    setDraft,
    queue,
    editingId,
    setEditingId,
    extraTurns,
    isLive,
    sendNewTurn,
    stopLive,
    enqueue,
    saveEdit,
    reorder(id: string, nextIndex: number) {
      setQueue((prev) => {
        const idx = prev.findIndex((item) => item.id === id);
        if (idx < 0 || nextIndex < 0 || nextIndex >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(idx, 1);
        if (!moved) return prev;
        copy.splice(nextIndex, 0, moved);
        return copy.map((item, position) => ({ ...item, position }));
      });
    },
    remove(id: string) {
      setQueue((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) {
        setEditingId(null);
        setDraft("");
      }
    },
  };
}

function createSharedTurnData(overrides?: Partial<ConversationTurnV3Data>): ConversationTurnV3Data {
  return {
    id: "turn-v31b-parity",
    threadId: "member-v31b-807",
    userPrompt: "复核 V3.1 候选 1 的自查结果、风险与预存问题",
    status: "completed",
    durationLabel: "工作了 16 分 2 秒",
    plan: v3MixedMainPlan.map((item) => ({ ...item, status: "completed" as const })),
    toolCalls: v3CompletedToolCalls.slice(0, 3),
    markdown: v3ScreenshotReproMarkdown,
    knownFiles: v3KnownFiles,
    time: "19:00",
    hasDetails: true,
    ...overrides,
  };
}

function MemberOpaqueRefs360View() {
  const [overlay, setOverlay] = useState<OverlayState>();
  const [fileRequest, setFileRequest] = useState<V3FileOpenRequest | null>(null);
  const [detailsTurn, setDetailsTurn] = useState<ConversationTurnV3Data | null>(null);
  const detailsReturnRef = useRef<HTMLButtonElement | null>(null);
  const [paneWidth, setPaneWidth] = useState<360 | 400>(360);
  const state = useMultiTurnComposer(true);

  const projected = projectMemberArtifactsAndRefs({
    task: v3Candidate2Task,
    deliverables: [],
    rawRefs: v3OpaqueOnlyRefs,
    sourceLabel: MEMBER_TITLE,
    isHistorical: false,
  });

  const turn = createSharedTurnData();

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col bg-canvas">
        <nav className="flex shrink-0 items-center justify-center gap-2 border-b border-hairline bg-subtle px-3 py-1.5 text-xs text-secondary">
          <span>成员侧栏宽：</span>
          <Button
            size="xs"
            variant={paneWidth === 360 ? "secondary" : "ghost"}
            onClick={() => setPaneWidth(360)}
          >
            360px
          </Button>
          <Button
            size="xs"
            variant={paneWidth === 400 ? "secondary" : "ghost"}
            onClick={() => setPaneWidth(400)}
          >
            400px
          </Button>
          <span className="ml-2 hidden text-muted min-[520px]:inline">
            全为内部引用 · 无标题/计数/占位 · 无折叠/尾部耗时
          </span>
        </nav>

        <div className="flex min-h-0 flex-1 justify-center overflow-x-auto">
          <div
            data-v31b-member-frame={paneWidth}
            style={{ width: `${paneWidth}px`, maxWidth: "100%" }}
            className="flex h-full min-h-0 min-w-0 shrink-0 flex-col border-x border-hairline"
          >
            <MemberFollowUpShellV3
              memberName={MEMBER_TITLE}
              statusLabel={state.isLive ? "运行中" : "已完成"}
              turn={turn}
              extraTurns={state.extraTurns}
              artifactItems={projected.artifactItems}
              prLinks={projected.prLinks}
              safeRefs={projected.safeRefs}
              rawRefsForDiagnostics={v3OpaqueOnlyRefs}
              opaqueRefCount={projected.opaqueRefCount}
              hasDraft={state.draft.trim().length > 0}
              evidence={<p>开发自测报告与诊断指针已保留在检视面板，不暴露于阅读流。</p>}
              onOpenDetails={(trigger, selectedTurn) => {
                detailsReturnRef.current = trigger ?? null;
                setDetailsTurn(selectedTurn ?? turn);
              }}
              onOpenFile={setFileRequest}
              onInterrupt={() =>
                setOverlay({ title: "停止成员", body: "示意：成员当前已结束。" })
              }
              onCancelMember={() =>
                setOverlay({ title: "取消成员", body: "示意：已取消该成员任务。" })
              }
              queue={
                <QueuedMessagesV3
                  items={state.queue}
                  canSteer={state.isLive}
                  editingInputId={state.editingId}
                  onEdit={(id) => {
                    const found = state.queue.find((q) => q.id === id);
                    if (!found) return;
                    state.setEditingId(id);
                    state.setDraft(found.prompt);
                  }}
                  onCancelEdit={() => {
                    state.setEditingId(null);
                    state.setDraft("");
                  }}
                  onReorder={state.reorder}
                  onCancel={state.remove}
                />
              }
              composer={
                <ConversationComposerV3
                  value={state.draft}
                  onChange={state.setDraft}
                  live={state.isLive}
                  editingQueueId={state.editingId}
                  modelLabel="GPT-6.3-Astra 低"
                  placeholder={`追问 ${MEMBER_TITLE}…`}
                  ariaLabel="追问成员"
                  onSubmit={() => {
                    if (state.editingId) state.saveEdit();
                    else state.sendNewTurn();
                  }}
                  onStop={state.stopLive}
                  onQueue={state.enqueue}
                  onCancelEdit={() => {
                    state.setEditingId(null);
                    state.setDraft("");
                  }}
                />
              }
            />
          </div>
        </div>

        <Dialog
          size="md"
          open={Boolean(detailsTurn)}
          title="运行详情"
          finalFocus={() => detailsReturnRef.current ?? true}
          onOpenChange={(open) => !open && setDetailsTurn(null)}
        >
          {detailsTurn && (
            <RunDetailsPanelV3 turn={detailsTurn} onReturn={() => setDetailsTurn(null)} />
          )}
        </Dialog>

        <V3FilePreviewDialog
          request={fileRequest}
          lookup={fileRequest ? resolveV3OfflineFile(fileRequest.path, fileRequest.threadId) : null}
          onClose={() => setFileRequest(null)}
        />

        <Dialog
          open={Boolean(overlay)}
          title={overlay?.title ?? "提示"}
          onOpenChange={(open) => !open && setOverlay(undefined)}
        >
          <p className="text-sm leading-6 text-secondary">{overlay?.body}</p>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

function MemberMixedArtifactsView() {
  const [overlay, setOverlay] = useState<OverlayState>();
  const [fileRequest, setFileRequest] = useState<V3FileOpenRequest | null>(null);
  const [detailsTurn, setDetailsTurn] = useState<ConversationTurnV3Data | null>(null);
  const detailsReturnRef = useRef<HTMLButtonElement | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [showApproval, setShowApproval] = useState(true);
  const [decisionNote, setDecisionNote] = useState<string>();
  const state = useMultiTurnComposer(true);

  const authScopedPaths = Array.from(
    new Set(
      v3MixedDeliverables
        .filter(
          (entry) =>
            entry.kind === "file" &&
            entry.childThreadId === v3Candidate2Task.childThreadId &&
            !isV3UnsafePath(entry.ref),
        )
        .map((entry) => normalizeV3FilePath(entry.ref)),
    ),
  );
  const deniedTargets: readonly V3DeniedFileTarget[] = unauthorized
    ? authScopedPaths.map((filePath) => ({
        threadId: v3Candidate2Task.childThreadId,
        path: filePath,
        reason: `线程「${v3Candidate2Task.childThreadId}」对 ${filePath} 的模拟授权已失效，无法打开文件内容（离线示意，未连接真实 Host）。`,
      }))
    : [];

  const projected = projectMemberArtifactsAndRefs({
    task: v3Candidate2Task,
    deliverables: v3MixedDeliverables,
    rawRefs: v3MixedRawRefs,
    sourceLabel: MEMBER_TITLE,
    isHistorical: false,
    deniedTargets,
    onOpenArtifact: (item, trigger) =>
      setFileRequest({
        path: item.pathOrRef,
        threadId: item.sourceThreadId,
        trigger,
      }),
  });

  const turn = createSharedTurnData({
    durationLabel: "工作了 4 分 18 秒",
    markdown:
      "已完成混合成果与引用整理：\n\n- 重复登记的 `docs/work/conversation-member-v1.md` 已去重，仅保留一条成果入口；正文与成果共用本线程同一模拟授权状态。\n- 无关引用 `apps/desktop/src/components/workbench/conversation-stream-v3.tsx` 与其他线程不受该文件授权失效影响。\n- 越界路径 `../outside-workspace/report.md` 仍明确标为失败状态，不会被静默吞掉。\n- 内部 UUID、裸运行 ID 与 `file:///` / `sandbox:` 引用不进入阅读流，仅留在检视诊断中。",
    time: "19:08",
  });

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col bg-canvas">
        <nav className="flex shrink-0 flex-wrap items-center justify-center gap-1.5 border-b border-hairline bg-subtle px-3 py-1.5 text-xs">
          <Button
            size="xs"
            variant={unauthorized ? "danger" : "ghost"}
            onClick={() => setUnauthorized((v) => !v)}
          >
            {unauthorized ? "恢复权限" : "模拟权限失效"}
          </Button>
          <Button
            size="xs"
            variant={simulateFailure ? "danger" : "ghost"}
            onClick={() => setSimulateFailure((v) => !v)}
          >
            {simulateFailure ? "清除交付失败" : "模拟发送失败"}
          </Button>
          <Button
            size="xs"
            variant={showApproval ? "secondary" : "ghost"}
            onClick={() => {
              setShowApproval((v) => !v);
              setDecisionNote(undefined);
            }}
          >
            {showApproval ? "隐藏审批示意" : "显示待审批"}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            data-v3-open-other-thread-doc=""
            onClick={(event) =>
              setFileRequest({
                path: "docs/work/conversation-member-v1.md",
                threadId: "parent-v31b",
                trigger: event.currentTarget,
              })
            }
          >
            打开主线程同路径
          </Button>
          {unauthorized && (
            <span className="w-full text-center text-[11px] text-danger">
              失效范围：线程 {v3Candidate2Task.childThreadId} · {authScopedPaths.join("、")}
            </span>
          )}
        </nav>

        <div className="flex min-h-0 flex-1 justify-center">
          <div className="flex h-full min-h-0 w-full max-w-[400px] min-w-0 flex-col border-x border-hairline">
            <MemberFollowUpShellV3
              memberName={MEMBER_TITLE}
              statusLabel={state.isLive ? "运行中" : "待确认"}
              turn={turn}
              extraTurns={state.extraTurns}
              deniedFilePaths={unauthorized ? authScopedPaths : undefined}
              artifactItems={projected.artifactItems}
              prLinks={projected.prLinks}
              safeRefs={projected.safeRefs}
              rawRefsForDiagnostics={v3MixedRawRefs}
              opaqueRefCount={projected.opaqueRefCount}
              hasDraft={state.draft.trim().length > 0}
              sendFailure={
                simulateFailure ? "跟进指令投递失败（示例）：网络已断开，草稿已保留。" : undefined
              }
              followUpReceipt={decisionNote}
              evidence={<p>原始 `result.refs`（共 {v3MixedRawRefs.length} 条）完整保存在上方诊断区。</p>}
              onOpenDetails={(trigger, selectedTurn) => {
                detailsReturnRef.current = trigger ?? null;
                setDetailsTurn(selectedTurn ?? turn);
              }}
              onOpenFile={setFileRequest}
              onOpenRef={(ref) =>
                ref.kind === "file"
                  ? setFileRequest({ path: ref.label, threadId: turn.threadId })
                  : setOverlay({
                      title: "打开安全引用",
                      body: `外链（已校验 http/https）：${ref.href}`,
                    })
              }
              onInterrupt={() => setOverlay({ title: "停止成员", body: "示意：已请求停止。" })}
              onCancelMember={() => setOverlay({ title: "取消成员", body: "示意：已取消。" })}
              pendingDock={
                showApproval && !decisionNote ? (
                  <RuntimeRequestDock pendingApproval>
                    <RuntimeRequestView
                      request={v3ApprovalRequest}
                      source={MEMBER_TITLE}
                      sourceKind="member"
                      onRespond={async (body) => {
                        const allowed =
                          body.kind === "approval" &&
                          body.decision !== "decline" &&
                          body.decision !== "cancel";
                        setDecisionNote(
                          allowed ? "审批已允许一次（保留在本成员会话中）。" : "审批已拒绝，未执行操作。",
                        );
                      }}
                    />
                  </RuntimeRequestDock>
                ) : null
              }
              queue={
                <QueuedMessagesV3
                  items={state.queue}
                  canSteer={state.isLive}
                  onReorder={state.reorder}
                  onCancel={state.remove}
                />
              }
              composer={
                <ConversationComposerV3
                  value={state.draft}
                  onChange={state.setDraft}
                  live={state.isLive}
                  modelLabel="GPT-6.3-Astra 低"
                  placeholder={`追问 ${MEMBER_TITLE}…`}
                  ariaLabel="追问成员"
                  onSubmit={state.sendNewTurn}
                  onStop={state.stopLive}
                  onQueue={state.enqueue}
                />
              }
            />
          </div>
        </div>

        <Dialog
          size="md"
          open={Boolean(detailsTurn)}
          title="运行详情"
          finalFocus={() => detailsReturnRef.current ?? true}
          onOpenChange={(open) => !open && setDetailsTurn(null)}
        >
          {detailsTurn && (
            <RunDetailsPanelV3 turn={detailsTurn} onReturn={() => setDetailsTurn(null)} />
          )}
        </Dialog>

        <V3FilePreviewDialog
          request={fileRequest}
          lookup={
            fileRequest
              ? resolveV3OfflineFile(fileRequest.path, fileRequest.threadId, deniedTargets)
              : null
          }
          onClose={() => setFileRequest(null)}
        />

        <Dialog
          open={Boolean(overlay)}
          title={overlay?.title ?? "详情"}
          onOpenChange={(open) => !open && setOverlay(undefined)}
        >
          <pre className="whitespace-pre-wrap font-sans text-sm leading-6 text-secondary [overflow-wrap:anywhere]">
            {overlay?.body}
          </pre>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

function MainAndMemberParityView() {
  const [paneWidth, setPaneWidth] = useState<360 | 400>(360);
  const [allowForkUndo, setAllowForkUndo] = useState(false);
  const mainState = useMultiTurnComposer(false);
  const memberState = useMultiTurnComposer(true);
  const [fileRequest, setFileRequest] = useState<V3FileOpenRequest | null>(null);
  const [detailsTurn, setDetailsTurn] = useState<ConversationTurnV3Data | null>(null);
  const detailsReturnRef = useRef<HTMLButtonElement | null>(null);
  const [overlay, setOverlay] = useState<OverlayState>();

  const sharedTurn = createSharedTurnData({
    artifacts: [
      {
        id: "parity-artifact-1",
        kind: "report",
        label: "conversation-member-v1.md",
        meta: "本轮说明",
        onOpen: () =>
          setOverlay({
            title: "conversation-member-v1.md",
            body: "主窗口与成员侧栏共享完全相同的字号、节奏、过程入口、成果与操作显隐。",
          }),
      },
    ],
  });

  const projected = projectMemberArtifactsAndRefs({
    task: v3Candidate2Task,
    deliverables: [],
    rawRefs: v3OpaqueOnlyRefs,
    sourceLabel: MEMBER_TITLE,
    isHistorical: false,
  });

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col bg-canvas">
        <nav className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-4 py-1.5 text-xs text-secondary">
          <span className="truncate font-medium text-primary">
            同源对比：主窗口 ↔ {paneWidth}px 成员侧栏
          </span>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant={allowForkUndo ? "secondary" : "ghost"}
              aria-pressed={allowForkUndo}
              onClick={() => setAllowForkUndo((v) => !v)}
            >
              {allowForkUndo ? "能力：含分支/撤销" : "能力：无分支/撤销"}
            </Button>
            <Button
              size="xs"
              variant={paneWidth === 360 ? "secondary" : "ghost"}
              onClick={() => setPaneWidth(360)}
            >
              360px
            </Button>
            <Button
              size="xs"
              variant={paneWidth === 400 ? "secondary" : "ghost"}
              onClick={() => setPaneWidth(400)}
            >
              400px
            </Button>
          </div>
        </nav>

        <div className="flex min-h-0 flex-1 overflow-x-auto">
          <div className="min-h-0 min-w-[360px] flex-1">
            <ConversationStreamV3
              turns={
                <div className="space-y-8">
                  {[sharedTurn, ...mainState.extraTurns].map((turn) => (
                    <ConversationTurnV3
                      key={turn.id}
                      variant="main"
                      turn={{ ...turn, threadId: "parent-v31b" }}
                      onOpenFile={setFileRequest}
                      onOpenDetails={(trigger) => {
                        detailsReturnRef.current = trigger ?? null;
                        setDetailsTurn({ ...turn, threadId: "parent-v31b" });
                      }}
                      onFork={
                        allowForkUndo
                          ? () =>
                              setOverlay({
                                title: "分支（离线示意）",
                                body: `主会话线程 parent-v31b · 轮次 ${turn.id}（同条件模拟能力开启，未写入 Host）。`,
                              })
                          : undefined
                      }
                      onUndo={
                        allowForkUndo
                          ? () =>
                              setOverlay({
                                title: "撤销（离线示意）",
                                body: `主会话线程 parent-v31b · 轮次 ${turn.id}（同条件模拟能力开启，未写入 Host）。`,
                              })
                          : undefined
                      }
                    />
                  ))}
                </div>
              }
              queue={
                <QueuedMessagesV3
                  items={mainState.queue}
                  canSteer={mainState.isLive}
                  onReorder={mainState.reorder}
                  onCancel={mainState.remove}
                />
              }
              composer={
                <ConversationComposerV3
                  value={mainState.draft}
                  onChange={mainState.setDraft}
                  live={mainState.isLive}
                  contextLabel="Workloom 研发组"
                  modelLabel="GPT-6.3-Astra 低"
                  onSubmit={mainState.sendNewTurn}
                  onStop={mainState.stopLive}
                  onQueue={mainState.enqueue}
                />
              }
            />
          </div>

          <div
            data-v31b-parity-member={paneWidth}
            style={{ width: `${paneWidth}px` }}
            className="h-full min-h-0 shrink-0 border-l border-hairline"
          >
            <MemberFollowUpShellV3
              memberName={MEMBER_TITLE}
              statusLabel={memberState.isLive ? "运行中" : "已完成"}
              turn={sharedTurn}
              extraTurns={memberState.extraTurns}
              artifactItems={projected.artifactItems}
              prLinks={projected.prLinks}
              safeRefs={projected.safeRefs}
              rawRefsForDiagnostics={v3OpaqueOnlyRefs}
              opaqueRefCount={projected.opaqueRefCount}
              hasDraft={memberState.draft.trim().length > 0}
              onOpenDetails={(trigger, selectedTurn) => {
                detailsReturnRef.current = trigger ?? null;
                setDetailsTurn(selectedTurn ?? sharedTurn);
              }}
              onOpenFile={setFileRequest}
              onFork={
                allowForkUndo
                  ? (selectedTurn) =>
                      setOverlay({
                        title: "分支（离线示意）",
                        body: `成员线程 ${(selectedTurn ?? sharedTurn).threadId} · 轮次 ${(selectedTurn ?? sharedTurn).id}（同条件模拟能力开启，未写入 Host）。`,
                      })
                  : undefined
              }
              onUndo={
                allowForkUndo
                  ? (selectedTurn) =>
                      setOverlay({
                        title: "撤销（离线示意）",
                        body: `成员线程 ${(selectedTurn ?? sharedTurn).threadId} · 轮次 ${(selectedTurn ?? sharedTurn).id}（同条件模拟能力开启，未写入 Host）。`,
                      })
                  : undefined
              }
              queue={
                <QueuedMessagesV3
                  items={memberState.queue}
                  canSteer={memberState.isLive}
                  onReorder={memberState.reorder}
                  onCancel={memberState.remove}
                />
              }
              composer={
                <ConversationComposerV3
                  value={memberState.draft}
                  onChange={memberState.setDraft}
                  live={memberState.isLive}
                  modelLabel="GPT-6.3-Astra 低"
                  onSubmit={memberState.sendNewTurn}
                  onStop={memberState.stopLive}
                  onQueue={memberState.enqueue}
                />
              }
            />
          </div>
        </div>

        <Dialog
          size="md"
          open={Boolean(detailsTurn)}
          title="运行详情"
          finalFocus={() => detailsReturnRef.current ?? true}
          onOpenChange={(open) => !open && setDetailsTurn(null)}
        >
          {detailsTurn && (
            <RunDetailsPanelV3 turn={detailsTurn} onReturn={() => setDetailsTurn(null)} />
          )}
        </Dialog>

        <V3FilePreviewDialog
          request={fileRequest}
          lookup={fileRequest ? resolveV3OfflineFile(fileRequest.path, fileRequest.threadId) : null}
          onClose={() => setFileRequest(null)}
        />

        <Dialog
          open={Boolean(overlay)}
          title={overlay?.title ?? "详情"}
          onOpenChange={(open) => !open && setOverlay(undefined)}
        >
          <p className="text-sm leading-6 text-secondary">{overlay?.body}</p>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

function MixedMainWithMemberView() {
  const [memberOpen, setMemberOpen] = useState(false);
  const [memberStopped, setMemberStopped] = useState(false);
  const [unreadCount, setUnreadCount] = useState(2);
  const mainState = useMultiTurnComposer(false);
  const memberState = useMultiTurnComposer(true);
  const [fileRequest, setFileRequest] = useState<V3FileOpenRequest | null>(null);
  const [detailsTurn, setDetailsTurn] = useState<ConversationTurnV3Data | null>(null);
  const detailsReturnRef = useRef<HTMLButtonElement | null>(null);
  const [overlay, setOverlay] = useState<OverlayState>();

  const memberProjected = projectMemberArtifactsAndRefs({
    task: v3Candidate2Task,
    deliverables: [],
    rawRefs: v3OpaqueOnlyRefs,
    sourceLabel: "独立验收 #807",
    isHistorical: false,
  });

  const mainTurn: ConversationTurnV3Data = {
    id: "turn-v31b-mixed-main",
    threadId: "parent-v31b",
    userPrompt: "发布候选 1 并安排独立验收",
    status: "completed",
    durationLabel: "工作了 56 秒",
    plan: v3MixedMainPlan,
    traceSummaryNote: "工具记录可查，文件数量尚未确认。",
    toolCalls: v3CompletedToolCalls.slice(0, 2),
    markdown: "**对话流 V3.1 候选 1 已发布。** 文档检查通过，独立验收还在进行。",
    inlineLinks: [
      {
        id: "link-candidate-1",
        label: "查看候选 1",
        onOpen: () =>
          setOverlay({
            title: "查看候选 1",
            body: "静态评审包：conversation-stream-v3-1（已发布，可打开对照）。",
          }),
      },
      {
        id: "link-plan",
        label: "重构计划与验收标准",
        onOpen: () =>
          setOverlay({
            title: "重构计划与验收标准",
            body: "docs/work/conversation-member-v1.md · V3.1 重构计划与候选 2 补验。",
          }),
      },
    ],
    memberProgress: (
      <MemberProgressDisclosureV3
        statusLabel={memberStopped ? "已停止验收" : "独立验收中"}
        unreadCount={memberStopped ? 0 : unreadCount}
        detailSummary="独立验收 #807 V3.1 同构 Story"
        elapsedLabel={memberStopped ? "已停止 · 1 分 27 秒" : "已运行 1 分 27 秒"}
        memberTitle="独立验收 #807 V3.1 同构 Story"
        onOpenMember={() => {
          setMemberOpen(true);
          setUnreadCount(0);
        }}
        onStopMember={
          memberStopped
            ? undefined
            : () => {
                setMemberStopped(true);
                setOverlay({
                  title: "已停止该成员",
                  body: "已停止「独立验收 #807 V3.1 同构 Story」，已有记录保留。",
                });
              }
        }
      />
    ),
    time: "19:01",
    hasDetails: true,
  };

  const memberTurn = createSharedTurnData({
    id: "turn-v31b-mixed-member",
    status: memberStopped ? "stopped" : "running",
    durationLabel: memberStopped ? "1 分 27 秒" : "已工作 1 分 27 秒",
    announcement: memberStopped
      ? undefined
      : "正在逐项核对 360/400px 成员侧栏换行、内部引用隐藏策略及主会话混合态。",
    plan: memberStopped ? undefined : v3MixedMainPlan.slice(0, 2),
    currentTool: memberStopped
      ? undefined
      : {
          attemptId: "attempt-v31b-mixed",
          toolCallId: "call-v31b-mixed-live",
          providerTurnId: "turn-v31b-mixed",
          name: "command",
          status: "running",
          actionKind: "command",
          title: "正在校验 360/400px 成员侧栏换行与溢出 · playwright",
          detail: {
            command: "TMPDIR=/tmp node scripts/verify-member-wrap.mjs",
            inputSummary: "测量宽窄屏成员侧栏宽度与局部滚动容器",
          },
        },
    markdown: memberStopped ? undefined : "已收到 2 条进度更新，正在汇总独立验收截图。",
    originalInstruction: "独立验收 #807 V3.1 同构 Story",
  });

  return (
    <TooltipProvider>
      <div className="flex h-dvh bg-canvas">
        <div
          className={cn(
            "min-h-0 min-w-0 flex-1",
            memberOpen && "hidden min-[900px]:flex min-[900px]:flex-col",
          )}
        >
          <ConversationStreamV3
            header={
              <header className="flex min-h-[46px] shrink-0 items-center gap-2 border-b border-hairline bg-surface px-4 text-[13px] text-secondary">
                <strong className="min-w-0 flex-1 truncate font-semibold text-primary">
                  Workloom　/　候选版本与独立验收
                </strong>
                {memberStopped && <span className="shrink-0 text-xs text-muted">成员已停止</span>}
              </header>
            }
            turns={
              <div className="space-y-8">
                {[mainTurn, ...mainState.extraTurns].map((turn) => (
                  <ConversationTurnV3
                    key={turn.id}
                    variant="main"
                    turn={turn}
                    onOpenFile={setFileRequest}
                    onOpenDetails={(trigger) => {
                      detailsReturnRef.current = trigger ?? null;
                      setDetailsTurn(turn);
                    }}
                  />
                ))}
              </div>
            }
            queue={
              <QueuedMessagesV3
                items={mainState.queue}
                canSteer={mainState.isLive}
                onReorder={mainState.reorder}
                onCancel={mainState.remove}
              />
            }
            composer={
              <ConversationComposerV3
                value={mainState.draft}
                onChange={mainState.setDraft}
                live={mainState.isLive}
                contextLabel="Workloom 研发组"
                modelLabel="GPT-6.3-Astra 低"
                onSubmit={mainState.sendNewTurn}
                onStop={mainState.stopLive}
                onQueue={mainState.enqueue}
                footerMeta={
                  <>
                    <Folder className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>MyAgent</span>
                    <GitBranch className="ml-2 size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">milestone/m1.11</span>
                    <span className="ml-auto shrink-0">候选 2 · mixed.html 对照</span>
                  </>
                }
              />
            }
          />
        </div>

        {memberOpen && (
          <aside className="flex h-full min-h-0 w-full min-w-0 flex-col border-l border-hairline min-[900px]:w-[400px] min-[900px]:shrink-0">
            <MemberFollowUpShellV3
              memberName="独立验收 #807 V3.1 同构 Story"
              statusLabel={memberStopped ? "已停止" : memberState.isLive ? "运行中" : "验收中"}
              turn={memberTurn}
              extraTurns={memberState.extraTurns}
              artifactItems={memberProjected.artifactItems}
              prLinks={memberProjected.prLinks}
              safeRefs={memberProjected.safeRefs}
              rawRefsForDiagnostics={v3OpaqueOnlyRefs}
              opaqueRefCount={memberProjected.opaqueRefCount}
              hasDraft={memberState.draft.trim().length > 0}
              onBack={() => setMemberOpen(false)}
              onInterrupt={memberStopped ? undefined : () => setMemberStopped(true)}
              onOpenDetails={(trigger, selectedTurn) => {
                detailsReturnRef.current = trigger ?? null;
                setDetailsTurn(selectedTurn ?? memberTurn);
              }}
              onOpenFile={setFileRequest}
              queue={
                <QueuedMessagesV3
                  items={memberState.queue}
                  canSteer={!memberStopped || memberState.isLive}
                  onReorder={memberState.reorder}
                  onCancel={memberState.remove}
                />
              }
              composer={
                <ConversationComposerV3
                  value={memberState.draft}
                  onChange={memberState.setDraft}
                  live={memberState.isLive}
                  modelLabel="GPT-6.3-Astra 低"
                  placeholder="追问独立验收进展…"
                  onSubmit={memberState.sendNewTurn}
                  onStop={() => {
                    if (memberState.isLive) memberState.stopLive();
                    else setMemberStopped(true);
                  }}
                  onQueue={memberState.enqueue}
                />
              }
            />
          </aside>
        )}

        <Dialog
          size="md"
          open={Boolean(detailsTurn)}
          title="运行详情"
          finalFocus={() => detailsReturnRef.current ?? true}
          onOpenChange={(open) => !open && setDetailsTurn(null)}
        >
          {detailsTurn && (
            <RunDetailsPanelV3 turn={detailsTurn} onReturn={() => setDetailsTurn(null)} />
          )}
        </Dialog>

        <V3FilePreviewDialog
          request={fileRequest}
          lookup={fileRequest ? resolveV3OfflineFile(fileRequest.path, fileRequest.threadId) : null}
          onClose={() => setFileRequest(null)}
        />

        <Dialog
          open={Boolean(overlay)}
          title={overlay?.title ?? "详情"}
          onOpenChange={(open) => !open && setOverlay(undefined)}
        >
          <p className="text-sm leading-6 text-secondary">{overlay?.body}</p>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

const meta = {
  title: "Workbench/Conversation Stream V3 Candidate 2",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const MemberOpaqueRefs360: Story = {
  name: "成员侧栏 360px 全内部引用",
  render: () => <MemberOpaqueRefs360View />,
};

export const MemberMixedArtifacts: Story = {
  name: "成员混合成果与审批",
  render: () => <MemberMixedArtifactsView />,
};

export const MainAndMemberParity: Story = {
  name: "主窗口与 360/400px 成员同源对比",
  render: () => <MainAndMemberParityView />,
};

export const MixedMainWithMember: Story = {
  name: "主回答结束 · 成员验收中",
  render: () => <MixedMainWithMemberView />,
};
