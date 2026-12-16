import { serializePromptFragments, timelineItemKey, type ThreadSnapshotWithHistory, type ThreadStreamEvent, type ThreadLiveSnapshot, type ThreadLiveStreamEvent } from "@workloom/contracts";

type Entry = Extract<ThreadStreamEvent, { type: "sync.event" }>["entry"];
function upsert<T>(rows: readonly T[], value: T, key: (item: T) => string) {
  const index = rows.findIndex(item => key(item) === key(value));
  return index < 0 ? [...rows, value] : rows.with(index, value);
}
export function reduceChange(snapshot: ThreadSnapshotWithHistory, { threadId, seq, change }: Entry): ThreadSnapshotWithHistory {
  if (snapshot.thread.id !== threadId || seq <= snapshot.throughSeq) return snapshot;
  const next = { ...snapshot, throughSeq: seq };
  switch (change.kind) {
    case "boardChanged": return next;
    case "threadUpdated": return { ...next, thread: change.thread };
    case "inputUpdated": {
      const existing = next.inputs?.find(i => i.id === change.input.id);
      const merged = !change.input.promptFragments && existing?.promptFragments && existing.prompt === change.input.prompt
        ? { ...change.input, promptFragments: existing.promptFragments }
        : change.input;
      return { ...next, inputs: upsert(next.inputs ?? [], merged, i => i.id).sort((a,b) => a.position-b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) };
    }
    case "runUpdated": return { ...next, thread: { ...next.thread, activeRun: change.run.status === "queued" || change.run.status === "running"
      ? { runId: change.run.id, status: change.run.status } : next.thread.activeRun?.runId === change.run.id ? null : next.thread.activeRun }, runs: upsert(next.runs, change.run, r => r.id) };
    case "attemptUpdated": return { ...next, attempts: upsert(next.attempts, change.attempt, a => a.id) };
    case "bindingUpdated": return { ...next, bindings: upsert(next.bindings, change.binding, b => b.instanceId) };
    case "systemMarkerRecorded": {
      const systemMarkers = [...next.systemMarkers ?? [], { seq, marker: change.marker }];
      if (change.marker.markerKind === "prompt_fragments_recorded" && next.inputs) {
        const marker = change.marker;
        const idx = next.inputs.findIndex(i => i.id === marker.inputId);
        if (idx >= 0) {
          const target = next.inputs[idx]!;
          const updated = marker.fragments.length && serializePromptFragments(marker.fragments) === target.prompt
            ? { ...target, promptFragments: marker.fragments }
            : (() => { const { promptFragments: _, ...rest } = target; return rest; })();
          return { ...next, systemMarkers, inputs: next.inputs.with(idx, updated) };
        }
      }
      return { ...next, systemMarkers };
    }
    case "timelineItemRecorded": return { ...next, timelineByRun: { ...next.timelineByRun, [change.runId]: upsert(next.timelineByRun?.[change.runId] ?? [], change.item, timelineItemKey) } };
    case "delegationUpdated": return { ...next, delegations: { items: upsert(next.delegations?.items ?? [], change.delegation, d => d.id), notDispatched: next.delegations?.notDispatched.filter(item => item.parentRunId !== change.delegation.parentRunId) ?? [] } };
  }
}
export function optimisticMessage(runId: string, text: string) {
  return { runId, text, handoff: [] as readonly { id: string }[] };
}

export function reduceLive(current: ThreadLiveSnapshot | null, event: Exclude<ThreadLiveStreamEvent, {type: "live.snapshot" | "live.terminal" | "live.heartbeat" | "live.notice"}>) {
  if (!current || current.threadId !== event.threadId) return current;
  if (event.type === "live.request") return { ...current, pendingRequests: event.pendingRequests };
  if (current.runId !== event.runId || current.attemptId !== event.attemptId) return current;

  if (event.type === "live.phase") return { ...current, phase: event.phase, startedAt: event.startedAt };
  if (event.type === "live.tool_call") return { ...current, toolCalls: upsert(current.toolCalls, event.toolCall, c => c.toolCallId) };
  if (event.type === "live.reasoning") return { ...current, reasonings: upsert(current.reasonings ?? [], event.reasoning, r => r.reasoningId) };
  return { ...current, streamingMessages: upsert(current.streamingMessages, event.message, m => m.messageId) };
}
