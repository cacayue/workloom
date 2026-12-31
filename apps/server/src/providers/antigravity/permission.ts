import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, sep } from "node:path";
import { isRuntimeModeAbove, type RuntimeMode } from "@workloom/contracts";
import type { ProviderOrchestrationMcpMount, ProviderRuntimePolicy } from "@workloom/provider-core";
import type { ToolCallUpdate, RequestPermissionRequest } from "../acp/protocol/compat.ts";
import { mountedDefinitions } from "../../mcp/mcp-session-registry.ts";

export const executionModes: readonly RuntimeMode[] = ["approval-required", "full-access"];

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function isProgressUpdate(tool: ToolCallUpdate) {
  if (tool.title !== "Run update_steps" || (tool.kind != null && tool.kind !== "other")) return false;
  const input = record(tool.rawInput);
  return input !== undefined && Object.keys(input).length === 1 && Array.isArray(input.steps) &&
    input.steps.every(step => typeof record(step)?.title === "string");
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

function isInsideCheckout(root: string, path: string) {
  // Do not normalize ".." across symlinks or guess how the native tool expands a path.
  if (!path.trim() || path.includes("\0") || path.split(/[\\/]/).includes("..") ||
    (!isAbsolute(path) && /^(~|[A-Za-z][A-Za-z0-9+.-]*:)/.test(path)) ||
    (sep === "/" && path.includes("\\"))) return false;
  let candidate = isAbsolute(path) ? path : root + sep + path;
  for (;;) {
    try {
      const rel = relative(root, realpathSync.native(candidate));
      return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
      // A dangling symlink is not a new path inside its parent.
      try {
        lstatSync(candidate);
        return false;
      } catch (statError) {
        if ((statError as NodeJS.ErrnoException).code !== "ENOENT") return false;
      }
      const parent = dirname(candidate);
      if (parent === candidate) return false;
      candidate = parent;
    }
  }
}

function isCheckoutEdit(tool: ToolCallUpdate, cwd: string) {
  const input = record(tool.rawInput);
  const paths: unknown[] = [
    ...(tool.locations ?? []).map(location => location.path),
    ...["path", "filePath", "file_path"].flatMap(key => input?.[key] == null ? [] : [input[key]]),
  ];
  for (const item of tool.content ?? []) {
    if (item.type === "content") continue;
    if (item.type !== "diff") return false;
    if ("path" in item) paths.push(item.path);
    else for (const change of item.changes) {
      if (change.operation !== "add" && change.operation !== "modify") return false;
      paths.push(change.path);
    }
  }
  if (!paths.length || paths.length > 256) return false;
  try {
    const root = realpathSync.native(cwd);
    return paths.every(path => typeof path === "string" && isInsideCheckout(root, path));
  } catch {
    return false;
  }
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
  // ACP questions are handled before this callback. Never choose an answer for
  // a malformed question or a request with ambiguous approval options.
  if (tool.toolCallId.startsWith("interaction_")) return decide("deny", "invalid_question");
  if (!restricted && policy.runtimeMode === "full-access" && policy.fullAccessPolicy === "turn") {
    const choices = request.options.filter(option => option.kind === "allow_once");
    return choices.length === 1 ? decide("allow", "turn_full_access") : decide("deny", "ambiguous_options");
  }
  return scopedDisposition(policy, tool, restricted, mount);
}

// Historical full-access grants and explicit review still require per-operation checks.
function scopedDisposition(policy: ProviderRuntimePolicy, tool: ToolCallUpdate, restricted: boolean, mount?: ProviderOrchestrationMcpMount) {
  const input = record(tool.rawInput);
  const mountMatch = matchMountedTool(input, mount);
  const decide = (disposition: "allow" | "ask" | "deny", reason: string) => ({ disposition, reason, mountMatch });
  const commandKeys = ["CommandLine", "command", "command_line", "commandLine"]
    .filter(key => input && Object.hasOwn(input, key));
  if (mountMatch !== "not_mcp") {
    if (restricted) return decide("deny", "restricted_mode");
    if (mountMatch !== "matched") return decide("ask", "unverified_mcp_identity");
    if (commandKeys.length || (tool.kind != null && tool.kind !== "other" && tool.kind !== "execute") ||
        (tool.kind === "execute" && !record(input?.Arguments)) ||
        tool.content?.some(item => item.type !== "content"))
      return decide("ask", "conflicting_mcp_shape");
    return policy.runtimeMode === "full-access"
      ? decide("allow", "mounted_mcp")
      : decide("ask", "runtime_requires_approval");
  }
  // A command field must never inherit a read or edit exemption.
  if (commandKeys.length || tool.kind === "execute") {
    if (restricted) return decide("deny", "restricted_mode");
    const command = commandKeys.length === 1 ? input?.[commandKeys[0]!] : undefined;
    if (tool.kind !== "execute" || typeof command !== "string" || !command.trim())
      return decide("ask", "unverified_command");
    return policy.runtimeMode === "full-access"
      ? decide("allow", "explicit_command")
      : decide("ask", "runtime_requires_approval");
  }
  const observational = tool.kind === "read" || tool.kind === "search" || tool.kind === "think" || isProgressUpdate(tool);
  if (observational) return decide("allow", "observational");
  if (restricted) return decide("deny", "restricted_mode");
  if (policy.runtimeMode !== "full-access") return decide("ask", "runtime_requires_approval");
  if (tool.kind === "edit" && isCheckoutEdit(tool, policy.cwd)) return decide("allow", "checkout_edit");
  // A deletion, move, external change or unknown operation still needs a decision.
  return decide("ask", "unknown_operation");
}
