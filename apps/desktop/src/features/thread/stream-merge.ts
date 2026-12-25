import { timelineItemKey, type Attempt, type Run, type ThreadHistoryReasoning, type ThreadToolCall, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { DisplayMessage } from "./message-markdown";
import { messageDelivery } from "@/api/send-measurement";

export interface AttributedToolCall {
  readonly key: string;
  readonly call: ThreadToolCall;
  readonly attemptId: string | undefined;
}

function toolCallKey(attemptId: string | undefined, toolCallId: string): string {
  return attemptId ? `${attemptId}\0${toolCallId}` : toolCallId;
}

export function groupRuns(snapshot: ThreadSnapshotWithHistory) {
  const { history, attempts } = snapshot;
  const runsByTurn = new Map<string, string>();
  const attemptIdByTurn = new Map<string, string>();
  const attemptsByRun = new Map<string, Attempt[]>();
  const turnKey = (instance: string, thread: string, turn: string) => JSON.stringify([instance, thread, turn]);
  for (const attempt of attempts) {
    const group = attemptsByRun.get(attempt.runId);
    if (group) group.push(attempt);
    else attemptsByRun.set(attempt.runId, [attempt]);
    if (attempt.native.kind !== "unobserved") {
      const key = turnKey(attempt.instanceId, attempt.providerThreadId, attempt.native.turnId);
      runsByTurn.set(key, attempt.runId);
      attemptIdByTurn.set(key, attempt.id);
    }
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
  for (const entry of history ?? []) {
    if (entry.status !== "available") continue;
    const instance = entry.binding.instanceId;
    for (const call of entry.value.toolCalls) {
      const key = turnKey(instance, entry.binding.providerThreadId, call.providerTurnId);
      const run = runsByTurn.get(key);
      if (!run) continue;
      // Only attribute attemptId on exact (instanceId, providerThreadId, native.turnId) match; never guess.
      const attemptId = attemptIdByTurn.get(key);
      const callKey = toolCallKey(attemptId, call.toolCallId);
      const calls = toolsByRun.get(run) ?? new Map<string, ThreadToolCall>();
      calls.set(callKey, call);
      toolsByRun.set(run, calls);
      const attributed = toolEntriesByRun.get(run) ?? new Map<string, AttributedToolCall>();
      attributed.set(callKey, { key: callKey, call, attemptId });
      toolEntriesByRun.set(run, attributed);
    }
    for (const item of entry.value.reasonings ?? []) {
      const run = runsByTurn.get(turnKey(instance, entry.binding.providerThreadId, item.providerTurnId));
      if (run) addReasoning(run, item);
    }
    for (const message of entry.value.messages) {
      const runId = runsByTurn.get(turnKey(instance, entry.binding.providerThreadId, message.providerTurnId));
      const item = { ...message, streaming: false, threadId: snapshot.thread.id, instance };
      if (!runId) withoutRun.push(item);
      else {
        const group = messagesByRun.get(runId);
        if (group) group.push(item);
        else messagesByRun.set(runId, [item]);
      }
    }
  }

  return { attemptsByRun, toolsByRun, toolEntriesByRun, reasoningsByRun, messagesByRun, withoutRun };
}

export function mergeTurn(threadId: string, run: Run, history: {
  messages: readonly DisplayMessage[];
  tools: readonly ThreadToolCall[];
  toolEntries?: readonly AttributedToolCall[] | undefined;
  reasons: readonly ThreadHistoryReasoning[];
}, timeline: NonNullable<ThreadSnapshotWithHistory["timelineByRun"]>[string] | undefined, live: ThreadLiveSnapshot | null) {
  const current = live?.threadId === threadId && live.runId === run.id ? live : null;
  const active = run.status === "queued" || run.status === "running";
  const toolEntries = new Map<string, AttributedToolCall>();
  if (history.toolEntries) {
    for (const item of history.toolEntries) toolEntries.set(item.key, item);
  } else {
    for (const call of history.tools) {
      const key = toolCallKey(undefined, call.toolCallId);
      toolEntries.set(key, { key, call, attemptId: undefined });
    }
  }
  for (const call of current?.toolCalls ?? []) {
    const key = toolCallKey(current!.attemptId, call.toolCallId);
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
