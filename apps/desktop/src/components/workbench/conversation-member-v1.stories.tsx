import { useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight, ArrowUp, Link2, Paperclip, RotateCcw, Undo2, UsersRound } from "lucide-react";
import {
  delegationDeliverableSchema,
  livePlanSchema,
  runtimeRequestDecisionRecordSchema,
  threadsContract,
  type LivePlan,
  type PendingRequest,
  type RuntimeRequestDecisionRecord,
  type ThreadToolCall,
} from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ComposerControl } from "@/features/thread/composer-control";
import { DecisionReceiptHistory } from "@/features/thread/decision-receipt-history";
import type { DecisionReceiptItem } from "@/features/thread/decision-receipt-lifecycle";
import type { ProcessTraceEntry } from "@/features/thread/latest-process";
import {
  RuntimeRequestDock,
  RuntimeRequestView,
} from "@/features/thread/runtime-request-card";
import {
  ConversationMemberV1,
  type MemberReadingV2,
  type TurnArtifactItem,
  type TurnMenuItem,
} from "./conversation-member-v1";

type Scenario = "completed" | "running" | "approval" | "qa";

const SCENARIO_BASE_TIME = "2026-12-30T10:15:00.000+08:00";

const mainCompletedPlan: LivePlan = livePlanSchema.parse([
  { step: "独立补验", status: "completed" },
  { step: "提交证据并创建 PR", status: "completed" },
  { step: "验证合并并核对远端", status: "completed" },
]);

const mainRunningPlan: LivePlan = livePlanSchema.parse([
  { step: "独立补验", status: "completed" },
  { step: "提交验收记录", status: "inProgress" },
  { step: "创建并合并 PR", status: "pending" },
]);

const verifyPlan: LivePlan = livePlanSchema.parse([
  { step: "核对环境", status: "completed" },
  { step: "补验撤销与重启", status: "completed" },
  { step: "归档证据", status: "completed" },
]);

const devPlan: LivePlan = livePlanSchema.parse([
  { step: "检查浏览器 4A 脚本", status: "completed" },
]);

/**
 * 26 contract-validated tool call entries matching V2's completed scenario.
 * Step 8 (and two subsequent probes) intentionally omit raw logs so the UI never fabricates failure reasons.
 */
const mainCompletedToolCalls = Array.from({ length: 26 }, (_, index) => {
  const stepNumber = index + 1;
  const failed = stepNumber === 8 || stepNumber === 14 || stepNumber === 19;
  const name =
    stepNumber <= 7
      ? "read"
      : failed
        ? "command"
        : stepNumber <= 22
          ? "read"
          : "command";
  const actionKind = name === "read" ? "read" : "command";
  return {
    attemptId: "attempt-main-788",
    toolCallId: `call-main-${stepNumber}`,
    providerTurnId: "turn-main-788",
    name,
    status: failed ? "failed" : "completed",
    actionKind,
    title: failed
      ? stepNumber === 8
        ? "核对撤销状态回放"
        : stepNumber === 14
          ? "重试工作区断言"
          : "复核远端合并状态"
      : name === "read"
        ? `读取记录文件 ${stepNumber}`
        : `执行核验命令 ${stepNumber}`,
    ...(name === "read" ? { target: `docs/work/rewind-drafts-${stepNumber}.md` } : {}),
    ...(failed
      ? {
          detail: {
            errorSummary:
              stepNumber === 8
                ? "第 8 步有失败记录。示例未提供原始日志，不能据此判断失败原因。"
                : "示例未提供原始日志，不能据此判断失败原因。",
          },
        }
      : {}),
  };
});

const verifyToolCalls = [
  {
    attemptId: "attempt-verify-d4",
    toolCallId: "call-verify-1",
    providerTurnId: "turn-verify-d4",
    name: "read",
    status: "completed",
    actionKind: "read",
    title: "核对环境配置",
    target: "docs/work/rewind-drafts.md",
  },
  {
    attemptId: "attempt-verify-d4",
    toolCallId: "call-verify-2",
    providerTurnId: "turn-verify-d4",
    name: "command",
    status: "completed",
    actionKind: "command",
    title: "补验撤销与重启",
  },
  {
    attemptId: "attempt-verify-d4",
    toolCallId: "call-verify-3",
    providerTurnId: "turn-verify-d4",
    name: "edit",
    status: "completed",
    actionKind: "edit",
    title: "归档证据",
    target: "docs/work/rewind-drafts.md",
    detail: { additions: 18, deletions: 4 },
  },
];

const devToolCalls = [
  {
    attemptId: "attempt-dev-1",
    toolCallId: "call-dev-1",
    providerTurnId: "turn-dev-1",
    name: "read",
    status: "completed",
    actionKind: "read",
    title: "检查浏览器 4A 脚本",
    target: "scripts/ui-inspect.mts",
  },
];

const verifyDeliverable = delegationDeliverableSchema.parse({
  kind: "file",
  ref: "docs/work/rewind-drafts.md",
  source: "registered",
  delegationId: "del-d4-verify",
  childThreadId: "verify",
  boundRunId: "run-d4-verify",
  boundAttemptId: "attempt-verify-d4",
  status: "modified",
  registeredAt: SCENARIO_BASE_TIME,
});

const initialHistoryRecord: RuntimeRequestDecisionRecord = runtimeRequestDecisionRecordSchema.parse({
  requestId: "req-read-verify-0942",
  runId: "run-main-787",
  attemptId: "attempt-main-787",
  kind: "approval",
  outcome: "allowed",
  approvalDecision: "accept",
  promptSummary: "已允许读取验真记录（09:42）",
  decidedBy: "user",
  decidedAt: "2026-12-30T09:42:00.000+08:00",
});

const fixtureBinding = {
  instanceId: "codex-local",
  providerThreadId: "provider-thread-788",
};

const validatedSnapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
  thread: {
    id: "parent",
    projectId: "myagent",
    worktreeId: null,
    title: "排查草稿恢复问题",
    queueState: "active",
    queuePauseReason: null,
    settledAt: null,
    createdAt: SCENARIO_BASE_TIME,
    updatedAt: SCENARIO_BASE_TIME,
    latestProvider: "codex-local",
    activeRun: null,
  },
  throughSeq: 12,
  bindings: [fixtureBinding],
  pendingRequests: [
    {
      kind: "approval",
      id: "req-create-pr-788",
      attemptId: "attempt-main-789",
      providerSessionId: "session-main-789",
      providerTurnId: "turn-main-789",
      status: "pending",
      prompt: "允许在 MyAgent 创建 PR 吗？",
      allowedDecisions: ["accept", "decline"],
    },
  ],
  attempts: [],
  runs: [],
  requestDecisions: [initialHistoryRecord],
  history: [
    {
      status: "available",
      binding: fixtureBinding,
      value: {
        threadId: "parent",
        providerThreadId: fixtureBinding.providerThreadId,
        capturedAt: SCENARIO_BASE_TIME,
        title: "排查草稿恢复问题",
        latestTurn: null,
        pendingRequests: [],
        toolCalls: [...mainCompletedToolCalls, ...verifyToolCalls, ...devToolCalls],
        messages: [],
      },
    },
  ],
});

const validatedHistoryCalls: readonly ThreadToolCall[] =
  validatedSnapshot.history?.[0]?.status === "available"
    ? validatedSnapshot.history[0].value.toolCalls
    : [];

function toTraceEntries(
  attemptId: string,
  prefix: string,
): readonly ProcessTraceEntry[] {
  return validatedHistoryCalls
    .filter((call) => call.attemptId === attemptId)
    .map((call, index) => ({
      id: `${prefix}-${index + 1}`,
      kind: "call" as const,
      stepNumber: index + 1,
      attemptId,
      call,
    }));
}

const mainCompletedEntries = toTraceEntries("attempt-main-788", "entry-main");
const verifyEntries = toTraceEntries("attempt-verify-d4", "entry-verify");
const devEntries = toTraceEntries("attempt-dev-1", "entry-dev");

const approvalRequest = validatedSnapshot.pendingRequests[0] as Extract<
  PendingRequest,
  { kind: "approval" }
>;

type OverlayState =
  | {
      title: string;
      body: string;
      action?: {
        label: string;
        onClick: () => void;
      };
    }
  | undefined;

function V2Review({
  scenario,
  initialMemberId,
}: {
  scenario: Scenario;
  initialMemberId?: string;
}) {
  const [startedAt] = useState(() => new Date(Date.now() - 59_000).toISOString());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selectedMemberId, setSelectedMemberId] = useState<string | undefined>(initialMemberId);
  const [memberFocusRequest, setMemberFocusRequest] = useState(0);
  const suppressOverlayFinalFocusRef = useRef(false);
  const overlayReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  const [overlay, setOverlay] = useState<OverlayState>();
  const [decisionStatus, setDecisionStatus] = useState<
    { outcome: "allowed" | "declined"; text: string } | undefined
  >();
  const [receipts, setReceipts] = useState<DecisionReceiptItem[]>(() => [
    {
      key: `parent:${initialHistoryRecord.attemptId}:${initialHistoryRecord.requestId}`,
      requestId: initialHistoryRecord.requestId,
      sourceLabel: "主会话",
      sourceKind: "main",
      outcome: initialHistoryRecord.outcome,
      promptSummary: initialHistoryRecord.promptSummary,
    },
  ]);

  function showInfo(title: string, body: string, returnFocusEl?: HTMLButtonElement | null) {
    overlayReturnFocusRef.current = returnFocusEl ?? null;
    setOverlay({ title, body });
  }

  function renderComposer(id: string, name: string, model: string, isParent: boolean) {
    const value = drafts[id] ?? "";
    return (
      <div className="rounded-[16px] border border-hairline bg-surface p-2 shadow-composer transition-colors focus-within:border-strong">
        <textarea
          rows={isParent ? 2 : 3}
          aria-label={isParent ? "主会话草稿" : `${name}草稿`}
          placeholder={isParent ? "发送到主会话…" : `追问 ${name}…`}
          className="block w-full resize-none bg-transparent px-2 py-1 text-sm leading-6 text-primary placeholder:text-muted focus:outline-none"
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            setDrafts((prev) => ({ ...prev, [id]: next }));
          }}
        />
        <div className="flex items-center gap-1.5 px-1 pt-1 text-xs text-secondary">
          {isParent ? (
            <>
              <ComposerControl
                size="xs"
                aria-label="添加附件"
                onClick={() => showInfo("附件", "选择文件或引用上下文（仅示意，不上传文件）。")}
              >
                <Paperclip className="size-3.5" aria-hidden="true" />
              </ComposerControl>
              <span className="inline-flex min-w-0 items-center gap-1 text-xs text-secondary">
                <UsersRound className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">Workloom 研发组</span>
              </span>
              <span className="ml-auto shrink-0 font-mono text-[11px] text-muted">{model}</span>
            </>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate text-xs text-muted">{name}</span>
              <span className="hidden shrink-0 font-mono text-[11px] text-muted @[360px]:inline">
                {model}
              </span>
            </>
          )}
          <Button
            size="iconSm"
            variant="ink"
            className="size-7 shrink-0 rounded-full"
            aria-label={isParent ? "预览主会话" : `预览追问 ${name}`}
            onClick={() =>
              showInfo(
                `${isParent ? "主会话" : name} · 预览`,
                value || "尚未输入内容（仅预览，不会发送）。",
              )
            }
          >
            <ArrowUp className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    );
  }

  function memberMoreActions(ownerLabel: string, messageId: string): readonly TurnMenuItem[] {
    return [
      {
        id: `${messageId}-retry`,
        label: "重试",
        icon: <RotateCcw className="size-3.5 text-secondary" aria-hidden="true" />,
        onSelect: (trigger) =>
          showInfo(
            "消息操作",
            `${ownerLabel} · ${messageId} · 重试（仅示意，不执行请求）。`,
            trigger,
          ),
      },
      {
        id: `${messageId}-undo`,
        label: "撤销",
        icon: <Undo2 className="size-3.5 text-secondary" aria-hidden="true" />,
        onSelect: (trigger) =>
          showInfo(
            "消息操作",
            `${ownerLabel} · ${messageId} · 撤销（仅示意，不回滚工作区）。`,
            trigger,
          ),
      },
      {
        id: `${messageId}-copy-link`,
        label: "复制消息链接",
        icon: <Link2 className="size-3.5 text-secondary" aria-hidden="true" />,
        onSelect: (trigger) =>
          showInfo(
            "复制消息链接",
            `${ownerLabel} · 消息 ${messageId}（仅示意，不写入真实链接或剪贴板）。`,
            trigger,
          ),
      },
    ];
  }

  const members: MemberReadingV2[] = [
    {
      id: "verify",
      name: "d4 · 独立验真",
      status: "已完成",
      tone: "sage",
      hasDraft: Boolean(drafts.verify),
      details: (
        <div className="space-y-2 text-sm text-secondary">
          <p className="text-primary">GPT-6.1 Terra · 10:18:12 · 8 分 0 秒</p>
          <p>成员任务 3/3：核对环境、补验撤销与重启、归档证据。</p>
          <details className="pt-1 text-xs text-muted">
            <summary className="cursor-pointer">技术关联</summary>
            <p className="mt-1">运行编号 {verifyDeliverable.boundRunId} · 尝试编号 {verifyDeliverable.boundAttemptId}</p>
          </details>
        </div>
      ),
      composer: renderComposer("verify", "d4 · 独立验真", "GPT-6.1 Terra", false),
      turn: {
        id: "turn-verify-d4",
        threadId: "verify",
        heading: "重启与撤销补验通过",
        markdown:
          "首次数据未满足撤销条件。更换数据后，草稿、附件和等待期间的新输入均已核对。\n\nA2 #743 真实账号终审不在本轮范围。",
        time: "10:18",
        process: {
          label: "执行过程 · 8 分 0 秒",
          entries: verifyEntries,
          plan: verifyPlan,
          liveAttempt: "attempt-verify-d4",
          onOpenDetails: () => undefined,
        },
        artifacts: [
          {
            id: "artifact-verify-report",
            kind: "file",
            label: "rewind-drafts.md",
            onOpen: () =>
              showInfo(
                "验真记录",
                `路径：${verifyDeliverable.ref}\n来源：${verifyDeliverable.source === "registered" ? "已登记成果" : "检查点快照"}\n首次测试条件不足，追加重启及撤销补验。等待期间的新输入未被覆盖。`,
              ),
          },
          {
            id: "artifact-verify-diff",
            kind: "member_diff",
            label: "1 个文件",
            diffStats: { additions: 18, deletions: 4 },
            onOpen: () =>
              showInfo(
                "成员差异 · d4",
                `文件：${verifyDeliverable.ref}\n+18　−4\n保留首轮记录并补充后续证据。`,
              ),
          },
        ],
        onFork: () => showInfo("分支预览", "以 d4 的回答为起点创建分支（设计稿不会创建会话）。"),
        moreActions: memberMoreActions("d4 · 独立验真", "turn-verify-d4"),
      },
    },
    {
      id: "dev",
      name: "开发成员 · 自测",
      status: "待复核",
      tone: "amber",
      hasDraft: Boolean(drafts.dev),
      details: (
        <div className="space-y-2 text-sm text-secondary">
          <p className="text-primary">gemini-helium · 10:14:09 · 开发自测</p>
          <p>仅记录浏览器 4A 脚本范围，未覆盖 403 与 stream.onerror 模拟回包。</p>
        </div>
      ),
      composer: renderComposer("dev", "开发成员 · 自测", "gemini-helium", false),
      turn: {
        id: "turn-dev-1",
        threadId: "dev",
        heading: "开发自测范围",
        markdown: "浏览器 4A 脚本未单独模拟 403 和 stream.onerror。自测不等同于独立验收。",
        warning: "仅为开发自测，仍需独立复核，不能据此确认验收通过。",
        time: "10:14",
        process: {
          label: "自测过程 · 10:14",
          entries: devEntries,
          plan: devPlan,
          liveAttempt: "attempt-dev-1",
          onOpenDetails: () => undefined,
        },
        onFork: () =>
          showInfo("分支预览", "以开发成员的回答为起点创建分支（设计稿不会创建会话）。"),
        moreActions: memberMoreActions("开发成员 · 自测", "turn-dev-1"),
      },
    },
  ];

  function openMemberViaJump(memberId: string) {
    suppressOverlayFinalFocusRef.current = true;
    overlayReturnFocusRef.current = null;
    setOverlay(undefined);
    setSelectedMemberId(memberId);
    setMemberFocusRequest((prev) => prev + 1);
  }

  const verifyReportArtifact: TurnArtifactItem = {
    id: "artifact-main-verify-report",
    kind: "report",
    label: "独立验真报告",
    meta: "d4",
    onOpen: () => {
      overlayReturnFocusRef.current = null;
      setOverlay({
        title: "验真记录",
        body: "首次测试条件不足，追加重启及撤销补验。等待期间的新输入未被覆盖。",
        action: {
          label: "查看 d4 的会话",
          onClick: () => openMemberViaJump("verify"),
        },
      });
    },
  };

  const completedArtifacts: readonly TurnArtifactItem[] = [
    {
      id: "artifact-pr-788",
      kind: "merge",
      label: "PR #788",
      meta: "已合并",
      onOpen: () =>
        showInfo(
          "合并记录（示例）",
          "PR #788 → milestone/m1.11\n合并提交 cef76496 · 远端已核对。\n安装版尚未更新。",
        ),
    },
    {
      id: "artifact-main-diff",
      kind: "diff",
      label: "2 个文件变更",
      onOpen: () =>
        showInfo(
          "本轮差异（示例）",
          "主会话 · 2 个文件。本稿仅演示按轮查看差异的入口，不包含真实工作区补丁。",
        ),
    },
    verifyReportArtifact,
  ];

  const mainTurn = (() => {
    if (scenario === "qa") {
      return {
        id: "turn-main-qa",
        threadId: "parent",
        heading: "要验证的是两次写入的先后顺序。",
        markdown:
          "你点撤销后，旧草稿还在恢复。这时如果继续打字，稍后到达的恢复结果可能覆盖刚输入的内容。\n\n只在重启后检查草稿，看不出这个问题。需要在等待撤销回执时输入一段新文字，再确认回执到达后它还在。",
        time: "10:31",
        showTools: true,
        onFork: () => showInfo("分支预览", "以这条回答为起点创建分支（设计稿不会创建会话）。"),
        moreActions: memberMoreActions("主会话", "turn-main-qa"),
      };
    }

    if (scenario === "completed") {
      return {
        id: "turn-main-completed",
        threadId: "parent",
        heading: "PR #788 已合并至 milestone/m1.11",
        markdown:
          "独立补验通过，436 项测试全部通过。已核对远端合并提交 `cef76496`。\n\n主工作树有未提交改动，尚未同步。安装版仍是旧版本。",
        time: "10:29",
        process: {
          label: "执行过程 · 11 分 2 秒",
          entries: mainCompletedEntries,
          plan: mainCompletedPlan,
          liveAttempt: "attempt-main-788",
          onOpenDetails: () => undefined,
        },
        artifacts: completedArtifacts,
        showTools: true,
        onFork: () => showInfo("分支预览", "以这条回答为起点创建分支（设计稿不会创建会话）。"),
        moreActions: memberMoreActions("主会话", "turn-main-completed"),
      };
    }

    return {
      id: `turn-main-${scenario}`,
      threadId: "parent",
      heading: "独立补验通过，PR 尚未创建",
      markdown:
        "重启后，两份草稿的引用和附件归属正确。等待撤销回执时输入的新内容也保留了。",
      time: "10:24",
      artifacts: [verifyReportArtifact],
      showTools: false,
    };
  })();

  const mainDetails = (
    <div className="space-y-2 text-sm text-secondary">
      <p className="text-primary">当前轮次执行计划、调用摘要与技术关联（示例数据）。</p>
      <p>第 8 步、第 14 步与第 19 步有失败记录；示例未提供原始日志，不能据此判断失败原因。</p>
      <details className="pt-1 text-xs text-muted">
        <summary className="cursor-pointer">技术关联</summary>
        <p className="mt-1">分支 fix/issue-787-rewind-drafts · 尝试编号 attempt-main-788</p>
      </details>
    </div>
  );

  async function handleRespond(body: { kind: "approval"; decision: string; attemptId: string }) {
    const allowed = body.decision !== "decline" && body.decision !== "cancel";
    const recorded = runtimeRequestDecisionRecordSchema.parse({
      requestId: approvalRequest.id,
      runId: "run-main-789",
      attemptId: body.attemptId,
      kind: "approval",
      outcome: allowed ? "allowed" : "declined",
      approvalDecision: allowed ? "accept" : "decline",
      promptSummary: approvalRequest.prompt,
      decidedBy: "user",
      decidedAt: new Date().toISOString(),
    });
    setDecisionStatus({
      outcome: allowed ? "allowed" : "declined",
      text: allowed ? "已允许一次，等待创建结果。" : "已拒绝，未创建 PR。",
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

  return (
    <div className="h-dvh">
      <ConversationMemberV1
        project="MyAgent"
        projectMark="MY"
        title="排查草稿恢复问题"
        questionId={`q-${scenario}`}
        question={
          scenario === "qa"
            ? "为什么撤销期间的新输入要单独验证？"
            : "核对撤销时的草稿恢复。补验通过后，创建 PR 并合并。"
        }
        mainTurn={mainTurn}
        mainDetails={mainDetails}
        members={members}
        activeMemberId={selectedMemberId}
        onMemberChange={setSelectedMemberId}
        memberFocusRequest={memberFocusRequest}
        backgroundInert={Boolean(overlay)}
        history={<DecisionReceiptHistory items={receipts} />}
        historyCount={receipts.length}
        liveProgress={
          scenario === "running"
            ? {
                phase: "running",
                activity: "正在提交验收记录",
                plan: mainRunningPlan,
                startedAt,
                onOpenDetails: () =>
                  showInfo("运行详情", "当前正在提交验收记录（1/3），完成后才会继续创建 PR。"),
              }
            : undefined
        }
        mainDock={
          <>
            {scenario === "approval" && !decisionStatus && (
              <RuntimeRequestDock pendingApproval>
                <RuntimeRequestView
                  request={approvalRequest}
                  source="主会话"
                  sourceKind="main"
                  onRespond={async (body) => {
                    if (body.kind === "approval") {
                      await handleRespond(body);
                    }
                  }}
                />
              </RuntimeRequestDock>
            )}
            {scenario === "approval" && decisionStatus && (
              <output
                data-decision-status={decisionStatus.outcome}
                className="mb-2 block rounded-md border-l-2 border-hairline bg-subtle/60 px-3 py-2 text-xs text-primary"
              >
                {decisionStatus.text}
              </output>
            )}
            {renderComposer("parent", "主会话", "GPT-6.3-Astra", true)}
          </>
        }
      />

      <Dialog
        open={Boolean(overlay)}
        title={overlay?.title ?? "预览"}
        finalFocus={() => {
          if (suppressOverlayFinalFocusRef.current) {
            suppressOverlayFinalFocusRef.current = false;
            return false;
          }
          const target = overlayReturnFocusRef.current;
          overlayReturnFocusRef.current = null;
          return target ?? true;
        }}
        onOpenChange={(open) => {
          if (!open) setOverlay(undefined);
        }}
      >
        <div className="space-y-3">
          <p className="whitespace-pre-wrap text-sm leading-6 text-secondary [overflow-wrap:anywhere]">
            {overlay?.body}
          </p>
          {overlay?.action && (
            <div>
              <Button
                variant="ghost"
                size="sm"
                className="px-1.5 text-sage hover:text-sage"
                onClick={overlay.action.onClick}
              >
                <span>{overlay.action.label}</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}

const meta = {
  title: "Workbench/Conversation Member V1",
  component: V2Review,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof V2Review>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Completed: Story = {
  name: "已完成",
  args: { scenario: "completed" },
};

export const Running: Story = {
  name: "执行中",
  args: { scenario: "running" },
};

export const Approval: Story = {
  name: "待授权",
  args: { scenario: "approval" },
};

export const PlainQa: Story = {
  name: "普通问答",
  args: { scenario: "qa" },
};
