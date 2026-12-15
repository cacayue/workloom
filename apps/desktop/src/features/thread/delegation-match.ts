import type { DelegationSummary, ThreadToolCall } from "@workloom/contracts";

export function matchTask(call: ThreadToolCall, runId: string, tasks: readonly DelegationSummary[]) {
  if (call.status !== "completed" || call.name !== "agent_spawn" || !call.detail?.output) return;
  let value: unknown;
  try {
    value = JSON.parse(call.detail.output);
    if (value && typeof value === "object" && "content" in value && Array.isArray(value.content)) {
      if ("isError" in value && value.isError) return;
      const block = value.content[0];
      value = "structuredContent" in value && value.structuredContent
        ? value.structuredContent
        : block?.type === "text" && typeof block.text === "string" ? JSON.parse(block.text) : undefined;
    }
  } catch {
    return;
  }
  if (!value || typeof value !== "object" || !("delegationId" in value) || !("childThreadId" in value)) return;
  return tasks.find(task => task.parentRunId === runId && task.id === value.delegationId &&
    task.childThreadId === value.childThreadId);
}
