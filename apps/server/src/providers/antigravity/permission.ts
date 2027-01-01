import { isRuntimeModeAbove, type RuntimeMode } from "@workloom/contracts";
import type { ProviderOrchestrationMcpMount, ProviderRuntimePolicy } from "@workloom/provider-core";
import type { ToolCallUpdate, RequestPermissionRequest } from "../acp/protocol/compat.ts";
import { mountedDefinitions } from "../../mcp/mcp-session-registry.ts";

export const executionModes: readonly RuntimeMode[] = ["approval-required", "full-access"];
const ordinaryToolKinds = new Set(["read", "edit", "delete", "move", "search", "execute", "think", "fetch"]);

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

// agy uses the same structured identity for MCP proxy calls classified as execute.
// Display titles and tool arguments are not identity sources.
function matchMountedTool(input: Record<string, unknown> | undefined, mount: ProviderOrchestrationMcpMount | undefined) {
  if (!input || (!Object.hasOwn(input, "ServerName") && !Object.hasOwn(input, "ToolName"))) return "not_mcp";
  const { ServerName: server, ToolName: tool } = input;
  if (typeof server !== "string" || !server.trim() || typeof tool !== "string" || !tool.trim())
    return "incomplete_identity";
  if (!mount) return "no_active_mount";
  const definitions = mountedDefinitions(mount);
  if (!definitions) return "no_active_mount";
  if (server !== mount.serverName) return "server_mismatch";
  if (!definitions.some(definition => definition.name === tool)) return "tool_not_mounted";
  return "matched";
}

export function permissionDisposition(
  policy: ProviderRuntimePolicy,
  request: RequestPermissionRequest,
  tool: ToolCallUpdate,
  mount?: ProviderOrchestrationMcpMount,
) {
  const restricted = policy.runtimeMode === "read-only" || policy.interactionMode === "plan";
  const decide = (disposition: "allow" | "ask" | "deny", reason: string) => ({ disposition, reason });
  if (isRuntimeModeAbove(policy.runtimeMode, policy.maxRuntimeMode)) return decide("deny", "parent_ceiling");
  if (tool.kind === "switch_mode") return decide("deny", "mode_switch");
  if (request.options.some(option => option._meta?.["agy.security.warning"] != null))
    return decide(restricted ? "deny" : "ask", "native_warning");
  if (request.subject != null && request.subject.type !== "tool_call")
    return decide(restricted ? "deny" : "ask", "unsupported_subject");
  // ACP handles valid questions before this callback. Reject malformed questions here.
  if (tool.toolCallId.startsWith("interaction_")) return decide("deny", "invalid_question");
  if (restricted) return decide("deny", "restricted_mode");
  const mountMatch = matchMountedTool(record(tool.rawInput), mount);
  const result = (disposition: "allow" | "ask" | "deny", reason: string) => ({ ...decide(disposition, reason), mountMatch });
  if (mountMatch !== "not_mcp" && mountMatch !== "matched") return result("ask", "unverified_mcp_identity");
  if (policy.runtimeMode !== "full-access") return result("ask", "runtime_requires_approval");
  const ordinary = mountMatch === "matched"
    ? tool.kind == null || tool.kind === "other" || tool.kind === "execute"
    : tool.kind != null && ordinaryToolKinds.has(tool.kind);
  if (!ordinary) return result("ask", "unknown_tool_kind");
  const choices = request.options.filter(option => option.kind === "allow_once");
  if (choices.length !== 1 || !choices[0]?.optionId.trim() ||
      request.options.filter(option => option.optionId === choices[0]?.optionId).length !== 1)
    return result("deny", "ambiguous_options");
  return result("allow", "full_access");
}
