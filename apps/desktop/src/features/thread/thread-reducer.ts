import { isActiveRunStatus } from "./run-activity";
import { sameDelegationBinding } from "@/lib/delegation-binding";
import { timelineItemKey, type ThreadSnapshotWithHistory, type ThreadStreamEvent, type ThreadLiveSnapshot, type ThreadLiveStreamEvent } from "@workloom/contracts";

type Entry = Extract<ThreadStreamEvent, { type: "sync.event" }>["entry"];
function upsert<T>(rows: readonly T[], value: T, key: (item: T) => string) {
  const index = rows.findIndex(item => key(item) === key(value));
  return index < 0 ? [...rows, value] : rows.with(index, value);
}
export function reduceChange(snapshot: ThreadSnapshotWithHistory, { seq, at, change }: Entry): ThreadSnapshotWithHistory {
  const next = { ...snapshot, throughSeq: seq };
  switch (change.kind) {
    case "historyChanged":
    case "boardChanged": return next;
    case "proposalResponded": return next;
    case "threadUpdated": return { ...next, thread: change.thread };
    case "inputUpdated":
      return { ...next, inputs: upsert(next.inputs ?? [], change.input, i => i.id).sort((a,b) => a.position-b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) };
    case "runUpdated": {
      const { run } = change;
      const previous = next.thread.activeRun;
      const originalResume = next.inputs?.find(input => input.id === run.inputId)?.continuation?.originalResume;
      const activeRun = isActiveRunStatus(run.status)
        ? { runId: run.id, status: run.status, ...(originalResume && { originalResume }) }
        : previous?.runId === run.id ? null : previous;
      return { ...next, thread: { ...next.thread, activeRun }, runs: upsert(next.runs, run, r => r.id) };
    }
    case "attemptUpdated": return { ...next, attempts: upsert(next.attempts, change.attempt, a => a.id) };
    case "bindingUpdated": return { ...next, bindings: upsert(next.bindings, change.binding, b => b.instanceId) };
    case "systemMarkerRecorded": return { ...next, systemMarkers: [...next.systemMarkers ?? [], { seq, marker: change.marker }] };
    case "timelineItemRecorded": return { ...next, timelineByRun: { ...next.timelineByRun, [change.runId]: upsert(next.timelineByRun?.[change.runId] ?? [], change.item, timelineItemKey) } };
    case "planUpdated": {
      const existing = next.plansByAttempt?.[change.attemptId];
      if (existing && (existing.runId !== change.runId || change.revision <= existing.revision)) return next;
      return {
        ...next,
        plansByAttempt: {
          ...next.plansByAttempt,
          [change.attemptId]: { runId: change.runId, attemptId: change.attemptId, revision: change.revision, plan: change.plan, updatedAt: at },
        },
      };
    }
    case "requestDecided": {
      const existing = next.requestDecisions ?? [];
      if (existing.some(item => item.attemptId === change.decision.attemptId && item.requestId === change.decision.requestId)) {
        return next;
      }
      const reviews = next.requestReviews?.filter(item =>
        item.attemptId !== change.decision.attemptId || item.requestId !== change.decision.requestId);
      return { ...next, ...(reviews && { requestReviews: reviews }), requestDecisions: [...existing, change.decision] };
    }
    case "delegationUpdated": {
      const items = next.delegations?.items ?? [];
      const incoming = change.delegation;
      // Status events can omit the decision projection supplied by the snapshot.
      const previous = items.find(item => sameDelegationBinding(item, incoming));
      const delegation = {
        ...(previous?.requestDecisions && { requestDecisions: previous.requestDecisions }),
        ...(previous?.requestReviews && { requestReviews: previous.requestReviews }),
        ...incoming,
      };
      return { ...next, delegations: {
        items: upsert(items, delegation, d => d.id),
        notDispatched: next.delegations?.notDispatched.filter(item => item.parentRunId !== incoming.parentRunId) ?? [],
      } };
    }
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
  const saved = current.streamingMessages.find(m => m.messageId === event.message.messageId);
  if (saved?.complete || (saved?.revision !== undefined && saved.revision >= (event.message.revision ?? 0))) return current;
  return { ...current, streamingMessages: upsert(current.streamingMessages, event.message, m => m.messageId) };
}
