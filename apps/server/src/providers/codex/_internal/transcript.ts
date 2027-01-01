import type { ErrorInfo, ProviderTurnId, PendingRequest } from "@workloom/contracts";
import {
  type ProviderTurnTerminalOutcome,
  type ProviderSessionToolCall,
  normalizeToolCall,
  type ProviderReadThreadSnapshotInput,
  type ProviderThreadSnapshot,
  type ProviderSessionReasoning,
  type ProviderSessionMessage,
} from "@workloom/provider-core";
import type { ClientRequestResponsesByMethod } from "../protocol.ts";
import { nowIso } from "./session-events.ts";

const codexTurnErrorCodes = new Set([
  "contextWindowExceeded", "usageLimitExceeded", "serverOverloaded", "cyberPolicy",
  "internalServerError", "unauthorized", "badRequest", "threadRollbackFailed",
  "sandboxError", "other",
]);

export function mapTurnErrorToErrorInfo(
  error: { readonly message: string; readonly codexErrorInfo?: unknown } | null | undefined,
): ErrorInfo {
  const detail = error?.codexErrorInfo;
  const code = typeof detail === "string" && codexTurnErrorCodes.has(detail) ? detail : undefined;
  return { message: "Codex 回合执行失败。", ...(code && { code }) };
}

export function mapCodexTurnTerminalOutcome(turn: {
  readonly status: "completed" | "interrupted" | "failed" | "inProgress";
  readonly error?: { readonly message: string; readonly codexErrorInfo?: unknown } | null;
}): ProviderTurnTerminalOutcome | null {
  switch (turn.status) {
    case "completed":
      return { status: "completed" };
    case "interrupted":
      return { status: "interrupted" };
    case "failed":
      return {
        status: "failed",
        error: mapTurnErrorToErrorInfo(turn.error),
      };
    case "inProgress":
      return null;
  }
}

type NativeToolItem = ClientRequestResponsesByMethod["thread/read"]["thread"]["turns"][number]["items"][number];

function toolStatus(item: NativeToolItem, phase: "running" | "completed") {
  return !("status" in item) ? phase : item.status === "completed" ? "completed"
    : item.status === "failed" || item.status === "declined" ? "failed" : "running";
}

function commandCall(item: Extract<NativeToolItem, { type: "commandExecution" }>, call: ProviderSessionToolCall, history: boolean) {
  // Older transcript items contain only name and lifecycle, without execution metadata.
  if (history && !("cwd" in item || "commandActions" in item || "aggregatedOutput" in item || "exitCode" in item)) return call;
  return normalizeToolCall(item.type, call, item.command, { command: item.command,
    ...(item.aggregatedOutput != null && { output: item.aggregatedOutput }), ...(item.exitCode != null && { exitCode: item.exitCode }) });
}

type FileChange = Extract<NativeToolItem, { type: "fileChange" }>["changes"][number];

function fileKind(kind: FileChange["kind"]): "add" | "delete" | "modify" | "rename" | undefined {
  switch (kind?.type) {
    case "add": case "delete": return kind.type;
    case "update": return kind.move_path ? "rename" : "modify";
  }
}

function diffCounts(diff: string) {
  return {
    additions: (diff.match(/^\+(?!\+\+ )/gm) ?? []).length,
    deletions: (diff.match(/^-(?!-- )/gm) ?? []).length,
  };
}

function fileCall(item: Extract<NativeToolItem, { type: "fileChange" }>, call: ProviderSessionToolCall, history: boolean) {
  if (!item.changes?.length) return history ? call : { ...call, actionKind: "edit" as const };
  const files = item.changes.map(change => {
    const kind = fileKind(change.kind);
    return { path: change.path, ...(kind && { kind }), ...(change.diff && diffCounts(change.diff)) };
  });
  const diff = item.changes.map(change => change.diff).join("\n");
  return normalizeToolCall(item.type, call, files.map(file => file.path).join(", "), { files, diff, ...diffCounts(diff) });
}

function summarizeJson(value: unknown) {
  const text = JSON.stringify(value);
  return text.length > 16384 ? text.slice(0, 16383) + "…" : text;
}

function mcpCall(item: Extract<NativeToolItem, { type: "mcpToolCall" }>, call: ProviderSessionToolCall) {
  return normalizeToolCall(item.type, call, [item.server, item.tool].filter(Boolean).join("/"), {
    ...(item.arguments !== undefined && { inputSummary: summarizeJson(item.arguments) }),
    ...((item.result ?? item.error) != null && { output: summarizeJson(item.result ?? item.error) }),
  });
}

function toolName(item: NativeToolItem) {
  if (item.type === "commandExecution") return item.command;
  return "tool" in item ? item.tool : item.type;
}

export function mapItemToToolCall(item: NativeToolItem, providerTurnId: ProviderTurnId, phase: "running" | "completed", history = false): ProviderSessionToolCall | null {
  const call: ProviderSessionToolCall = { toolCallId: item.id, providerTurnId, name: toolName(item), status: toolStatus(item, phase) };
  switch (item.type) {
    case "commandExecution": return commandCall(item, call, history);
    case "fileChange": return fileCall(item, call, history);
    case "mcpToolCall": return mcpCall(item, call);
    case "webSearch": return normalizeToolCall(item.type, call, item.query);
    case "imageView": return normalizeToolCall(item.type, call, item.path);
    case "imageGeneration": return normalizeToolCall(item.type, call, item.type);
    case "dynamicToolCall":
    case "collabAgentToolCall": return normalizeToolCall(item.type, call, item.tool);
    default: return null;
  }
}

type ReasoningParts = { summary?: readonly string[]; content?: readonly string[] };

export function reasoningText(parts: ReasoningParts) {
  return [...(parts.summary ?? []), ...(parts.content ?? [])].filter(Boolean).join("\n\n");
}

export function mapThreadSnapshot(
  input: ProviderReadThreadSnapshotInput,
  thread: ClientRequestResponsesByMethod["thread/read"]["thread"],
  pendingRequests: readonly PendingRequest[],
): ProviderThreadSnapshot {
  const reasonings: ProviderSessionReasoning[] = [];
  const messages: Array<ProviderSessionMessage> = [];
  const toolCalls: Array<ProviderSessionToolCall> = [];

  for (const turn of thread.turns) {
    for (const item of turn.items) {
      if (item.type === "reasoning") reasonings.push({ reasoningId: item.id, providerTurnId: turn.id, text: reasoningText(item), streaming: turn.status === "inProgress" });
      if (item.type === "userMessage") {
        const text = item.content
          .map((part) => (part.type === "text" ? part.text : ""))
          .join("");
        messages.push({
          messageId: item.id,
          providerTurnId: turn.id,
          role: "user",
          text,
        });
        continue;
      }
      if (item.type === "agentMessage" || item.type === "plan") {
        messages.push({
          messageId: item.id,
          providerTurnId: turn.id,
          role: "assistant",
          text: item.text,
          ...(input.purpose === "import" && {
            stage: item.type === "plan" ? "plan" : item.phase === "final_answer" ? "answer" : item.phase ? "process" : "unknown",
            complete: turn.status === "completed",
          }),
        });
        continue;
      }
      const toolCall = mapItemToToolCall(item, turn.id, turn.status === "inProgress" ? "running" : "completed", true);
      if (toolCall !== null) {
        toolCalls.push(toolCall);
      }
    }
  }

  const lastTurn = thread.turns.at(-1);
  let latestTurn: ProviderThreadSnapshot["latestTurn"] = null;
  if (lastTurn !== undefined) {
    const outcome = mapCodexTurnTerminalOutcome(lastTurn);
    latestTurn =
      outcome === null
        ? { providerTurnId: lastTurn.id, status: "running" }
        : { providerTurnId: lastTurn.id, ...outcome };
  }

  return {
    threadId: input.threadId,
    providerThreadId: input.providerThreadId,
    capturedAt: nowIso(),
    title: thread.name ?? null,
    ...(reasonings.length ? { reasonings } : {}),
    latestTurn,
    messages,
    toolCalls,
    pendingRequests,
  };
}
