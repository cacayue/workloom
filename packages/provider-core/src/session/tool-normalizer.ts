import type { ThreadToolCall, ToolActionKind } from "@workloom/contracts";

const kinds: Readonly<Partial<Record<string, ToolActionKind>>> = {
  commandExecution: "command", bash: "command", fileChange: "edit", edit: "edit", write: "edit",
  fileRead: "read", read: "read", fileSearch: "search", grep: "search", find: "search",
  webSearch: "web", mcpToolCall: "mcp",
};
export function normalizeToolCall(type: string, call: ThreadToolCall, target: string, detail?: ThreadToolCall["detail"]): ThreadToolCall {
  const actionKind = Object.hasOwn(kinds, type) ? kinds[type] ?? "other" : "other";
  return { ...call, actionKind, target, ...(detail && { detail }) };
}
