import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, sep } from "node:path";
import { isRuntimeModeAbove, type RuntimeMode } from "@workloom/contracts";
import type { ProviderOrchestrationMcpMount, ProviderRuntimePolicy } from "@workloom/provider-core";
import type { ToolCallUpdate, RequestPermissionRequest } from "../acp/protocol/compat.ts";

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

function isMountedTool(tool: ToolCallUpdate, mount: ProviderOrchestrationMcpMount | undefined) {
  if (!mount || (tool.kind != null && tool.kind !== "other")) return false;
  const input = record(tool.rawInput);
  return input?.ServerName === mount.serverName && typeof input.ToolName === "string" &&
    tool.title === "MCP Tool " + input.ToolName && mount.tools.includes(input.ToolName);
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
): "allow" | "ask" | "deny" {
  if (isRuntimeModeAbove(policy.runtimeMode, policy.maxRuntimeMode) || tool.kind === "switch_mode") return "deny";
  const restricted = policy.runtimeMode === "read-only" || policy.interactionMode === "plan";
  const input = record(tool.rawInput);
  if (request.subject != null && request.subject.type !== "tool_call")
    return restricted ? "deny" : "ask";
  const warned = request.options.some(option => option._meta?.["agy.security.warning"] != null);
  const commandKeys = ["CommandLine", "command", "command_line", "commandLine"]
    .filter(key => input && Object.hasOwn(input, key));
  // A command field must never inherit a read or edit exemption.
  if (commandKeys.length || tool.kind === "execute") {
    if (restricted) return "deny";
    const command = commandKeys.length === 1 ? input?.[commandKeys[0]!] : undefined;
    if (tool.kind === "execute" && typeof command === "string" && command.trim() &&
        policy.runtimeMode === "full-access" && !warned) return "allow";
    return "ask";
  }
  const observational = tool.kind === "read" || tool.kind === "search" || tool.kind === "think" || isProgressUpdate(tool);
  if (observational && !warned) return "allow";
  if (restricted) return "deny";
  if (warned || policy.runtimeMode !== "full-access") return "ask";
  if (isMountedTool(tool, mount) || (tool.kind === "edit" && isCheckoutEdit(tool, policy.cwd))) return "allow";
  // A deletion, move, external change or unknown operation still needs a decision.
  return "ask";
}
