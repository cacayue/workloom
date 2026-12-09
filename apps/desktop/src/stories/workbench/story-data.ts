import { CODEX_REASONING_OPTION_ID } from "@workloom/contracts";
import type { Attempt, FirstExecutionContext, PendingRequest, ServerProvider, ThreadSummary } from "@workloom/contracts";

export const storyOption = "实付金额";
export const storyQuestion = "请填写复核备注";
export const storyReply = "已定位退款上限，正在比对入账凭证…";
export const storyRunError = "读取凭证时连接中断";
export const at = "2026-11-30T08:00:00Z";
export const project = { id: "cafe", name: "66Cafe", status: "active", workspaceRoot: "/workspace/cafe", repositoryIdentity: null };
export const slot = { id: "wt-1", projectId: project.id, checkoutPath: "/workspace/refund", readonly: false,
  git: { branch: "fix/partial-refund", head: null, locked: false, prunable: false } };
export const provider: ServerProvider = {
  instanceId: "codex", displayName: "Codex", driver: "codex", enabled: true, installed: true, version: "1.0",
  status: "ready", auth: { status: "authenticated" }, checkedAt: at, skills: [], slashCommands: [], supportedRuntimeModes: ["read-only", "approval-required", "auto"],
  models: [{ slug: "gpt-5.4", name: "GPT-5.4", isCustom: false, isDefault: true, capabilities: { optionDescriptors: [
    { type: "select", role: "reasoning", id: CODEX_REASONING_OPTION_ID, label: "推理强度", options: [{ id: "medium", label: "中", isDefault: true }, { id: "high", label: "高" }] },
  ] } }],
};
export const binding = { instanceId: "codex", providerThreadId: "review" };
export const busy = { runId: "run-2", status: "running" } as const;
export const row: ThreadSummary = { id: "refund", projectId: project.id, worktreeId: slot.id, title: "核对部分退款的入账规则",
  queueState: "active", queuePauseReason: null, settledAt: null, createdAt: at, updatedAt: at, latestProvider: "codex", activeRun: null };
const requestFields = { attemptId: "attempt-2", id: "request", providerSessionId: "review", providerTurnId: "turn-2", status: "pending" } as const;
export const approval: PendingRequest = { ...requestFields, kind: "approval", prompt: "允许读取退款规则与结算凭证吗？", allowedDecisions: ["accept", "acceptForSession", "decline"] };
export const question: PendingRequest = { ...requestFields, kind: "user_input", questions: [
  { id: "basis", header: "结算口径", prompt: "选择对应的入账依据", options: [{ id: "paid", label: storyOption }, { id: "listed", label: "商品原价" }] },
  { id: "note", prompt: storyQuestion },
] };

export const earlier = "2026-11-28T07:00:00Z";
export const providersByState = (["ready", "warning", "error", "disabled"] as const).map(status => ({
  ...provider, status, instanceId: status === "ready" ? provider.instanceId : "codex-" + status,
  displayName: status === "ready" ? provider.displayName : "Codex · " + status,
  enabled: status !== "disabled",
}));
export function context(model: string): FirstExecutionContext {
  return { projectId: project.id, worktreeId: slot.id, checkout: { root: slot.checkoutPath, branch: slot.git.branch, head: null },
    selection: { instanceId: provider.instanceId, model }, policy: { cwd: slot.checkoutPath, runtimeMode: "auto", interactionMode: "default" } };
}
export const historyAttempts: readonly Attempt[] = [1, 2].map(n => ({
  ...binding, id: "attempt-" + n, runId: "run-" + n, dispatchedAt: n === 1 ? earlier : at,
  dispatch: { kind: "possiblyDelivered", loss: null },
  native: { kind: "identified", turnId: "turn-" + n, startedAt: n === 1 ? earlier : at },
}));
