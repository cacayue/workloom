import {
  livePlanSchema,
  threadLiveStreamEventSchema,
  type LivePlan,
  type PendingRequest,
  type ThreadToolCall,
} from "@workloom/contracts";

export type ScenarioId =
  | "running"
  | "waiting"
  | "finalizing"
  | "completed"
  | "partial-success"
  | "stopped"
  | "failed"
  | "retry-isolation"
  | "no-plan"
  | "late-update"
  | "plan-revision";

export interface TraceEntry {
  readonly id: string;
  readonly kind: "call" | "boundary";
  readonly stepNumber?: number;
  readonly boundaryKind?: "approval" | "member";
  readonly boundaryLabel?: string;
  readonly memberName?: string;
  readonly call?: ThreadToolCall;
}

export interface MarkdownBlockItem {
  readonly id: string;
  readonly markdown: string;
}

export interface AttemptRecord {
  readonly attemptId: string;
  readonly runStatus: "running" | "finalizing" | "succeeded" | "failed" | "stopped";
  readonly planRevision: number;
  readonly elapsedLabel: string;
  readonly plan: LivePlan;
  readonly summaryNote: string;
}

export const INITIAL_PROSE_BLOCKS: readonly MarkdownBlockItem[] = [
  {
    id: "prose-intro",
    markdown:
      "已定位退款导出 CSV 超时的主因：批量查询未设置 `statement_timeout`，且翻页仍使用大偏移 `OFFSET`，在数据量超过 10 万行时容易拖慢连接池。",
  },
];

export const EXTRA_PROSE_BLOCK: MarkdownBlockItem = {
  id: "prose-extra-1",
  markdown:
    "补充核对：导出任务应改为按 `(created_at, id)` 游标分批读取，每批 5000 行并附带单批超时与重试上限，避免单次慢查询阻塞整个账务队列。",
};

export const EXTRA_TABLE_BLOCK: MarkdownBlockItem = {
  id: "prose-table-1",
  markdown: `| 环节 | 当前做法 | 建议调整 |
| --- | --- | --- |
| 分页查询 | 大偏移 OFFSET | 按 \`(created_at, id)\` 游标分批 |
| 查询超时 | 未配置上限 | 单批设置 \`statement_timeout = 30s\` |
| 异常重试 | 失败后整表重跑 | 仅重试失败批次，上限 3 次 |`,
};

export const FINAL_ANSWER_BLOCK: MarkdownBlockItem = {
  id: "prose-final",
  markdown:
    "排查已完成：查询超时防护缺失和 `OFFSET` 分页是主要瓶颈。改动建议与验证结果已整理，后续可按批次展开查看具体调用。",
};

export const PLAN_RUNNING_1_OF_5: LivePlan = livePlanSchema.parse([
  { step: "读取退款导出链路与慢查询日志", status: "completed" },
  { step: "梳理游标分页与超时保护方案", status: "inProgress" },
  { step: "复核查询超时配置检索结果", status: "pending" },
  { step: "整理前后方案对照表", status: "pending" },
  { step: "汇总排查结论与改动范围", status: "pending" },
]);

export const PLAN_STOPPED_2_OF_5: LivePlan = livePlanSchema.parse([
  { step: "读取退款导出链路与慢查询日志", status: "completed" },
  { step: "梳理游标分页与超时保护方案", status: "completed" },
  { step: "复核查询超时配置检索结果", status: "inProgress" },
  { step: "整理前后方案对照表", status: "pending" },
  { step: "汇总排查结论与改动范围", status: "pending" },
]);

export const PLAN_PARTIAL_3_OF_5: LivePlan = livePlanSchema.parse([
  { step: "读取退款导出链路与慢查询日志", status: "completed" },
  { step: "梳理游标分页与超时保护方案", status: "completed" },
  { step: "复核查询超时配置检索结果", status: "completed" },
  { step: "整理前后方案对照表", status: "inProgress" },
  { step: "汇总排查结论与改动范围", status: "pending" },
]);

export const PLAN_COMPLETED_5_OF_5: LivePlan = livePlanSchema.parse([
  { step: "读取退款导出链路与慢查询日志", status: "completed" },
  { step: "梳理游标分页与超时保护方案", status: "completed" },
  { step: "复核查询超时配置检索结果", status: "completed" },
  { step: "整理前后方案对照表", status: "completed" },
  { step: "汇总排查结论与改动范围", status: "completed" },
]);

/** Revision v2 removes an obsolete step so denominator becomes 4 instead of accumulating 6. */
export const PLAN_REVISED_1_OF_4: LivePlan = livePlanSchema.parse([
  { step: "读取退款导出链路与慢查询日志", status: "completed" },
  { step: "合并游标分页与超时配置复核", status: "inProgress" },
  { step: "整理前后方案对照表", status: "pending" },
  { step: "汇总排查结论与改动范围", status: "pending" },
]);

/** Retry attempt-2 uses its own 3-step plan and never inherits attempt-1's 2/5 denominator. */
export const PLAN_RETRY_ATTEMPT2_0_OF_3: LivePlan = livePlanSchema.parse([
  { step: "重跑退款查询超时检索", status: "inProgress" },
  { step: "核对联合索引命中情况", status: "pending" },
  { step: "整理重试验证结果", status: "pending" },
]);

export const PLAN_RETRY_ATTEMPT2_1_OF_3: LivePlan = livePlanSchema.parse([
  { step: "重跑退款查询超时检索", status: "completed" },
  { step: "核对联合索引命中情况", status: "inProgress" },
  { step: "整理重试验证结果", status: "pending" },
]);

const validatedApprovalEvent = threadLiveStreamEventSchema.parse({
  type: "live.request",
  threadId: "refund",
  pendingRequests: [
    {
      id: "req-reply-b1-1",
      attemptId: "attempt-1",
      providerSessionId: "session-refund-b1",
      providerTurnId: "turn-2",
      status: "pending",
      kind: "approval",
      prompt: "允许读取 docs/plans/refund-export.md 的补充章节吗？",
      allowedDecisions: ["accept", "decline"],
    },
  ],
});
export const APPROVAL_REQUEST: PendingRequest =
  validatedApprovalEvent.type === "live.request"
    ? validatedApprovalEvent.pendingRequests[0]!
    : (() => {
        throw new Error("Expected live.request fixture");
      })();

export function buildTraceEntries(options: {
  step5Failed: boolean;
  step11Status: "running" | "completed" | "failed" | "declined";
}): TraceEntry[] {
  const mkCall = (raw: {
    id: string;
    name: string;
    actionKind: ThreadToolCall["actionKind"];
    status: ThreadToolCall["status"];
    target: string;
    command?: string;
    inputSummary?: string;
    output?: string;
    diff?: string;
    exitCode?: number;
  }): ThreadToolCall => {
    const validated = threadLiveStreamEventSchema.parse({
      type: "live.tool_call",
      threadId: "refund",
      runId: "run-2",
      attemptId: "attempt-1",
      toolCall: {
        toolCallId: raw.id,
        providerTurnId: "turn-2",
        name: raw.name,
        status: raw.status,
        ...(raw.actionKind ? { actionKind: raw.actionKind } : {}),
        target: raw.target,
        detail: {
          ...(raw.command !== undefined ? { command: raw.command } : {}),
          ...(raw.inputSummary !== undefined ? { inputSummary: raw.inputSummary } : {}),
          ...(raw.output !== undefined ? { output: raw.output } : {}),
          ...(raw.diff !== undefined ? { diff: raw.diff } : {}),
          ...(raw.exitCode !== undefined ? { exitCode: raw.exitCode } : {}),
        },
      },
    });
    if (validated.type !== "live.tool_call") throw new Error("Expected live.tool_call fixture");
    return validated.toolCall;
  };

  return [
    {
      id: "e-1",
      kind: "call",
      stepNumber: 1,
      call: mkCall({
        id: "call-1",
        name: "read",
        actionKind: "read",
        status: "completed",
        target: "docs/plans/refund-export.md",
        inputSummary: "读取退款导出设计说明",
        output: "已读取 86 行，导出上限为单次 5000 行。",
      }),
    },
    {
      id: "e-2",
      kind: "call",
      stepNumber: 2,
      call: mkCall({
        id: "call-2",
        name: "read",
        actionKind: "read",
        status: "completed",
        target: "src/billing/refund-export.ts",
        inputSummary: "检查导出任务主流程",
        output: "已读取 142 行，发现仍使用 OFFSET 循环分页。",
      }),
    },
    {
      id: "e-3",
      kind: "call",
      stepNumber: 3,
      call: mkCall({
        id: "call-3",
        name: "read",
        actionKind: "read",
        status: "completed",
        target: "src/billing/refund-query.ts",
        inputSummary: "检查账务查询拼接与超时设置",
        output: "已读取 98 行，未设置单批查询超时。",
      }),
    },
    {
      id: "e-4",
      kind: "call",
      stepNumber: 4,
      call: mkCall({
        id: "call-4",
        name: "bash",
        actionKind: "command",
        status: "completed",
        target: "ls src/billing",
        command: "ls src/billing",
        exitCode: 0,
        output: "refund-export.ts  refund-query.ts  refund-types.ts  reconcile.ts",
      }),
    },
    {
      id: "e-5",
      kind: "call",
      stepNumber: 5,
      call: mkCall({
        id: "call-5",
        name: "bash",
        actionKind: "command",
        status: options.step5Failed ? "failed" : "completed",
        target: "rg -n 'statement_timeout' src/billing",
        command: "rg -n 'statement_timeout' src/billing",
        exitCode: options.step5Failed ? 1 : 0,
        inputSummary: "检查账务查询是否配置单批超时上限",
        output: options.step5Failed
          ? "ERROR: 未在 src/billing 中找到 statement_timeout 配置，慢查询可能长期占用连接。"
          : "src/billing/refund-query.ts:44: SET LOCAL statement_timeout = '30s'",
      }),
    },
    {
      id: "e-6",
      kind: "call",
      stepNumber: 6,
      call: mkCall({
        id: "call-6",
        name: "read",
        actionKind: "read",
        status: "completed",
        target: "src/billing/refund-types.ts",
        inputSummary: "核对导出游标与批次状态类型",
        output: "BatchCursor 仅含 page 字段，需补充 createdAt 与 id。",
      }),
    },
    {
      id: "b-approval",
      kind: "boundary",
      boundaryKind: "approval",
      boundaryLabel: "已允许读取补充章节",
    },
    {
      id: "e-7",
      kind: "call",
      stepNumber: 7,
      call: mkCall({
        id: "call-7",
        name: "read",
        actionKind: "read",
        status: "completed",
        target: "src/billing/reconcile.ts",
        inputSummary: "核对对账汇总与导出字段一致性",
        output: "已读取 118 行，汇总口径按 refund_id 去重。",
      }),
    },
    {
      id: "e-8",
      kind: "call",
      stepNumber: 8,
      call: mkCall({
        id: "call-8",
        name: "read",
        actionKind: "read",
        status: "completed",
        target: "docs/guides/refund-export.md",
        inputSummary: "核对导出重试与告警说明",
        output: "已记录失败批次独立重试规则。",
      }),
    },
    {
      id: "b-member",
      kind: "boundary",
      boundaryKind: "member",
      memberName: "代码复核",
      boundaryLabel: "代码复核",
    },
    {
      id: "e-9",
      kind: "call",
      stepNumber: 9,
      call: mkCall({
        id: "call-9",
        name: "edit",
        actionKind: "edit",
        status: "completed",
        target: "src/billing/refund-query.ts",
        inputSummary: "补充游标分页与单批超时保护",
        diff: "- OFFSET $offset LIMIT $limit\n+ WHERE (created_at, id) > ($cursorAt, $cursorId) LIMIT $limit",
        output: "已更新查询分页语句。",
      }),
    },
    {
      id: "e-10",
      kind: "call",
      stepNumber: 10,
      call: mkCall({
        id: "call-10",
        name: "edit",
        actionKind: "edit",
        status: "completed",
        target: "src/billing/refund-export.ts",
        inputSummary: "调整批次失败重试上限为 3 次",
        diff: "- retryWholeExport()\n+ retryFailedBatch({ maxRetries: 3 })",
        output: "已更新重试处理逻辑。",
      }),
    },
    {
      id: "e-11",
      kind: "call",
      stepNumber: 11,
      call: mkCall({
        id: "call-11",
        name: "bash",
        actionKind: "command",
        status: options.step11Status,
        target: "pnpm --filter billing test:export",
        command: "pnpm --filter billing test:export",
        ...(options.step11Status === "completed"
          ? { exitCode: 0, output: "12 passed (3.4s)" }
          : {}),
        ...(options.step11Status === "declined" ? { output: "已随当前尝试停止。" } : {}),
        inputSummary: "运行退款导出检查",
      }),
    },
  ];
}
