import {
  delegationDeliverableSchema,
  livePlanSchema,
  runtimeRequestDecisionRecordSchema,
  threadsContract,
  type DelegationDeliverable,
  type DelegationSummary,
  type LivePlan,
  type PendingRequest,
  type RuntimeRequestDecisionRecord,
  type ThreadToolCall,
} from "@workloom/contracts";
import type { QueueTrayItem } from "@/features/thread/queue-tray";

export type V3Scenario =
  | "thinking"
  | "running"
  | "completed"
  | "files"
  | "queued"
  | "stopped"
  | "failed"
  | "approval"
  | "plain-qa"
  | "member";

const BASE_TIME = "2026-12-30T18:27:00.000+08:00";

export const v3RunningPlan: LivePlan = livePlanSchema.parse([
  { step: "核对备份清单、时间和使用状态", status: "inProgress" },
  { step: "保留最近两份，清理其余备份", status: "pending" },
]);

export const v3CompletedPlan: LivePlan = livePlanSchema.parse([
  { step: "读取备份清单", status: "completed" },
  { step: "核对最近两份备份", status: "completed" },
  { step: "清理旧备份", status: "completed" },
  { step: "复核目录大小", status: "completed" },
]);

export const v3FilesPlan: LivePlan = livePlanSchema.parse([
  { step: "读取组件源码", status: "completed" },
  { step: "修改样式与布局", status: "completed" },
  { step: "构建并检查页面", status: "completed" },
]);

export const v3FailedPlan: LivePlan = livePlanSchema.parse([
  { step: "读取备份清单", status: "completed" },
  { step: "校验归档完整性", status: "inProgress" },
  { step: "清理旧备份", status: "pending" },
]);

const fixtureBinding = {
  instanceId: "codex-local",
  providerThreadId: "provider-thread-v3-demo",
};

const rawToolCalls = [
  {
    attemptId: "attempt-v3-run",
    toolCallId: "call-v3-live-py",
    providerTurnId: "turn-v3-run",
    name: "command",
    status: "running",
    actionKind: "command",
    title: "正在校验最近两份备份 · python3",
    detail: {
      command: "python3 scripts/check_backups.py --verify-readable --keep 2",
      inputSummary: "校验最近两份备份的校验和与读取权限",
    },
  },
  {
    attemptId: "attempt-v3-done",
    toolCallId: "call-v3-done-1",
    providerTurnId: "turn-v3-done",
    name: "read",
    status: "completed",
    actionKind: "read",
    title: "读取备份清单",
    target: "backups/index.json",
    detail: {
      inputSummary: "读取 26 份历史备份记录",
      output: "total: 26\nlatest: 2026-12-30 18:20 (523 MB)\nsecond: 2026-12-30 13:59 (512 MB)",
    },
  },
  {
    attemptId: "attempt-v3-done",
    toolCallId: "call-v3-done-2",
    providerTurnId: "turn-v3-done",
    name: "command",
    status: "completed",
    actionKind: "command",
    title: "核对最近两份备份",
    detail: {
      command: "python3 scripts/check_backups.py --keep 2",
      exitCode: 0,
      output: "OK 2026-12-30_1820.tar.zst (523 MB)\nOK 2026-12-30_1359.tar.zst (512 MB)",
    },
  },
  {
    attemptId: "attempt-v3-done",
    toolCallId: "call-v3-done-3",
    providerTurnId: "turn-v3-done",
    name: "command",
    status: "completed",
    actionKind: "command",
    title: "清理旧备份",
    detail: {
      command: "python3 scripts/prune_backups.py --keep 2 --apply",
      exitCode: 0,
      output: "removed: 24 archives\nkept: 2 archives\nfreed: 552 MiB",
    },
  },
  {
    attemptId: "attempt-v3-done",
    toolCallId: "call-v3-done-4",
    providerTurnId: "turn-v3-done",
    name: "read",
    status: "completed",
    actionKind: "read",
    title: "复核目录大小",
    target: "backups/backups.html",
    detail: {
      output: "remaining: 2 archives (1.03 GiB)\ninstallers & worktree snapshots untouched.",
    },
  },
  {
    attemptId: "attempt-v3-files",
    toolCallId: "call-v3-files-1",
    providerTurnId: "turn-v3-files",
    name: "read",
    status: "completed",
    actionKind: "read",
    title: "读取组件源码",
    target: "conversation-stream.tsx",
    detail: {
      inputSummary: "检查耗时头部、过程展开和文件行结构",
    },
  },
  {
    attemptId: "attempt-v3-files",
    toolCallId: "call-v3-files-2",
    providerTurnId: "turn-v3-files",
    name: "edit",
    status: "completed",
    actionKind: "edit",
    title: "修改样式与布局",
    target: "conversation-stream-v3.tsx",
    detail: {
      additions: 48,
      deletions: 21,
      diff: "− 任务和工具共用一行\n+ 耗时始终在顶部，仅其下保留细线\n+ 任务计划与当前工具同时可见\n+ 文件列表去除上下边线",
    },
  },
  {
    attemptId: "attempt-v3-files",
    toolCallId: "call-v3-files-3",
    providerTurnId: "turn-v3-files",
    name: "command",
    status: "completed",
    actionKind: "command",
    title: "构建并检查页面",
    detail: {
      command: "pnpm storybook:build",
      exitCode: 0,
      output: "Build finished cleanly. Checked 1440x900 and 400x900.",
    },
  },
  {
    attemptId: "attempt-v3-failed",
    toolCallId: "call-v3-fail-1",
    providerTurnId: "turn-v3-failed",
    name: "read",
    status: "completed",
    actionKind: "read",
    target: "backups/index.json",
  },
  {
    attemptId: "attempt-v3-failed",
    toolCallId: "call-v3-fail-2",
    providerTurnId: "turn-v3-failed",
    name: "command",
    status: "failed",
    actionKind: "command",
    title: "校验归档完整性",
    detail: {
      command: "python3 scripts/check_backups.py --verify-readable --keep 2",
      exitCode: 2,
      errorSummary: "读取 2026-12-30_1359.tar.zst 校验和超时（示例数据）",
    },
  },
];

export const v3DecisionHistoryRecord: RuntimeRequestDecisionRecord =
  runtimeRequestDecisionRecordSchema.parse({
    requestId: "req-v3-read-backups-1812",
    runId: "run-v3-1812",
    attemptId: "attempt-v3-1812",
    kind: "approval",
    outcome: "allowed",
    approvalDecision: "accept",
    promptSummary: "已允许扫描 backups/ 目录元数据（18:12）",
    decidedBy: "user",
    decidedAt: "2026-12-30T18:12:00.000+08:00",
  });

const validatedSnapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
  thread: {
    id: "thread-v3",
    projectId: "myagent",
    worktreeId: null,
    title: "对话流 V3.1 同构候选",
    queueState: "active",
    queuePauseReason: null,
    settledAt: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    latestProvider: "codex-local",
    activeRun: null,
  },
  throughSeq: 8,
  bindings: [fixtureBinding],
  pendingRequests: [
    {
      kind: "approval",
      id: "req-v3-prune-backups",
      attemptId: "attempt-v3-approval",
      providerSessionId: "session-v3-approval",
      providerTurnId: "turn-v3-approval",
      status: "pending",
      prompt: "允许删除 24 份旧备份并释放约 552 MiB 空间吗？",
      allowedDecisions: ["accept", "decline"],
    },
  ],
  attempts: [],
  runs: [],
  requestDecisions: [v3DecisionHistoryRecord],
  history: [
    {
      status: "available",
      binding: fixtureBinding,
      value: {
        threadId: "thread-v3",
        providerThreadId: fixtureBinding.providerThreadId,
        capturedAt: BASE_TIME,
        title: "对话流 V3.1 同构候选",
        latestTurn: null,
        pendingRequests: [],
        toolCalls: rawToolCalls,
        messages: [],
      },
    },
  ],
});

const allCalls: readonly ThreadToolCall[] =
  validatedSnapshot.history?.[0]?.status === "available"
    ? validatedSnapshot.history[0].value.toolCalls
    : [];

function callsFor(attemptId: string): readonly ThreadToolCall[] {
  return allCalls.filter((call) => call.attemptId === attemptId);
}

export const v3LiveToolCall: ThreadToolCall = callsFor("attempt-v3-run")[0]!;
export const v3CompletedToolCalls: readonly ThreadToolCall[] = callsFor("attempt-v3-done");
export const v3FilesToolCalls: readonly ThreadToolCall[] = callsFor("attempt-v3-files");
export const v3FailedToolCalls: readonly ThreadToolCall[] = callsFor("attempt-v3-failed");

export const v3ApprovalRequest = validatedSnapshot.pendingRequests[0] as Extract<
  PendingRequest,
  { kind: "approval" }
>;

export const v3InitialQueuedItems: readonly QueueTrayItem[] = [
  {
    id: "q-v3-1",
    prompt: "把保留的两份备份列成清单。",
    sourceKind: "user",
    position: 0,
  },
  {
    id: "q-v3-2",
    prompt: "再标注每份备份的大小和修改时间，方便后续核对。",
    sourceKind: "user",
    position: 1,
    attachmentCount: 1,
  },
];

export const v3StoppedQueuedItems: readonly QueueTrayItem[] = [
  {
    id: "q-v3-stopped-1",
    prompt: "清理完成后输出 backups.html 摘要路径。",
    sourceKind: "user",
    position: 0,
  },
];

/* -------------------------------------------------------------------------- */
/* V3.1 Candidate 2 fixtures: member 360/400px wrap, safe refs & mixed state  */
/* -------------------------------------------------------------------------- */

export const v3Candidate2Task: Pick<
  DelegationSummary,
  "id" | "childThreadId" | "boundRunId" | "boundAttemptId"
> = {
  id: "del-v31b-807",
  childThreadId: "member-v31b-807",
  boundRunId: "run-v31b-807",
  boundAttemptId: "attempt-v31b-807",
};

/** Reproduces the exact long-list / inline-code / long-filename content from the screenshot, plus wide code & table for local-only scroll. */
export const v3ScreenshotReproMarkdown = [
  "1. 共享 `ComposerPrimaryAction` 的 `stop` 按钮在暗色模式下为浅粉红底（`--accent-danger: #E67C82`）配白图标，对比度偏弱；因不改共享原语，留待独立评审决定是否单修。",
  "2. `conversation-stream-v3.tsx` 触发 C18 行数建议（1174 行，未阻断构建）；建议人工签字后正式接线时按单轮 / 队列 / 输入拆分为子文件。",
  "3. 仅完成桌面 Chromium 离屏自查，未覆盖真机触屏、真实中文 IME 组合输入、`addon-a11y` 全量面板及隔离 Host 端到端行为。",
  "4. **`conversation-member-v1.md`** 存在预存的 `storyboards:check` 标题缺失报错，需在其原工作项改动中单独修正。",
  "",
  "路径引用核对：`apps/desktop/src/components/workbench/conversation-stream-v3-very-long-filename-boundary-check.tsx`。",
  "",
  "行号与不可用检查：`docs/work/conversation-member-v1.md:5`，缺失示例：`src/missing/not-found.ts`。",
  "",
  "```bash",
  "TMPDIR=/tmp pnpm ui:inspect --story workbench-conversation-stream-v3--member-opaque-refs-360 --viewport 360x900,400x900 --out .local/ui-inspect-v31b/member-opaque-refs-360",
  "```",
  "",
  "| 场景 ID | 主窗口 1440px | 成员侧栏 360px | 成员侧栏 400px | 内部引用处理策略 |",
  "| --- | --- | --- | --- | --- |",
  "| member-opaque-refs-360 | 对齐一致 | 无整栏横滚 | 无整栏横滚 | 全部隐藏，仅留诊断 |",
  "| member-mixed-artifacts | 对齐一致 | 无整栏横滚 | 无整栏横滚 | 仅列安全可读且去重 |",
].join("\n");

/** All entries are internal/opaque/unsafe — must render NO heading, count, placeholder, or bare ID in reading flow. */
export const v3OpaqueOnlyRefs: readonly unknown[] = [
  { nativeId: "opaque-7f9a2c", internal: true, kind: "checkpoint_pointer" },
  "2d426803-0b6f-4cfd-8ea4-5507d55ebdd1",
  "run-v31b-807",
  "attempt-v31b-807",
  "file:///etc/secret.conf",
  "sandbox:/tmp/internal-blob",
  "../outside-workspace/notes.md",
];

/** Mixed deliverables: valid, duplicate, PR link, and genuine invalid/failed path. */
export const v3MixedDeliverables: readonly DelegationDeliverable[] = [
  delegationDeliverableSchema.parse({
    kind: "file",
    ref: "docs/work/conversation-member-v1.md",
    source: "registered",
    delegationId: v3Candidate2Task.id,
    childThreadId: v3Candidate2Task.childThreadId,
    boundRunId: v3Candidate2Task.boundRunId!,
    boundAttemptId: v3Candidate2Task.boundAttemptId,
    status: "modified",
    registeredAt: BASE_TIME,
  }),
  delegationDeliverableSchema.parse({
    kind: "file",
    ref: "docs/work/conversation-member-v1.md",
    source: "checkpoint",
    delegationId: v3Candidate2Task.id,
    childThreadId: v3Candidate2Task.childThreadId,
    boundRunId: v3Candidate2Task.boundRunId!,
    boundAttemptId: v3Candidate2Task.boundAttemptId,
    status: "modified",
    registeredAt: BASE_TIME,
  }),
  delegationDeliverableSchema.parse({
    kind: "pr_link",
    ref: "https://github.com/cacayue/workloom/pull/816",
    source: "registered",
    delegationId: v3Candidate2Task.id,
    childThreadId: v3Candidate2Task.childThreadId,
    boundRunId: v3Candidate2Task.boundRunId!,
    boundAttemptId: v3Candidate2Task.boundAttemptId,
    registeredAt: BASE_TIME,
  }),
  delegationDeliverableSchema.parse({
    kind: "file",
    ref: "../outside-workspace/report.md",
    source: "registered",
    delegationId: v3Candidate2Task.id,
    childThreadId: v3Candidate2Task.childThreadId,
    boundRunId: v3Candidate2Task.boundRunId!,
    boundAttemptId: v3Candidate2Task.boundAttemptId,
    status: "added",
    registeredAt: BASE_TIME,
  }),
];

/** Mixed raw refs: duplicates of deliverables + 1 safe file + 1 safe URL + opaque internal entries. */
export const v3MixedRawRefs: readonly unknown[] = [
  "docs/work/conversation-member-v1.md",
  "https://github.com/cacayue/workloom/pull/816",
  "apps/desktop/src/components/workbench/conversation-stream-v3.tsx",
  "https://github.com/cacayue/workloom/issues/807",
  { opaque: true, providerHandle: "thr_internal_807" },
  "attempt-v31b-807",
  "file:///var/log/internal.log",
];

export const v3MixedMainPlan: LivePlan = livePlanSchema.parse([
  { step: "整理候选 1 改动与截图", status: "completed" },
  { step: "发布静态评审包与计划说明", status: "completed" },
  { step: "等待独立成员完成验收", status: "inProgress" },
]);

export const v3KnownFiles: readonly string[] = [
  "apps/desktop/src/components/workbench/conversation-stream-v3-very-long-filename-boundary-check.tsx",
  "apps/desktop/src/components/workbench/conversation-stream-v3.tsx",
  "docs/work/conversation-member-v1.md",
];

export interface V3DeniedFileTarget {
  readonly threadId: string;
  readonly path: string;
  readonly reason: string;
}

export function normalizeV3FilePath(raw: string): string {
  return raw.trim().replaceAll("\\", "/").replace(/^\.\//, "");
}

export function findV3DeniedTarget(
  path: string,
  threadId: string,
  deniedTargets?: readonly V3DeniedFileTarget[],
): V3DeniedFileTarget | undefined {
  if (!deniedTargets || deniedTargets.length === 0) return undefined;
  const normalized = normalizeV3FilePath(path);
  return deniedTargets.find(
    (item) => item.threadId === threadId && normalizeV3FilePath(item.path) === normalized,
  );
}

export function isV3UnsafePath(raw: string): boolean {
  const trimmed = raw.trim().replaceAll("\\", "/");
  if (
    !trimmed ||
    trimmed.includes("\0") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    /^[a-z][a-z\d+.-]*:/i.test(trimmed)
  ) {
    return true;
  }
  const segments = trimmed.split("/");
  return segments.some((seg) => seg === ".." || seg.toLowerCase() === ".git");
}

const OFFLINE_FILE_CONTENT: Record<string, { title: string; content: string; note: string }> = {
  "apps/desktop/src/components/workbench/conversation-stream-v3-very-long-filename-boundary-check.tsx": {
    title: "conversation-stream-v3-very-long-filename-boundary-check.tsx",
    note: "离线 Story 示例内容（非真实 Host 文件读取；用于验证长路径引用点击、键盘打开、行号定位与还焦）。",
    content: [
      "// Offline fixture preview for long path reference check",
      "export const BOUNDARY_CHECK_PATH =",
      '  "apps/desktop/src/components/workbench/conversation-stream-v3-very-long-filename-boundary-check.tsx";',
      "",
      "export function describeWrapContract() {",
      "  return {",
      '    flow: "single-inline-stream",',
      '    breakPreference: ["/", "-"],',
      "    clipFullPath: false,",
      "    keepOpenAndCopy: true,",
      "  };",
      "}",
    ].join("\n"),
  },
  "docs/work/conversation-member-v1.md": {
    title: "conversation-member-v1.md",
    note: "离线 Story 示例片段（与 V3.1 计划对应；非真实 Host 文件读取）。",
    content: [
      "# 会话与成员栏 V2：统一每轮过程、回答、成果与操作",
      "",
      "## 验收标准",
      "",
      "### V3.1 候选 2 补验：成员侧栏与混合成果",
      "- 同一轮数据在主窗口和 360/400px 成员侧栏使用相同字号、节奏、过程入口、成果与操作显隐。",
      "- 成员结果全为内部引用时无标题、计数、占位或裸 ID。",
      "- 混合时只列安全可读的有效成果并去重。",
      "- 主回答结束、成员仍在验收时，成果链接与成员进度各出现一次。",
    ].join("\n"),
  },
  "apps/desktop/src/components/workbench/conversation-stream-v3.tsx": {
    title: "conversation-stream-v3.tsx",
    note: "离线 Story 示例片段（非真实 Host 文件读取）。",
    content: [
      'import { MarkdownLinks } from "@/features/thread/markdown-links";',
      'import { MessageMarkdown } from "@/features/thread/message-markdown";',
      "",
      "// V3.1 shared turn wraps MessageMarkdown with MarkdownLinks.Provider",
      "// so InlineFileChip renders focusable <button data-file-link> controls.",
      "export function ConversationTurnV3(props: TurnProps) {",
      "  // ...shared across main session and member follow-up panes",
      "}",
    ].join("\n"),
  },
};

export function resolveV3OfflineFile(
  path: string,
  threadId: string,
  deniedTargets?: readonly V3DeniedFileTarget[],
):
  | { status: "ready"; title: string; content: string; sourceNote: string }
  | { status: "unavailable"; code?: "auth_expired" | "unsafe" | "missing"; reason: string } {
  const normalized = normalizeV3FilePath(path);
  if (isV3UnsafePath(normalized)) {
    return {
      status: "unavailable",
      code: "unsafe",
      reason: "路径越界或包含不允许访问的前缀，已拒绝打开且未伪造权限。",
    };
  }
  const denied = findV3DeniedTarget(normalized, threadId, deniedTargets);
  if (denied) {
    return {
      status: "unavailable",
      code: "auth_expired",
      reason: denied.reason,
    };
  }
  const entry = OFFLINE_FILE_CONTENT[normalized];
  if (!entry) {
    return {
      status: "unavailable",
      code: "missing",
      reason: `线程「${threadId}」的离线示例未包含该文件，未连接真实 Host。`,
    };
  }
  return {
    status: "ready",
    title: entry.title,
    content: entry.content,
    sourceNote: `线程 ${threadId} · ${entry.note}`,
  };
}

/** Builds contract-validated follow-up plan & tool calls for offline multi-turn progression. */
export function buildFollowUpFixtureData(turnSeq: number, prompt: string, isMember: boolean): {
  plan: LivePlan;
  liveTool: ThreadToolCall;
  completedCalls: readonly ThreadToolCall[];
  markdown: string;
  time: string;
} {
  const attemptId = `attempt-v3-follow-${turnSeq}`;
  const providerTurnId = `turn-v3-follow-${turnSeq}`;
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const plan = livePlanSchema.parse(
    isMember
      ? [
          { step: "核对追问上下文与成员记录", status: "completed" },
          { step: "整理补充结论并回写本轮", status: "completed" },
        ]
      : [
          { step: "校验最近两份备份与索引", status: "completed" },
          { step: "汇总本轮核对结果", status: "completed" },
        ],
  );

  const command = isMember
    ? "python3 scripts/verify_member_followup.py --check-context"
    : "python3 scripts/check_backups.py --verify-readable --keep 2";

  const liveTool: ThreadToolCall = {
    attemptId,
    toolCallId: `call-v3-follow-${turnSeq}-live`,
    providerTurnId,
    name: "command",
    status: "running",
    actionKind: "command",
    title: isMember
      ? "正在核对追问上下文与成员记录 · python3"
      : "正在校验最近两份备份 · python3",
    detail: {
      command,
      inputSummary: `围绕「${prompt.slice(0, 60)}」执行本地只读校验`,
    },
  };

  const completedCalls: readonly ThreadToolCall[] = [
    {
      attemptId,
      toolCallId: `call-v3-follow-${turnSeq}-1`,
      providerTurnId,
      name: "read",
      status: "completed",
      actionKind: "read",
      title: isMember ? "读取成员记录" : "读取备份清单",
      target: isMember ? "docs/work/conversation-member-v1.md" : "backups/index.json",
      detail: {
        inputSummary: `针对「${prompt.slice(0, 48)}」检索上下文`,
        output: isMember
          ? "loaded: member thread context and safe ref projection rules"
          : "total: 2 archives (1.03 GiB), both readable",
      },
    },
    {
      attemptId,
      toolCallId: `call-v3-follow-${turnSeq}-2`,
      providerTurnId,
      name: "command",
      status: "completed",
      actionKind: "command",
      title: isMember ? "核对补充追问结果" : "校验最近两份备份",
      detail: {
        command,
        exitCode: 0,
        output: isMember
          ? "OK member follow-up verified; previous turn preserved."
          : "OK 2026-12-30_1820.tar.zst (523 MB)\nOK 2026-12-30_1359.tar.zst (512 MB)",
      },
    },
  ];

  const markdown = isMember
    ? `已按追问「${prompt}」完成补充核对。\n\n前轮结论完整保留；本轮未改变既有安全引用过滤与成员权限规则。`
    : `已处理「${prompt}」。\n\n- 前轮回答与成果记录完整保留在上方。\n- 最近两份备份（18:20 / 13:59）可读性校验通过，未改动其他文件。`;

  return { plan, liveTool, completedCalls, markdown, time };
}
