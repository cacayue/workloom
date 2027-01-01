import { toolCallIdentityKey } from "./execution-outcomes";
import { isActiveRunStatus } from "./run-activity";
import { historyOwner } from "./history-owner";
import { timelineItemKey, type Attempt, type Run, type ThreadHistoryReasoning, type ThreadToolCall, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { DisplayMessage } from "./message-markdown";
import { messageDelivery } from "@/api/send-measurement";

export interface AttributedToolCall {
  readonly key: string;
  readonly call: ThreadToolCall;
  readonly attemptId: string | undefined;
}

function toolCallKey(
  attemptId: string | undefined,
  toolCallId: string,
  providerTurnId?: string,
  importBatch?: string | null,
): string {
  return toolCallIdentityKey(attemptId, toolCallId, providerTurnId, importBatch);
}

export function groupRuns(snapshot: ThreadSnapshotWithHistory) {
  const { history, attempts } = snapshot;
  const resolve = historyOwner(attempts);
  const attemptsByRun = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    const group = attemptsByRun.get(attempt.runId);
    if (group) group.push(attempt);
    else attemptsByRun.set(attempt.runId, [attempt]);
  }

  const toolsByRun = new Map<string, Map<string, ThreadToolCall>>();
  const toolEntriesByRun = new Map<string, Map<string, AttributedToolCall>>();

  const reasoningsByRun = new Map<string, Map<string, ThreadHistoryReasoning>>();
  function addReasoning(runId: string, item: ThreadHistoryReasoning) {
    const group = reasoningsByRun.get(runId) ?? new Map<string, ThreadHistoryReasoning>();
    group.set(item.reasoningId, item);
    reasoningsByRun.set(runId, group);
  }

  const messagesByRun = new Map<string, DisplayMessage[]>();
  const withoutRun: DisplayMessage[] = [];
  const historyIssues = (history ?? []).map(entry => {
    const { binding } = entry;
    if (entry.status === "unavailable") return { binding, status: entry.status, reason: entry.reason ?? "unknown" };
    return { binding, status: entry.status,
      gaps: (entry.value.gaps ?? []).filter(gap => resolve(binding, gap)),
      conflicts: entry.value.conflicts ?? [],
    };
  });
  for (const entry of history ?? []) {
    if (entry.status !== "available") continue;
    const instance = entry.binding.instanceId;
    for (const call of entry.value.toolCalls) {
      const attempt = resolve(entry.binding, call);
      if (!attempt) continue;
      const { runId: run, id: attemptId } = attempt;
      const callKey = toolCallKey(attemptId, call.toolCallId, call.providerTurnId, call.importBatch ?? null);
      const calls = toolsByRun.get(run) ?? new Map<string, ThreadToolCall>();
      calls.set(callKey, call);
      toolsByRun.set(run, calls);
      const attributed = toolEntriesByRun.get(run) ?? new Map<string, AttributedToolCall>();
      attributed.set(callKey, { key: callKey, call, attemptId });
      toolEntriesByRun.set(run, attributed);
    }
    for (const item of entry.value.reasonings ?? []) {
      const run = resolve(entry.binding, item)?.runId;
      if (run) addReasoning(run, item);
    }
    for (const message of entry.value.messages) {
      const runId = resolve(entry.binding, message)?.runId;
      // Host-recorded user messages use the accepting input ID, including steers.
      const item = { ...message, streaming: false, threadId: snapshot.thread.id, instance,
        ...(runId && message.role === "user" && { referenceInputId: message.messageId }) };
      if (!runId) withoutRun.push(item);
      else {
        const group = messagesByRun.get(runId);
        if (group) group.push(item);
        else messagesByRun.set(runId, [item]);
      }
    }
  }

  return { historyIssues, attemptsByRun, toolsByRun, toolEntriesByRun, reasoningsByRun, messagesByRun, withoutRun };
}

export function mergeTurn(threadId: string, run: Run, history: {
  messages: readonly DisplayMessage[];
  tools: readonly ThreadToolCall[];
  toolEntries?: readonly AttributedToolCall[] | undefined;
  reasons: readonly ThreadHistoryReasoning[];
}, timeline: NonNullable<ThreadSnapshotWithHistory["timelineByRun"]>[string] | undefined, live: ThreadLiveSnapshot | null) {
  const current = live?.threadId === threadId && live.runId === run.id ? live : null;
  const active = isActiveRunStatus(run.status);
  const toolEntries = new Map<string, AttributedToolCall>();
  if (history.toolEntries) {
    for (const item of history.toolEntries) toolEntries.set(item.key, item);
  } else {
    for (const call of history.tools) {
      const key = toolCallKey(undefined, call.toolCallId, call.providerTurnId, call.importBatch ?? null);
      toolEntries.set(key, { key, call, attemptId: undefined });
    }
  }
  for (const call of current?.toolCalls ?? []) {
    const key = toolCallKey(current!.attemptId, call.toolCallId, call.providerTurnId, call.importBatch ?? null);
    if (active || !toolEntries.has(key)) {
      toolEntries.set(key, { key, call, attemptId: current!.attemptId });
    }
  }
  const tools = new Map([...toolEntries].map(([key, item]) => [key, item.call]));
  const messages = [...history.messages];
  for (const message of current?.streamingMessages ?? []) {
    if (!current) continue;
    const index = messages.findIndex(m => m.instance === current.providerId && m.role === "assistant" && m.messageId === message.messageId);
    const item = { ...message, streaming: true, threadId, instance: current.providerId, delivery: messageDelivery(message) };
    if (index < 0) messages.push(item);
    else if (active && messages[index]?.complete !== true &&
      (messages[index]?.revision ?? 0) <= (message.revision ?? 0)) messages[index] = item;
  }
  const order = new Map<string, number>();
  for (const entry of [...(current?.timelineOrder ?? []), ...(timeline ?? [])])
    order.set(timelineItemKey(entry), entry.seq);
  const reasons = new Map(history.reasons.map(item => [item.reasoningId, item]));
  for (const item of current?.reasonings ?? []) {
    if (active || !reasons.has(item.reasoningId)) reasons.set(item.reasoningId, item);
  }
  return { tools, toolEntries, messages, order, reasons };
}
