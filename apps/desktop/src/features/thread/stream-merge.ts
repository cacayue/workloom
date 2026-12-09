import { timelineItemKey, type Attempt, type Run, type ThreadHistoryReasoning, type ThreadToolCall, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { DisplayMessage } from "./message-markdown";

export function groupRuns(snapshot: ThreadSnapshotWithHistory) {
  const { runs, history, attempts } = snapshot;
  const userInputs = new Map(snapshot.inputs?.filter(input => input.sourceKind === "user").map(input => [input.id, input.prompt]));
  const multiple = new Set(runs.flatMap(r => r.firstContext ? [JSON.stringify([r.firstContext.selection.instanceId, r.firstContext.selection.model])] : [])).size > 1;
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

  return { userInputs, multiple, attemptsByRun, toolsByRun, reasoningsByRun, messagesByRun, withoutRun };
}

export function mergeTurn(snapshot: ThreadSnapshotWithHistory, run: Run, groups: ReturnType<typeof groupRuns>, process: ReturnType<typeof groupRuns>, live: ThreadLiveSnapshot | null) {
  const current = live?.threadId === snapshot.thread.id && live.runId === run.id ? live : null;
  const { toolsByRun, reasoningsByRun } = process;
  const { messagesByRun } = groups;
  const active = run.status === "queued" || run.status === "running";
  const tools = new Map(toolsByRun.get(run.id));
  for (const call of current?.toolCalls ?? []) {
    if (active || !tools.has(call.toolCallId)) tools.set(call.toolCallId, call);
  }
  const messages = [...(messagesByRun.get(run.id) ?? [])];
  for (const message of current?.streamingMessages ?? []) {
    if (!current) continue;
    const index = messages.findIndex(m => m.instance === current.providerId && m.role === "assistant" && m.messageId === message.messageId);
    const item = { ...message, streaming: true, threadId: snapshot.thread.id, instance: current.providerId };
    if (index < 0) messages.push(item);
    else if (active) messages[index] = item;
  }
  const order = new Map<string, number>();
  for (const entry of [...(current?.timelineOrder ?? []), ...(snapshot.timelineByRun?.[run.id] ?? [])])
    order.set(timelineItemKey(entry), entry.seq);
  const reasons = new Map(reasoningsByRun.get(run.id));
  for (const item of current?.reasonings ?? []) {
    if (active || !reasons.has(item.reasoningId)) reasons.set(item.reasoningId, item);
  }
  return { tools, messages, order, reasons };
}
