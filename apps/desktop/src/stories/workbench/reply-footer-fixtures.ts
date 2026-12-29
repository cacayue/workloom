import {
  runDetailsQuerySchema, type RunDetailsPage, type ThreadSnapshotWithHistory, type ThreadToolCall,
} from "@workloom/contracts";
import { at, context, earlier } from "./story-data";

export type FooterScene = "approval" | "running" | "complete" | "failed" | "cancelled" | "queued" | "read-error";

export const firstPrompt = "更新部分退款规则，写明剩余可退额度和失败后的处理。";
export const nextPrompt = "请对照入账凭证复核规则，再检查导出索引。";
export const shortReply = "已复核入账凭证。退款上限与实际支付额一致；本轮未改文件。";
export const partialReply = "已更新余额计算。导出索引尚未核对，当前变更可以先审阅。";

export const longReply = [
  "已更新部分退款说明。上限取实付金额，扣除已退款和仍在处理中的金额。",
  "### 剩余可退额度",
  "金额统一以分计算，校验应当在提交请求前执行。已经退款的金额不能再次进入额度，在途退款也要先预留；只有支付渠道返回明确失败时，才释放对应预留。这样同一笔订单不会因为两次请求到达的顺序不同而得到不同上限。",
  "### 订单原件与流水",
  "以结算凭证记录的真实支付额为准，不用商品原价或促销前的标价补算。平台补贴与商家优惠必须按实际入账拆开核对，尤其是组合支付：每个支付渠道都有自己的可退额度，不能把一个渠道的余额转移给另一个渠道。",
  "### 两笔退款并发",
  "如果第一笔退款已受理但尚未到账，第二笔退款仍需扣除第一笔预留。读取额度之后、发送退款之前要重新核对预留状态。对于超时但没有明确结果的请求，保留流水号和待确认标记，不能按失败自动重试，否则原请求迟到成功时会发生重复退款。",
  "### 计算示例",
  "```ts\nconst refundable = paid - refunded - pending;\n```",
  "| 实付 | 已退 | 在途 | 可退 |\n| --- | --- | --- | --- |\n| ¥100 | ¥20 | ¥30 | ¥50 |",
  "### 失败与恢复",
  "渠道返回明确拒绝后释放预留，同时在原流水记录失败原因。请求发出后若没有收到回执，先回查原请求，不重新扣除退款额度。值班人应当能用订单编号和退款单号核对同一条流水，也能看出最后一个已确认的时刻。",
  "### 核对历史记录",
  "复核这条规则时，应选取跨日清算、拆分渠道和部分退款三个样本。跨日样本检查归档日期与请求日期是否分开记录；拆分渠道样本检查返款账户；部分退款样本同时核对已退金额与预留金额，确保不会因为重开订单页面而丢失进行中的状态。",
  "### 导出前的检查",
  "导出明细要保留退款单标识、原支付渠道、实退金额和结算状态。展示面只翻译面向用户的状态文案，不应该回写原始状态码。审阅差异时重点查看口径与证据来源，确认文件结果归属于本轮，而不是下一轮对账任务。",
  "### 交接限制",
  "本次只改规则说明，没有执行真实退款，也没有重新写入任何历史账单。落地代码与导出校验必须另行验证；如果样本中存在处理中但没有请求标识的行，应保留原记录并交给结算负责人确认，不以手工补写状态来消除差异。",
  "### 复核顺序",
  "先按订单号找原凭证，再用退款单号核对金额与渠道。对于并发请求，按渠道确认顺序校对预留流水；对于跨日请求，再比对两个日期。只有三个读回都能指向原单，才确认规则与实际数据相符。",
  "### 待签字范围",
  "下一轮需要复核凭证和导出索引。复核是单独的尝试，本轮文件和耗时保持原样；对照时记下两个回合的标识，以免后发的凭证结果被误读成本轮已经做过的检查。",
  "全文末尾：原始规则与恢复说明已随本轮变更留存。",
].join("\n\n");

const withDuration = (start: string, ms: number) => new Date(Date.parse(start) + ms).toISOString();
const check: ThreadToolCall = {
  providerTurnId: "turn-1", toolCallId: "write-rules", name: "edit_file", actionKind: "edit",
  target: "rules/refund.md", status: "completed", detail: {
    output: "已保存剩余可退额度与恢复规则。", files: [{ path: "rules/refund.md", kind: "add", additions: 1 }],
  },
};
const partial: ThreadToolCall = {
  ...check, providerTurnId: "turn-2", toolCallId: "write-balance", target: "src/balance.ts", detail: {
    output: "已保存余额计算。", files: [{ path: "src/balance.ts", kind: "rename", additions: 1, deletions: 1 }],
  },
};
const failed: ThreadToolCall = {
  providerTurnId: "turn-2", toolCallId: "check-export", name: "read_file", actionKind: "read",
  target: "docs/export-index.md", status: "failed", detail: { output: "导出索引暂不可读，余额计算变更已保留。" },
};

const recoveredCalls: ThreadToolCall[] = [
  "rules/refund.md", "payments.csv", "refunds.csv", "pending.csv", "docs/ledger.md",
  "docs/export-index.md", "docs/export-index.md", "docs/export-index.md",
].map((target, index) => {
  const error = index === 5 || index === 6;
  return {
    ...failed, target, ...(error && { readRecovered: true as const }), toolCallId: "verify-" + (index + 1), status: error ? "failed" : "completed",
    detail: { output: error ? "读取导出索引超时。" : "已读取 " + target },
  };
});

export function footerHistory(snapshot: ThreadSnapshotWithHistory, scene: FooterScene, recovered = false): ThreadSnapshotWithHistory {
  const runs = snapshot.runs.map(run => "finishedAt" in run ? { ...run,
    finishedAt: run.id === "run-1" ? withDuration(earlier, 91370) : withDuration(at, 3780),
    ...(run.id === "run-2" && run.status === "failed" && {
      error: { ...run.error, message: "导出索引暂不可读，余额计算变更已保留。" },
    }),
  } : run);
  const terminal = runs.some(run => run.id === "run-2" && "finishedAt" in run);
  const failure = terminal && scene === "failed";
  const changes = recovered ? recoveredCalls : terminal && (failure || scene === "cancelled") ? [partial, ...(failure ? [failed] : [])] : [];
  return {
    ...snapshot, runs,
    timelineByRun: {
      "run-1": [{ kind: "tool_call", seq: 1, refId: check.toolCallId, startedAt: earlier }],
      ...(changes.length > 0 && { "run-2": changes.map((call, index) => ({
        kind: "tool_call" as const, seq: index + 2, refId: call.toolCallId, startedAt: at,
      })) }),
    },
    attempts: snapshot.attempts.map(attempt => {
      const run = runs.find(row => row.id === attempt.runId);
      return run && "finishedAt" in run ? { ...attempt, native: {
        kind: "terminal", turnId: run.id === "run-1" ? "turn-1" : "turn-2",
        startedAt: run.createdAt, endedAt: run.finishedAt, observedAt: run.finishedAt,
        outcome: run.status === "cancelled" ? "cancelled" : run.status === "failed" ? "failed" : "completed",
      } } : attempt;
    }),
    plansByAttempt: {
      "attempt-1": { runId: "run-1", attemptId: "attempt-1", revision: 2, updatedAt: runs[0]!.createdAt, plan: [
        { step: "核对实付、已退与在途退款", status: "completed" },
        { step: "更新退款规则与恢复说明", status: "completed" },
      ] },
      ...(terminal && scene !== "complete" && { "attempt-2": {
        runId: "run-2", attemptId: "attempt-2", revision: 1, updatedAt: at, plan: [
          { step: "更新余额计算", status: "completed" },
          { step: "核对导出索引", status: "pending" },
        ],
      } }),
    },
    history: snapshot.history?.map(entry => entry.status === "available" ? { ...entry, value: {
      ...entry.value,
      messages: entry.value.messages.filter(message => message.messageId !== "a2" || terminal).flatMap(message =>
        recovered && message.messageId === "a2" ? [
          { ...message, messageId: "checking", stage: "process" as const, text: "正在核对导出索引。" },
          { ...message, stage: "answer" as const },
        ] : [message]),
      toolCalls: [check, ...changes],
    } } : entry) ?? [],
  };
}

export function footerInputs(threadId: string) {
  return [firstPrompt, nextPrompt].map((prompt, index) => {
    const createdAt = index ? at : earlier;
    const { policy, selection } = context(index ? "gpt-5.4" : "gpt-5.3");
    return {
      id: "input-" + (index + 1), threadId, prompt, deliveryMode: "auto" as const,
      createdAt, updatedAt: createdAt, targetRunId: null, position: 0, sourceKind: "user" as const,
      continuation: null, policy, selection, attachments: [], lastPreflightError: null, status: "dispatched" as const,
    };
  });
}

export function footerDetails(query: unknown, scene: FooterScene): RunDetailsPage {
  const { by, id } = runDetailsQuerySchema.parse(query);
  const historical = by === "run" && id === "run-1";
  const current = by === "run" && id === "run-2";
  const attemptId = historical ? "attempt-1" : "attempt-2";
  const inputId = historical ? "input-1" : "input-2";
  return { mode: "replace", throughSeq: 2, cursor: id + ":end", hasMore: false, gaps: [],
    entries: historical || current ? [
      { key: "run:" + id, fact: { id, input_id: inputId, status: historical || scene === "complete" ? "succeeded" : scene } },
      { key: "attempt:" + attemptId, fact: { id: attemptId, run_id: id } },
    ] : [], firstToken: [], timings: [], clickToVisible: [],
  };
}
