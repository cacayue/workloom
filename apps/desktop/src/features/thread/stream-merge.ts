import { timelineItemKey, type Attempt, type Run, type ThreadHistoryReasoning, type ThreadToolCall, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { DisplayMessage } from "./message-markdown";
import { messageDelivery } from "@/api/send-measurement";

export function groupRuns(snapshot: ThreadSnapshotWithHistory) {
  const { history, attempts } = snapshot;
  const runsByTurn = new Map<string, string>();
  const attemptsByRun = new Map<string, Attempt[]>();
  const turnKey = (instance: string, thread: string, turn: string) => JSON.stringify([instance, thread, turn]);
  for (const attempt of attempts) {
    const group = attemptsByRun.get(attempt.runId);
    if (group) group.push(attempt);
    else attemptsByRun.set(attempt.runId, [attempt]);
    if (attempt.native.kind !== "unobserved") runsByTurn.set(turnKey(attempt.instanceId, attempt.providerThreadId, attempt.native.turnId), attempt.runId);
  }


  const toolsByRun = new Map<string, Map<string, ThreadToolCall>>();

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
      const run = runsByTurn.get(turnKey(instance, entry.binding.providerThreadId, call.providerTurnId));
      if (!run) continue;
      const calls = toolsByRun.get(run) ?? new Map<string, ThreadToolCall>();
      calls.set(call.toolCallId, call);
      toolsByRun.set(run, calls);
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

  return { attemptsByRun, toolsByRun, reasoningsByRun, messagesByRun, withoutRun };
}

export function mergeTurn(threadId: string, run: Run, history: {
  messages: readonly DisplayMessage[]; tools: readonly ThreadToolCall[]; reasons: readonly ThreadHistoryReasoning[];
}, timeline: NonNullable<ThreadSnapshotWithHistory["timelineByRun"]>[string] | undefined, live: ThreadLiveSnapshot | null) {
  const current = live?.threadId === threadId && live.runId === run.id ? live : null;
  const active = run.status === "queued" || run.status === "running";
  const tools = new Map(history.tools.map(call => [call.toolCallId, call]));
  for (const call of current?.toolCalls ?? []) {
    if (active || !tools.has(call.toolCallId)) tools.set(call.toolCallId, call);
  }
  const messages = [...history.messages];
  for (const message of current?.streamingMessages ?? []) {
    if (!current) continue;
    const index = messages.findIndex(m => m.instance === current.providerId && m.role === "assistant" && m.messageId === message.messageId);
    const item = { ...message, streaming: true, threadId, instance: current.providerId, delivery: messageDelivery(message) };
    if (index < 0) messages.push(item);
    else if (active) messages[index] = item;
  }
  const order = new Map<string, number>();
  for (const entry of [...(current?.timelineOrder ?? []), ...(timeline ?? [])])
    order.set(timelineItemKey(entry), entry.seq);
  const reasons = new Map(history.reasons.map(item => [item.reasoningId, item]));
  for (const item of current?.reasonings ?? []) {
    if (active || !reasons.has(item.reasoningId)) reasons.set(item.reasoningId, item);
  }
  return { tools, messages, order, reasons };
}
