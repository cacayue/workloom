import type { ThreadToolCall, ToolActionKind } from "@workloom/contracts";

const kinds: Readonly<Partial<Record<string, ToolActionKind>>> = {
  commandExecution: "command", bash: "command", fileChange: "edit", edit: "edit", write: "edit",
  fileRead: "read", read: "read", fileSearch: "search", grep: "search", find: "search",
  webSearch: "web", mcpToolCall: "mcp",
};
const verbs = { command: "执行", edit: "编辑", read: "读取", search: "搜索", web: "联网搜索", mcp: "调用", other: "调用" };

export function normalizeToolCall(type: string, call: ThreadToolCall, target: string, detail?: ThreadToolCall["detail"]): ThreadToolCall {
  const actionKind = Object.hasOwn(kinds, type) ? kinds[type] ?? "other" : "other";
  const title = (call.status === "completed" ? "已" : "") + verbs[actionKind] + " " + target;
  return { ...call, actionKind, title, target, ...(detail && { detail }) };
}
