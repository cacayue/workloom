import { useEffect, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  ChevronRight,
  Folder,
  GitBranch,
  History,
  Link2,
} from "lucide-react";
import { runtimeRequestDecisionRecordSchema } from "@workloom/contracts";
import { Dialog } from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DecisionReceiptHistory } from "@/features/thread/decision-receipt-history";
import type { DecisionReceiptItem } from "@/features/thread/decision-receipt-lifecycle";
import type { QueueTrayItem } from "@/features/thread/queue-tray";
import {
  RuntimeRequestDock,
  RuntimeRequestView,
} from "@/features/thread/runtime-request-card";
import {
  TurnActionMenu,
  type TurnArtifactItem,
  type TurnMenuItem,
} from "@/features/thread/turn-reading-layout";
import { cn } from "@/lib/cn";
import {
  V3FilePreviewDialog,
  type V3FileOpenRequest,
} from "./conversation-file-preview-v3";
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
  resolveV3OfflineFile,
  v3ApprovalRequest,
  v3CompletedPlan,
  v3CompletedToolCalls,
  v3DecisionHistoryRecord,
  v3FailedPlan,
  v3FailedToolCalls,
  v3FilesPlan,
  v3FilesToolCalls,
  v3InitialQueuedItems,
  v3KnownFiles,
  v3LiveToolCall,
  v3RunningPlan,
  v3StoppedQueuedItems,
  type V3Scenario,
} from "./conversation-stream-v3-fixtures";

const SCENARIO_TABS: ReadonlyArray<{ id: V3Scenario; label: string }> = [
  { id: "thinking", label: "思考" },
  { id: "running", label: "执行" },
  { id: "completed", label: "完成" },
  { id: "files", label: "文件变更" },
  { id: "queued", label: "待发队列" },
  { id: "stopped", label: "已取消" },
  { id: "failed", label: "失败重试" },
  { id: "approval", label: "等待授权" },
  { id: "plain-qa", label: "纯问答" },
  { id: "member", label: "成员追问" },
];

type OverlayState =
  | { title: string; body: string; returnTo?: HTMLButtonElement | null | undefined }
  | undefined;

function initialDraftFor(scenario: V3Scenario): string {
  if (scenario === "stopped") return "我这个";
  if (scenario === "queued") return "再检查是否影响工作副本快照。";
  if (scenario === "failed") return "保留我的新草稿，先重试上一轮";
  return "";
}

function initialQueueFor(scenario: V3Scenario): QueueTrayItem[] {
  if (scenario === "queued") return [...v3InitialQueuedItems];
  if (scenario === "stopped") return [...v3StoppedQueuedItems];
  return [];
}

function V3Review({
  initialScenario = "stopped",
  showSwitcher = false,
}: {
  initialScenario?: V3Scenario;
  showSwitcher?: boolean;
}) {
  const [scenario, setScenario] = useState<V3Scenario>(initialScenario);
  const [draft, setDraft] = useState(() => initialDraftFor(initialScenario));
  const [queue, setQueue] = useState<QueueTrayItem[]>(() => initialQueueFor(initialScenario));
  const [editingQueueId, setEditingQueueId] = useState<string | null>(null);
  const [filesExpanded, setFilesExpanded] = useState(false);
  const [cancelElapsed, setCancelElapsed] = useState("4 秒");
  const [resumeBanner, setResumeBanner] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<OverlayState>();
  const [fileRequest, setFileRequest] = useState<V3FileOpenRequest | null>(null);
  const [detailsTurnId, setDetailsTurnId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [extraTurns, setExtraTurns] = useState<ConversationTurnV3Data[]>([]);
  const [liveOverride, setLiveOverride] = useState<{
    status: "stopped" | "running";
    cancelTime?: string;
  } | null>(null);
  const [decisionStatus, setDecisionStatus] = useState<
    { outcome: "allowed" | "declined"; text: string } | undefined
  >();
  const [receipts, setReceipts] = useState<DecisionReceiptItem[]>(() => [
    {
      key: `parent:${v3DecisionHistoryRecord.attemptId}:${v3DecisionHistoryRecord.requestId}`,
      requestId: v3DecisionHistoryRecord.requestId,
      sourceLabel: "主会话",
      sourceKind: "main",
      outcome: v3DecisionHistoryRecord.outcome,
      promptSummary: v3DecisionHistoryRecord.promptSummary,
    },
  ]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const detailsReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const seqRef = useRef(10);
  const turnSeqRef = useRef(1);

  const isMember = scenario === "member";

  function clearProgressionTimers() {
    for (const timer of timersRef.current) {
      window.clearTimeout(timer);
    }
    timersRef.current = [];
  }

  useEffect(() => clearProgressionTimers, []);

  function showInfo(title: string, body: string, trigger?: HTMLButtonElement | null) {
    setOverlay({ title, body, returnTo: trigger ?? null });
  }

  function openTurnDetails(turnId: string, trigger?: HTMLButtonElement | null) {
    detailsReturnFocusRef.current = trigger ?? null;
    setDetailsTurnId(turnId);
  }

  function selectScenario(next: V3Scenario) {
    clearProgressionTimers();
    setScenario(next);
    setDraft(initialDraftFor(next));
    setQueue(initialQueueFor(next));
    setEditingQueueId(null);
    setFilesExpanded(false);
    setCancelElapsed("4 秒");
    setResumeBanner(null);
    setExtraTurns([]);
    setLiveOverride(null);
    setDetailsTurnId(null);
    setDecisionStatus(undefined);
  }

  const extraMoreActions: readonly TurnMenuItem[] = [
    {
      id: "copy-link",
      label: "复制消息链接",
      icon: <Link2 className="size-3.5 text-secondary" aria-hidden="true" />,
      onSelect: (trigger) => showInfo("复制消息链接", "仅示意，不写入真实剪贴板。", trigger),
    },
  ];

  const fileArtifacts: readonly TurnArtifactItem[] = [
    {
      id: "artifact-files-changed",
      kind: "diff",
      label: "3 个文件",
      actionLabel: "查看差异",
      dataFileLink: true,
      toggle: (
        <button
          type="button"
          aria-expanded={filesExpanded}
          onClick={() => setFilesExpanded((prev) => !prev)}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md text-sm font-medium text-sage transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
        >
          <span>3 个文件</span>
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 transition-transform motion-reduce:transition-none",
              filesExpanded && "rotate-90",
            )}
            aria-hidden="true"
          />
        </button>
      ),
      panel: filesExpanded ? (
        <ul className="space-y-1 py-1 pl-6 text-[13px] text-secondary">
          <li className="font-mono-code">conversation-stream.tsx</li>
          <li className="font-mono-code">latest-process.tsx</li>
          <li className="font-mono-code">reply-footer.tsx</li>
        </ul>
      ) : null,
      onOpen: (trigger) =>
        showInfo(
          "布局差异 · 示意",
          "− 任务和工具共用一行\n+ 耗时始终在顶部，仅其下保留细线\n+ 任务计划与当前工具同时可见\n+ 文件列表去除上下边线",
          trigger,
        ),
    },
  ];

  const backupArtifacts: readonly TurnArtifactItem[] = [
    {
      id: "artifact-backups-html",
      kind: "file",
      label: "backups.html",
      meta: "更新后的备份清单",
      onOpen: (trigger) =>
        showInfo(
          "本轮成果",
          "今天 18:20　523 MB\n今天 13:59　512 MB\n已释放约 552 MiB 空间。",
          trigger,
        ),
    },
  ];

  const baseTurn: ConversationTurnV3Data = (() => {
    const effectiveScenario: V3Scenario =
      liveOverride?.status === "stopped"
        ? "stopped"
        : liveOverride?.status === "running"
          ? "running"
          : scenario;
    const stoppedDuration = liveOverride?.cancelTime ?? cancelElapsed;
    switch (effectiveScenario) {
      case "thinking":
        return {
          id: "turn-v3-thinking",
          threadId: "thread-v3",
          userPrompt: "只保留最近两份备份，其他的清理掉",
          status: "thinking",
          durationLabel: "已工作 3 秒",
          thinkingText: "正在思考",
        };
      case "running":
      case "queued":
        return {
          id: `turn-v3-${effectiveScenario}`,
          threadId: "thread-v3",
          userPrompt: "只保留最近两份备份，其他的清理掉",
          status: "running",
          durationLabel: "已工作 12 秒",
          announcement:
            "我先按上次的 26 份清单核对备份时间和占用情况，确认最近两份可读后，再清理其余 24 份。",
          plan: v3RunningPlan,
          currentTool: v3LiveToolCall,
          originalInstruction: "只保留最近两份备份，其他的清理掉",
        };
      case "files":
        return {
          id: "turn-v3-files",
          threadId: "thread-v3",
          userPrompt: "精简对话流，保留文件和差异入口",
          status: "completed",
          durationLabel: "工作了 2 分 33 秒",
          plan: v3FilesPlan,
          toolCalls: v3FilesToolCalls,
          markdown:
            "**对话流样式已调整。** 执行时任务和工具分行显示，完成后过程收进顶部。\n\n已检查宽屏和窄屏下的按钮位置，正文字体与成果入口保持完整可见。",
          artifacts: fileArtifacts,
          time: "18:27",
          hasDetails: true,
          moreActions: extraMoreActions,
        };
      case "stopped":
        return {
          id: "turn-v3-stopped",
          threadId: "thread-v3",
          userPrompt: "只保留最近两份备份，其他的清理掉",
          status: "stopped",
          durationLabel: stoppedDuration,
          originalInstruction: "只保留最近两份备份，其他的清理掉",
          plan: v3RunningPlan,
          currentTool: { ...v3LiveToolCall, status: "declined" },
          canResume: true,
          hasDetails: true,
        };
      case "failed":
        return {
          id: "turn-v3-failed",
          threadId: "thread-v3",
          userPrompt: "只保留最近两份备份，其他的清理掉",
          status: "failed",
          durationLabel: "运行失败 · 18 秒",
          plan: v3FailedPlan,
          toolCalls: v3FailedToolCalls,
          errorMessage:
            "读取 2026-12-30_1359.tar.zst 校验和超时。未删除任何旧备份，当前草稿与待发队列已保留。",
          canRetry: true,
          hasDetails: true,
        };
      case "approval":
        return {
          id: "turn-v3-approval",
          threadId: "thread-v3",
          userPrompt: "只保留最近两份备份，其他的清理掉",
          status: "completed",
          durationLabel: "工作了 9 秒",
          plan: v3RunningPlan,
          toolCalls: v3CompletedToolCalls.slice(0, 2),
          markdown:
            "已完成最近两份备份的可读性核对，准备删除其余 24 份旧备份。\n\n请先在下方授权区确认是否执行删除操作。",
          time: "18:27",
          hasDetails: true,
          moreActions: extraMoreActions,
        };
      case "plain-qa":
        return {
          id: "turn-v3-plain-qa",
          threadId: "thread-v3",
          userPrompt: "为什么把耗时放在顶部而不是页脚？",
          status: "completed",
          durationLabel: "工作了 4 秒",
          markdown:
            "用户发送后先看到顶部计时和当前动作；完成后直接读回答，不再需要往下扫页脚确认本轮是否还在运行。\n\n过程栏固定在同一位置展开和收起，也能减少阅读时的视线跳跃。",
          time: "18:29",
          moreActions: extraMoreActions,
        };
      case "member":
        return {
          id: "turn-v3-member",
          threadId: "member-v3",
          userPrompt: "核对备份清单里有没有漏掉独立工作副本快照",
          status: "completed",
          durationLabel: "工作了 19 秒",
          plan: v3CompletedPlan.slice(0, 2),
          toolCalls: v3CompletedToolCalls.slice(0, 2),
          markdown:
            "已核对 26 份记录，**独立工作副本快照不在清理范围内**。\n\n仅 24 份旧归档满足清理条件。",
          artifacts: backupArtifacts,
          time: "18:26",
          hasDetails: true,
          moreActions: extraMoreActions,
        };
      case "completed":
      default:
        return {
          id: "turn-v3-completed",
          threadId: "thread-v3",
          userPrompt: "只保留最近两份备份，其他的清理掉",
          status: "completed",
          durationLabel: "工作了 35 秒",
          plan: v3CompletedPlan,
          toolCalls: v3CompletedToolCalls,
          markdown:
            "清理完成。已删除 24 份备份，仅保留最近两份：\n\n- 今天 18:20：523 MB\n- 今天 13:59：512 MB\n\n实际释放磁盘空间约 **552 MiB**，旧安装包和独立工作副本资料已保留。",
          artifacts: backupArtifacts,
          time: "18:27",
          hasDetails: true,
          moreActions: extraMoreActions,
        };
    }
  })();

  const allTurns: readonly ConversationTurnV3Data[] = [baseTurn, ...extraTurns];
  const latestTurn = allTurns.at(-1)!;
  const isLive = latestTurn.status === "thinking" || latestTurn.status === "running";
  const selectedDetailsTurn = detailsTurnId
    ? allTurns.find((item) => item.id === detailsTurnId)
    : undefined;

  function scheduleFollowUpProgression(turnId: string, turnSeq: number, prompt: string) {
    clearProgressionTimers();
    const data = buildFollowUpFixtureData(turnSeq, prompt, isMember);

    const toRunning = window.setTimeout(() => {
      setExtraTurns((prev) =>
        prev.map((item) =>
          item.id === turnId
            ? {
                ...item,
                status: "running",
                durationLabel: "已工作 1 秒",
                announcement: isMember
                  ? `收到追问「${prompt}」，我先核对本成员上下文与历史记录。`
                  : `收到「${prompt}」，我先校验最近两份备份与前轮结果，确认无误后回复。`,
                plan: data.plan.map((step, i) => ({
                  ...step,
                  status: i === 0 ? "inProgress" : "pending",
                })),
                currentTool: data.liveTool,
                originalInstruction: prompt,
              }
            : item,
        ),
      );
    }, 650);

    const toCompleted = window.setTimeout(() => {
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
                moreActions: extraMoreActions,
              }
            : item,
        ),
      );
    }, 1850);

    timersRef.current = [toRunning, toCompleted];
  }

  function handleSendNewTurn() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    turnSeqRef.current += 1;
    const seq = turnSeqRef.current;
    const newTurnId = `turn-v3-follow-${seq}`;
    const newTurn: ConversationTurnV3Data = {
      id: newTurnId,
      threadId: isMember ? "member-v3" : "thread-v3",
      userPrompt: trimmed,
      status: "thinking",
      durationLabel: "已工作 0 秒",
      thinkingText: "正在思考",
      originalInstruction: trimmed,
      canResume: true,
      hasDetails: true,
    };
    setExtraTurns((prev) => [...prev, newTurn]);
    setDraft("");
    setResumeBanner(null);
    scheduleFollowUpProgression(newTurnId, seq, trimmed);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleEnqueue() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    seqRef.current += 1;
    setQueue((prev) => [
      ...prev,
      {
        id: `q-local-${seqRef.current}`,
        prompt: trimmed,
        sourceKind: "user",
        position: prev.length,
      },
    ]);
    setDraft("");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleSaveQueueEdit() {
    if (!editingQueueId) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    setQueue((prev) =>
      prev.map((item) => (item.id === editingQueueId ? { ...item, prompt: trimmed } : item)),
    );
    setEditingQueueId(null);
    setDraft("");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleEditQueueItem(id: string) {
    const item = queue.find((entry) => entry.id === id);
    if (!item) return;
    if (draft.trim() && !editingQueueId) {
      showInfo("草稿已保留", "请先发送、入队或清空当前草稿，再编辑待发消息。");
      return;
    }
    setEditingQueueId(id);
    setDraft(item.prompt);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleCancelQueueEdit() {
    setEditingQueueId(null);
    setDraft("");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleReorderQueue(id: string, nextIndex: number) {
    setQueue((prev) => {
      const idx = prev.findIndex((item) => item.id === id);
      if (idx < 0 || nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      if (!moved) return prev;
      copy.splice(nextIndex, 0, moved);
      return copy.map((item, position) => ({ ...item, position }));
    });
  }

  function handleRemoveQueue(id: string) {
    setQueue((prev) => prev.filter((item) => item.id !== id));
    if (editingQueueId === id) {
      setEditingQueueId(null);
      setDraft("");
    }
  }

  function handlePromoteToSteer(id: string) {
    const item = queue.find((entry) => entry.id === id);
    if (!item) return;
    setQueue((prev) => prev.filter((entry) => entry.id !== id));
    setResumeBanner(`已插话：${item.prompt}`);
    if (scenario === "thinking" && extraTurns.length === 0) {
      setLiveOverride({ status: "running" });
    }
  }

  function handleStop() {
    clearProgressionTimers();
    setResumeBanner(null);
    if (extraTurns.length > 0 && (latestTurn.status === "thinking" || latestTurn.status === "running")) {
      const targetId = latestTurn.id;
      setExtraTurns((prev) =>
        prev.map((item) =>
          item.id === targetId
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
      return;
    }
    const elapsed = scenario === "thinking" ? "3 秒" : "12 秒";
    setCancelElapsed(elapsed);
    setLiveOverride({ status: "stopped", cancelTime: elapsed });
  }

  function handleResumeConfirm(turn: ConversationTurnV3Data) {
    setResumeBanner("已按上一轮指令续跑；当前草稿与待发队列保留原样，未发送。");
    if (turn.id === baseTurn.id) {
      setLiveOverride({ status: "running" });
    } else {
      const matchSeq = Number(turn.id.split("-").at(-1)) || turnSeqRef.current;
      setExtraTurns((prev) =>
        prev.map((item) =>
          item.id === turn.id ? { ...item, status: "thinking", durationLabel: "已工作 0 秒" } : item,
        ),
      );
      scheduleFollowUpProgression(turn.id, matchSeq, turn.originalInstruction ?? turn.userPrompt ?? "");
    }
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleRetry(turn: ConversationTurnV3Data) {
    setResumeBanner("已重试上一轮指令；当前草稿与待发队列保留原样，未发送。");
    if (turn.id === baseTurn.id) {
      setLiveOverride({ status: "running" });
    } else {
      const matchSeq = Number(turn.id.split("-").at(-1)) || turnSeqRef.current;
      scheduleFollowUpProgression(turn.id, matchSeq, turn.originalInstruction ?? turn.userPrompt ?? "");
    }
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  async function handleRespond(body: { kind: "approval"; decision: string; attemptId: string }) {
    const allowed = body.decision !== "decline" && body.decision !== "cancel";
    const recorded = runtimeRequestDecisionRecordSchema.parse({
      requestId: v3ApprovalRequest.id,
      runId: "run-v3-approval",
      attemptId: body.attemptId,
      kind: "approval",
      outcome: allowed ? "allowed" : "declined",
      approvalDecision: allowed ? "accept" : "decline",
      promptSummary: v3ApprovalRequest.prompt,
      decidedBy: "user",
      decidedAt: new Date().toISOString(),
    });
    setDecisionStatus({
      outcome: allowed ? "allowed" : "declined",
      text: allowed ? "已允许一次，准备执行备份清理。" : "已拒绝，未删除旧备份。",
    });
    setReceipts((prev) => [
      {
        key: `parent:${recorded.attemptId}:${recorded.requestId}`,
        requestId: recorded.requestId,
        sourceLabel: "主会话",
        sourceKind: "main",
        outcome: recorded.outcome,
        promptSummary: recorded.promptSummary,
      },
      ...prev,
    ]);
  }

  const headerNode = (
    <nav
      aria-label="V3.1 场景与操作"
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-hairline bg-subtle px-3 py-2 text-[12px] min-[600px]:justify-center min-[600px]:px-4 min-[600px]:text-[13px]"
    >
      {showSwitcher && (
        <>
          <strong className="mr-3 hidden shrink-0 font-semibold tracking-wide text-primary min-[900px]:inline">
            Workloom　/　对话流 V3.1
          </strong>
          {SCENARIO_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={scenario === tab.id}
              onClick={() => selectScenario(tab.id)}
              className={cn(
                "shrink-0 cursor-pointer rounded-md px-2.5 py-1 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue",
                scenario === tab.id
                  ? "bg-surface font-medium text-sage shadow-sm"
                  : "text-muted hover:bg-hover hover:text-primary",
              )}
            >
              {tab.label}
            </button>
          ))}
        </>
      )}
      {!showSwitcher && (
        <span className="mr-auto truncate text-[13px] font-medium text-primary">
          {isMember ? "成员追问 · 共享 V3.1 单轮与输入" : "Workloom　/　对话流 V3.1"}
        </span>
      )}
      <div className={cn("flex shrink-0 items-center gap-1", showSwitcher && "ml-2")}>
        <TurnActionMenu
          ariaLabel="主会话更多操作"
          align="end"
          items={[
            {
              id: "session-history",
              label: `会话历史 · ${receipts.length}`,
              icon: <History className="size-3.5 text-secondary" aria-hidden="true" />,
              onSelect: () => setHistoryOpen(true),
            },
          ]}
        />
      </div>
    </nav>
  );

  return (
    <TooltipProvider>
      <div className={cn("h-dvh bg-canvas", isMember && "flex justify-center")}>
        <ConversationStreamV3
          backgroundInert={Boolean(overlay) || Boolean(selectedDetailsTurn) || historyOpen}
          className={cn(isMember && "w-full max-w-[440px] border-x border-hairline")}
          header={headerNode}
          turns={
            <div className="space-y-8">
              {resumeBanner && (
                <output
                  data-v3-banner=""
                  className="block rounded-lg bg-subtle px-3 py-2 text-xs text-secondary"
                >
                  {resumeBanner}
                </output>
              )}
              {allTurns.map((turn) => (
                <ConversationTurnV3
                  key={turn.id}
                  turn={{ ...turn, knownFiles: v3KnownFiles }}
                  variant={isMember ? "member" : "main"}
                  onOpenDetails={(trigger) => openTurnDetails(turn.id, trigger)}
                  onOpenFile={setFileRequest}
                  onResumeConfirm={() => handleResumeConfirm(turn)}
                  onRetry={() => handleRetry(turn)}
                  onFork={() =>
                    showInfo("从这里分支", "新会话将保留截至本轮的上下文（设计稿不会创建会话）。")
                  }
                  onUndo={() =>
                    showInfo("撤销预览", "仅回退对话，不会恢复已删除的文件（设计稿不修改工作区）。")
                  }
                />
              ))}
            </div>
          }
          pendingDock={
            scenario === "approval" ? (
              !decisionStatus ? (
                <RuntimeRequestDock pendingApproval>
                  <RuntimeRequestView
                    request={v3ApprovalRequest}
                    source="主会话"
                    sourceKind="main"
                    onRespond={async (body) => {
                      if (body.kind === "approval") {
                        await handleRespond(body);
                      }
                    }}
                  />
                </RuntimeRequestDock>
              ) : (
                <output
                  data-decision-status={decisionStatus.outcome}
                  className="mb-2 block rounded-lg bg-subtle px-3 py-2 text-xs text-primary"
                >
                  {decisionStatus.text}
                </output>
              )
            ) : null
          }
          queue={
            <QueuedMessagesV3
              items={queue}
              canSteer={isLive}
              editingInputId={editingQueueId}
              onEdit={handleEditQueueItem}
              onCancelEdit={handleCancelQueueEdit}
              onReorder={handleReorderQueue}
              onCancel={handleRemoveQueue}
              onPromoteToSteer={handlePromoteToSteer}
            />
          }
          composer={
            <ConversationComposerV3
              textareaRef={textareaRef}
              value={draft}
              onChange={setDraft}
              live={isLive}
              canSteer={isLive}
              editingQueueId={editingQueueId}
              contextLabel={isMember ? undefined : "Workloom 研发组"}
              modelLabel="GPT-6.3-Astra　低"
              placeholder={
                isMember
                  ? "追问备份核对结果…"
                  : "输入指令或问题，@ 引用文件，/ 输入命令"
              }
              ariaLabel={isMember ? "追问成员" : "输入消息"}
              onAttach={() => showInfo("附件", "同构候选未连接本地文件上传。")}
              onSubmit={() => {
                if (editingQueueId) {
                  handleSaveQueueEdit();
                } else {
                  handleSendNewTurn();
                }
              }}
              onStop={handleStop}
              onQueue={handleEnqueue}
              onSteer={() => {
                const trimmed = draft.trim();
                if (!trimmed) return;
                setResumeBanner(`已插话：${trimmed}`);
                setDraft("");
              }}
              onCancelEdit={handleCancelQueueEdit}
              footerMeta={
                <>
                  <Folder className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>MyAgent</span>
                  <GitBranch className="ml-2 size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">milestone/m1.11</span>
                  <span className="ml-auto shrink-0">同构候选 · 离线推进</span>
                </>
              }
            />
          }
        />

        <Dialog
          size="md"
          open={Boolean(selectedDetailsTurn)}
          title="运行详情"
          finalFocus={() => detailsReturnFocusRef.current ?? true}
          onOpenChange={(open) => {
            if (!open) setDetailsTurnId(null);
          }}
        >
          {selectedDetailsTurn && (
            <RunDetailsPanelV3
              turn={selectedDetailsTurn}
              onReturn={() => setDetailsTurnId(null)}
            />
          )}
        </Dialog>

        <Dialog
          open={historyOpen}
          title="会话历史"
          onOpenChange={setHistoryOpen}
        >
          <div className="space-y-3 text-sm text-secondary">
            <p className="text-xs leading-5 text-muted">
              已处理的审批与问答记录收拢在此；待授权审批始终保留在主输入区。
            </p>
            <DecisionReceiptHistory embedded items={receipts} />
          </div>
        </Dialog>

        <V3FilePreviewDialog
          request={fileRequest}
          lookup={fileRequest ? resolveV3OfflineFile(fileRequest.path, fileRequest.threadId) : null}
          onClose={() => setFileRequest(null)}
        />

        <Dialog
          open={Boolean(overlay)}
          title={overlay?.title ?? "预览"}
          finalFocus={() => overlay?.returnTo ?? true}
          onOpenChange={(open) => {
            if (!open) setOverlay(undefined);
          }}
        >
          <pre className="whitespace-pre-wrap font-sans text-sm leading-6 text-secondary [overflow-wrap:anywhere]">
            {overlay?.body}
          </pre>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

const meta = {
  title: "Workbench/Conversation Stream V3",
  component: V3Review,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof V3Review>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  name: "可连续操作",
  args: { initialScenario: "stopped", showSwitcher: true },
};

export const Thinking: Story = {
  name: "思考",
  args: { initialScenario: "thinking" },
};

export const Running: Story = {
  name: "执行中",
  args: { initialScenario: "running" },
};

export const Completed: Story = {
  name: "已完成",
  args: { initialScenario: "completed" },
};

export const FileChanges: Story = {
  name: "文件变更",
  args: { initialScenario: "files" },
};

export const Queued: Story = {
  name: "待发队列",
  args: { initialScenario: "queued" },
};

export const Stopped: Story = {
  name: "已取消",
  args: { initialScenario: "stopped" },
};

export const Failed: Story = {
  name: "失败重试",
  args: { initialScenario: "failed" },
};

export const Approval: Story = {
  name: "等待授权",
  args: { initialScenario: "approval" },
};

export const PlainQa: Story = {
  name: "纯问答",
  args: { initialScenario: "plain-qa" },
};

export const MemberFollowUp: Story = {
  name: "成员追问",
  args: { initialScenario: "member" },
};
