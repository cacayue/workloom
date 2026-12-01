import { useEffect, useState } from "react";
import { threadLiveStreamEventSchema, type SessionNotice, type ThreadLiveSnapshot } from "@workloom/contracts";

export function useThreadStream(id: string | undefined, active: boolean, refresh: () => void) {
  const [snapshot, set] = useState<ThreadLiveSnapshot | null>(null);
  const [recent, setRecent] = useState<{ id: string; notices: readonly SessionNotice[] }>();
  useEffect(() => {
    if (!id || !active || typeof EventSource === "undefined") return;
    const source = new EventSource(`/api/threads/${encodeURIComponent(id)}/stream`);
    let disposed = false;
    let opened = false;
    source.onopen = () => { if (disposed) return; if (opened) refresh(); opened = true; };
    source.onerror = () => { if (!disposed) set(null); };
    const receive = (frame: MessageEvent<string>) => {
      if (disposed) return;
      let data: unknown;
      try { data = JSON.parse(frame.data); } catch { return; }
      const parsed = threadLiveStreamEventSchema.safeParse(data);
      if (!parsed.success) return;
      const event = parsed.data;
      if (event.type === "live.snapshot") {
        if (event.snapshot?.threadId === id && event.snapshot.notices) setRecent({ id, notices: event.snapshot.notices });
        if (!event.snapshot || event.snapshot.threadId === id) set(event.snapshot);
      } else if (event.type !== "live.heartbeat" && event.threadId === id) {
        if (event.type === "live.notice") {
          setRecent(prev => ({ id, notices: [...(prev?.id === id ? prev.notices : []).filter(n => n.noticeId !== event.notice.noticeId), event.notice].slice(-32) }));
          return;
        }
        if (event.type === "live.terminal") refresh();
        set(current => {
          if (!current || current.threadId !== id) return current;
          if (event.type === "live.request") return { ...current, pendingRequests: event.pendingRequests };
          if (current.runId !== event.runId || current.attemptId !== event.attemptId) return current;
          if (event.type === "live.terminal") return null;
          if (event.type === "live.phase") return { ...current, phase: event.phase, startedAt: event.startedAt };
          if (event.type === "live.tool_call") {
            const calls = [...current.toolCalls];
            const index = calls.findIndex(call => call.toolCallId === event.toolCall.toolCallId);
            if (index < 0) calls.push(event.toolCall);
            else calls[index] = event.toolCall;
            return { ...current, toolCalls: calls };
          }
          if (event.type === "live.reasoning") {
            const reasonings = [...(current.reasonings ?? [])];
            const index = reasonings.findIndex(r => r.reasoningId === event.reasoning.reasoningId);
            if (index < 0) reasonings.push(event.reasoning);
            else reasonings[index] = event.reasoning;
            return { ...current, reasonings };
          }
          const messages = [...current.streamingMessages];
          const index = messages.findIndex(m => m.messageId === event.message.messageId);
          if (index < 0) messages.push(event.message);
          else messages[index] = event.message;
          return { ...current, streamingMessages: messages };
        });
      }
    };
    for (const type of ["live.snapshot", "live.phase", "live.request", "live.message", "live.tool_call", "live.reasoning", "live.notice", "live.terminal"]) source.addEventListener(type, receive);
    return () => { disposed = true; source.close(); set(null); };
  }, [id, active, refresh]);
  return { live: active && snapshot?.threadId === id ? snapshot : null, notices: recent && recent.id === id ? recent.notices : [] };
}
