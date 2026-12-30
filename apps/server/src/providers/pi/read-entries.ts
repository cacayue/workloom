import type { ProviderReadThreadSnapshotInput, ProviderThreadSnapshot } from "@workloom/provider-core";
import { readCallKeys } from "../../shared/read-outcomes.ts";
import { orderedImportTools } from "../../shared/ordered-import-tools.ts";
import { piReadTarget } from "./read-target.ts";
import { list, record, task, type Rpc } from "./rpc.ts";
import { textContent } from "./turn.ts";
import { stripHostContextBlocks } from "../../shared/host-context-blocks.ts";

function userText(raw: string) {
  const withoutSkill = raw.replace(
    /^(?:<skill name="[^"]+" location="[^"]+">[\s\S]*?\n<\/skill>\r?\n\r?\n)+/u,
    "",
  );
  return stripHostContextBlocks(withoutSkill);
}

export function readEntries(rpc: Rpc, thread: ProviderReadThreadSnapshotInput,
  liveState: () => Pick<ProviderThreadSnapshot, "latestTurn" | "pendingRequests">) {
  return task(async (): Promise<ProviderThreadSnapshot> => {
    const data = await rpc.call("get_entries");
    let ordinal = 0;
    let index = 0;
    const messages: ProviderThreadSnapshot["messages"][number][] = [];
    const toolCalls: ProviderThreadSnapshot["toolCalls"][number][] = [];
    const entries = list(data.entries);
    const linear = thread.purpose === "import" && data.leafId === entries.at(-1)?.id &&
      entries.every((entry, i) => typeof entry.id === "string" && entry.parentId === (i ? entries[i - 1]!.id : null) &&
        entry.type !== "compaction" && entry.type !== "branch_summary");
    const declarations = new Map<string, { target: NonNullable<ReturnType<typeof piReadTarget>>; order: number } | null>();
    const results = new Map<string, ProviderThreadSnapshot["toolCalls"][number] | null>();
    const ordered = new Map<ProviderThreadSnapshot["toolCalls"][number], number>();
    let order = 0;
    for (const entry of entries) {
      if (entry.type !== "message") continue;
      const item = record(entry.message);
      const role = item.role;
      if (role === "user") {
        ordinal++;
        index = 0;
      }
      const providerTurnId = thread.providerThreadId + ":" + ordinal;
      if (linear && ordinal > 0 && role === "assistant" && Array.isArray(item.content)) {
        for (const part of list(item.content)) {
          if (part.type !== "toolCall" || typeof part.id !== "string") continue;
          const key = JSON.stringify([providerTurnId, part.id]);
          const target = piReadTarget(part.name, part.arguments);
          declarations.set(key, target && !declarations.has(key) ? { target, order: ++order } : null);
        }
      }
      if (role === "toolResult") {
        const key = JSON.stringify([providerTurnId, item.toolCallId]);
        const declaration = declarations.get(key);
        const read = declaration && item.toolName === "read" && typeof item.isError === "boolean";
        const call = {
          providerTurnId, toolCallId: String(item.toolCallId), name: String(item.toolName),
          status: item.isError ? "failed" as const : "completed" as const,
          ...(read && { actionKind: "read" as const, target: declaration.target.path }),
        };
        toolCalls.push(call);
        if (results.has(key)) {
          const prior = results.get(key);
          if (prior) ordered.delete(prior);
          results.set(key, null);
        } else {
          results.set(key, call);
          if (read) {
            ordered.set(call, declaration.order);
            readCallKeys.set(call, declaration.target.key);
          }
        }
      }
      if (role !== "user" && role !== "assistant") continue;
      const messageId =
        providerTurnId + ":" + (role === "user" ? "user" : index++);
      const text =
        role === "user"
          ? userText(textContent(item))
          : textContent(item);
      if (text)
        messages.push({ messageId, providerTurnId, role, text,
          ...(thread.purpose === "import" && {
            weakId: true, complete: role === "user" || item.stopReason === "stop" || item.stopReason === "toolUse",
            stage: item.stopReason === "toolUse" ? "process" : item.stopReason === "stop" ? "answer" : "unknown",
          }),
        });
    }
    const snapshot = {
      ...thread,
      title: null,
      capturedAt: new Date().toISOString(),
      messages,
      toolCalls,
      ...liveState(),
    };
    for (const call of ordered.keys()) {
      if (!declarations.get(JSON.stringify([call.providerTurnId, call.toolCallId]))) ordered.delete(call);
    }
    if (ordered.size) orderedImportTools.set(snapshot, ordered);
    return snapshot;
  });
}
