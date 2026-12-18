import type { PendingRequest, SessionNotice, ThreadLivePhase, ThreadLiveSnapshot, ThreadLiveStreamEvent } from "@workloom/contracts";
import type { ProviderSessionEvent } from "@workloom/provider-core";

type Owner = Pick<ThreadLiveSnapshot, "threadId" | "runId" | "attemptId">;
type Listener = (event: ThreadLiveStreamEvent) => void;
type Message = ThreadLiveSnapshot["streamingMessages"][number];

/** 单条工具调用保留的输出尾部上限（64 KiB UTF-8 字节，并非整帧 SSE 大小）。 */
const MAX_TOOL_OUTPUT_TAIL_BYTES = 64 * 1024;

function truncateUtf8Tail(text: string, maxBytes: number): string {
  if (maxBytes <= 0) return "";
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text;
  const bytes = Buffer.from(text, "utf8");
  let start = bytes.length - maxBytes;
  // 跳过 UTF-8 续字节（10xxxxxx），避免截断在多字节字符中间。
  while (start < bytes.length && (bytes[start]! & 0xc0) === 0x80) {
    start += 1;
  }
  return bytes.subarray(start).toString("utf8");
}

export class LiveStreamHub {
  private readonly notices = new Map<string, SessionNotice[]>();
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly turns = new Map<string, {
    snapshot: ThreadLiveSnapshot;
    activity: ThreadLivePhase;
    queued: Map<string, { timer: ReturnType<typeof setTimeout>; flush: () => void }>;
  }>();
  private readonly extraPendingRequests: ((threadId: string) => readonly PendingRequest[]) | undefined;

  constructor(options?: { readonly extraPendingRequests?: (threadId: string) => readonly PendingRequest[] }) {
    this.extraPendingRequests = options?.extraPendingRequests;
  }

  private mergePendingRequests(
    threadId: string,
    providerPending: ThreadLiveSnapshot["pendingRequests"],
  ): ThreadLiveSnapshot["pendingRequests"] {
    const extra = this.extraPendingRequests?.(threadId) ?? [];
    if (extra.length === 0) return providerPending;
    return [...providerPending, ...extra];
  }

  private emit(threadId: string, event: ThreadLiveStreamEvent) {
    const set = this.listeners.get(threadId);
    if (!set) return;
    for (const listener of set) {
      try { listener(event); }
      catch (error) { set.delete(listener); console.warn("Live stream subscriber failed", error); }
    }
    if (!set.size) this.listeners.delete(threadId);
  }

  subscribe(threadId: string, listener: Listener) {
    const set = this.listeners.get(threadId) ?? new Set<Listener>();
    listener({ type: "live.snapshot", snapshot: this.turns.get(threadId)?.snapshot ?? null });
    if (!this.turns.has(threadId)) {
      for (const notice of this.notices.get(threadId) ?? []) listener({ type: "live.notice", threadId, notice });
      const extra = this.extraPendingRequests?.(threadId) ?? [];
      if (extra.length > 0) listener({ type: "live.request", threadId, pendingRequests: extra });
    }
    this.listeners.set(threadId, set);
    set.add(listener);
    return () => {
      if (set.delete(listener) && !set.size) this.listeners.delete(threadId);
    };
  }

  updateTimeline(owner: Owner, timelineOrder: NonNullable<ThreadLiveSnapshot["timelineOrder"]>) {
    const turn = this.turns.get(owner.threadId);
    if (!turn || turn.snapshot.attemptId !== owner.attemptId) return;
    turn.snapshot = { ...turn.snapshot, timelineOrder };
    this.emit(owner.threadId, { type: "live.snapshot", snapshot: turn.snapshot });
  }

  onNotice(threadId: string, notice: SessionNotice) {
    const recent = this.notices.get(threadId) ?? [];
    if (recent.some(n => n.noticeId === notice.noticeId)) return;
    const notices = [...recent, notice].slice(-32);
    this.notices.set(threadId, notices);
    const turn = this.turns.get(threadId);
    if (turn) turn.snapshot = { ...turn.snapshot, notices };
    this.emit(threadId, { type: "live.notice", threadId, notice });
  }

  onAttemptDispatched(input: Owner & Pick<ThreadLiveSnapshot, "providerId" | "startedAt">) {
    const previous = this.turns.get(input.threadId);
    if (previous) for (const { timer } of previous.queued.values()) clearTimeout(timer);
    const pendingRequests = this.mergePendingRequests(input.threadId, []);
    const snapshot: ThreadLiveSnapshot = {
      ...input,
      reasonings: [],
      notices: this.notices.get(input.threadId) ?? [],
      phase: pendingRequests.length ? "waiting_request" : "preparing",
      toolCalls: [],
      streamingMessages: [],
      pendingRequests,
    };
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
    const queue = (key: string, emit: () => void) => {
      if (turn.queued.has(key)) return;
      const flush = () => { turn.queued.delete(key); emit(); };
      turn.queued.set(key, { timer: setTimeout(flush, 50), flush });
    };
    const previous = turn.snapshot;
    let startedAt = previous.startedAt;
    if (event.type === "turn.started") {
      startedAt = event.startedAt ?? startedAt;
      turn.activity = "thinking";
    } else if (event.type === "tool_call.updated" || event.type === "command_output.delta") {
      turn.activity = "tool";
      const id = event.type === "tool_call.updated" ? event.toolCall.toolCallId : event.toolCallId;
      const calls = [...previous.toolCalls];
      const index = calls.findIndex(call => call.toolCallId === id);
      const old = calls[index];
      const call = event.type === "tool_call.updated" ? event.toolCall : old ?? {
        toolCallId: id, providerTurnId: event.providerTurnId, name: "commandExecution", actionKind: "command", status: "running",
      } as const;
      const streamed = old?.detail?.output;
      const aggregate = call.detail?.output;
      const output = event.type === "command_output.delta" ? (streamed ?? "") + event.delta
        : aggregate && (!streamed || aggregate.includes(streamed)) ? aggregate : streamed ?? aggregate;
      const merged = { ...old, ...call, ...((old?.detail || call.detail || output !== undefined) && {
        detail: { ...old?.detail, ...call.detail, ...(output !== undefined && { output: truncateUtf8Tail(output, MAX_TOOL_OUTPUT_TAIL_BYTES) }) },
      }) };
      if (index < 0) calls.push(merged);
      else calls[index] = merged;
      turn.snapshot = { ...previous, toolCalls: calls };
      const key = "t:" + id;
      const emitTool = () => {
        const latest = turn.snapshot.toolCalls.find(tool => tool.toolCallId === id);
        if (latest) this.emit(threadId, { ...ids, type: "live.tool_call", toolCall: latest });
      };
      if (event.type === "tool_call.updated") {
        const pending = turn.queued.get(key);
        if (pending) {
          clearTimeout(pending.timer);
          turn.queued.delete(key);
        }
        emitTool();
      } else queue(key, emitTool);
    } else if (event.type === "reasoning.updated") {
      turn.activity = "thinking";
      const reasoning = event.reasoning;
      const reasonings = [...(previous.reasonings ?? [])];
      const index = reasonings.findIndex(r => r.reasoningId === reasoning.reasoningId);
      if (index < 0) reasonings.push(reasoning);
      else reasonings[index] = reasoning;
      turn.snapshot = { ...previous, reasonings };
      queue("r:" + reasoning.reasoningId, () => {
        const latest = turn.snapshot.reasonings?.find(r => r.reasoningId === reasoning.reasoningId);
        if (latest) this.emit(threadId, { ...ids, type: "live.reasoning", reasoning: latest });
      });
    } else if (event.type === "message.updated" && event.message.role === "assistant") {
      turn.activity = "responding";
      const message: Message = { ...event.message, role: "assistant" };
      const messages = [...previous.streamingMessages];
      const index = messages.findIndex(m => m.messageId === message.messageId);
      if (index < 0) messages.push(message);
      else messages[index] = message;
      turn.snapshot = { ...previous, streamingMessages: messages };
      queue("m:" + message.messageId, () => {
        const latest = turn.snapshot.streamingMessages.find(m => m.messageId === message.messageId);
        if (latest) this.emit(threadId, { ...ids, type: "live.message", message: latest });
      });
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
    const merged = this.mergePendingRequests(threadId, pendingRequests);
    const phase = merged.length ? "waiting_request" : turn.activity;
    const changed = turn.snapshot.phase !== phase;
    turn.snapshot = { ...turn.snapshot, pendingRequests: merged, phase };
    this.emit(threadId, { type: "live.request", threadId, pendingRequests: merged });
    if (changed) this.emit(threadId, { type: "live.phase", threadId, runId, attemptId, phase, startedAt: turn.snapshot.startedAt });
  }

  emitThreadRequests(threadId: string, providerPending: ThreadLiveSnapshot["pendingRequests"]) {
    const merged = this.mergePendingRequests(threadId, providerPending);
    const turn = this.turns.get(threadId);
    if (turn) {
      const phase = merged.length ? "waiting_request" : turn.activity;
      const changed = turn.snapshot.phase !== phase;
      turn.snapshot = { ...turn.snapshot, pendingRequests: merged, phase };
      this.emit(threadId, { type: "live.request", threadId, pendingRequests: merged });
      if (changed) {
        this.emit(threadId, {
          type: "live.phase",
          threadId,
          runId: turn.snapshot.runId,
          attemptId: turn.snapshot.attemptId,
          phase,
          startedAt: turn.snapshot.startedAt,
        });
      }
      return;
    }
    this.emit(threadId, { type: "live.request", threadId, pendingRequests: merged });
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
    this.notices.clear();
  }
}
