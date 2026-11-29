import type { ThreadLivePhase, ThreadLiveSnapshot, ThreadLiveStreamEvent } from "@workloom/contracts";
import type { ProviderSessionEvent } from "@workloom/provider-core";

type Owner = Pick<ThreadLiveSnapshot, "threadId" | "runId" | "attemptId">;
type Listener = (event: ThreadLiveStreamEvent) => void;
type Message = ThreadLiveSnapshot["streamingMessages"][number];

export class LiveStreamHub {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly turns = new Map<string, {
    snapshot: ThreadLiveSnapshot;
    activity: ThreadLivePhase;
    queued: Map<string, { timer: ReturnType<typeof setTimeout>; flush: () => void }>;
  }>();

  private emit(threadId: string, event: ThreadLiveStreamEvent) {
    for (const listener of this.listeners.get(threadId) ?? []) listener(event);
  }

  subscribe(threadId: string, listener: Listener) {
    const set = this.listeners.get(threadId) ?? new Set<Listener>();
    this.listeners.set(threadId, set);
    set.add(listener);
    listener({ type: "live.snapshot", snapshot: this.turns.get(threadId)?.snapshot ?? null });
    return () => {
      if (set.delete(listener) && !set.size) this.listeners.delete(threadId);
    };
  }

  onAttemptDispatched(input: Owner & Pick<ThreadLiveSnapshot, "providerId" | "startedAt">) {
    const previous = this.turns.get(input.threadId);
    if (previous) for (const { timer } of previous.queued.values()) clearTimeout(timer);
    const snapshot: ThreadLiveSnapshot = { ...input, phase: "preparing", streamingMessages: [], pendingRequests: [] };
    this.turns.set(input.threadId, { snapshot, activity: "preparing", queued: new Map() });
    this.emit(input.threadId, { type: "live.snapshot", snapshot });
  }

  onSessionEvent({ threadId, runId, attemptId, event, pendingRequests }: Owner & {
    event: ProviderSessionEvent; pendingRequests: ThreadLiveSnapshot["pendingRequests"];
  }) {
    const turn = this.turns.get(threadId);
    if (!turn || turn.snapshot.attemptId !== attemptId || turn.snapshot.runId !== runId) return;
    const ids = { threadId, runId, attemptId };
    if (event.type === "runtime_request.updated") {
      this.updateRequests(ids, pendingRequests);
      return;
    }
    const previous = turn.snapshot;
    let startedAt = previous.startedAt;
    if (event.type === "turn.started") {
      startedAt = event.startedAt ?? startedAt;
      turn.activity = "thinking";
    } else if (event.type === "tool_call.updated") turn.activity = "tool";
    else if (event.type === "message.updated" && event.message.role === "assistant") {
      turn.activity = "responding";
      const message: Message = { ...event.message, role: "assistant" };
      const messages = [...previous.streamingMessages];
      const index = messages.findIndex(m => m.messageId === message.messageId);
      if (index < 0) messages.push(message);
      else messages[index] = message;
      turn.snapshot = { ...previous, streamingMessages: messages };
      if (!turn.queued.has(message.messageId)) {
        const flush = () => {
          turn.queued.delete(message.messageId);
          const latest = turn.snapshot.streamingMessages.find(m => m.messageId === message.messageId);
          if (latest) this.emit(threadId, { ...ids, type: "live.message", message: latest });
        };
        turn.queued.set(message.messageId, { timer: setTimeout(flush, 50), flush });
      }
    } else return;
    const phase = turn.snapshot.pendingRequests.length ? "waiting_request" : turn.activity;
    if (phase !== previous.phase || startedAt !== previous.startedAt) {
      turn.snapshot = { ...turn.snapshot, phase, startedAt };
      this.emit(threadId, { ...ids, type: "live.phase", phase, startedAt });
    }
  }

  updateRequests({ threadId, runId, attemptId }: Owner, pendingRequests: ThreadLiveSnapshot["pendingRequests"]) {
    const turn = this.turns.get(threadId);
    if (!turn || turn.snapshot.runId !== runId || turn.snapshot.attemptId !== attemptId) return;
    const phase = pendingRequests.length ? "waiting_request" : turn.activity;
    const changed = turn.snapshot.phase !== phase;
    turn.snapshot = { ...turn.snapshot, pendingRequests, phase };
    this.emit(threadId, { type: "live.request", threadId, pendingRequests });
    if (changed) this.emit(threadId, { type: "live.phase", threadId, runId, attemptId, phase, startedAt: turn.snapshot.startedAt });
  }

  onAttemptSettled({ threadId, runId, attemptId }: Owner) {
    const turn = this.turns.get(threadId);
    if (!turn || turn.snapshot.attemptId !== attemptId || turn.snapshot.runId !== runId) return;
    for (const { timer, flush } of turn.queued.values()) { clearTimeout(timer); flush(); }
    this.turns.delete(threadId);
    this.emit(threadId, { type: "live.terminal", threadId, runId, attemptId });
  }

  closeAll() {
    for (const turn of this.turns.values()) this.onAttemptSettled(turn.snapshot);
    this.listeners.clear();
  }
}
