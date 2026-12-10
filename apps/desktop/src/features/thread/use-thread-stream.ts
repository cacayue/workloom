import { decodeSseFrame } from "@/api/decode-sse-frame";
import { useCallback, useEffect, useState, useRef } from "react";
import { THREAD_STREAM_PATH, threadStreamEventSchema, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import { claimThreadPrefetch } from "./use-thread-intent-prefetch";
import { threads } from "./api";
import { updateThreadInput, useDraftStore, type ThreadInput } from "./draft-store";
import { isThreadNotFound } from "./thread-failure";

import { getView, putView, useThreadView } from "./thread-store";
import { reduceChange, reduceLive } from "./thread-reducer";

export function settleDraft(draft: ThreadInput, snapshot: ThreadSnapshotWithHistory, terminalRunId?: string): ThreadInput {
  const message = draft.pendingMessage;
  const runId = message?.runId ?? draft.acceptedRun;
  if (!runId) return draft;
  const run = snapshot.runs.find(run => run.id === runId);
  if (!run || run.status === "queued") {
    const active = snapshot.thread.activeRun;
    const observed = terminalRunId === runId || (active?.runId === runId && active.status === "running")
      || snapshot.outline?.some(t => t.runId === runId && t.status === "completed");
    if (draft.acceptedRun !== runId || !observed) return draft;
    const next = { ...draft };
    delete next.acceptedRun;
    return next;
  }
  if (!message) {
    const next = { ...draft };
    delete next.acceptedRun;
    return next;
  }
  const hasHistory = snapshot.attempts.some(({ runId, instanceId, native }) =>
    runId === run.id && native.kind !== "unobserved" && snapshot.history?.some(entry =>
      entry.status === "available" && entry.binding.instanceId === instanceId &&
      entry.value.messages.some(m => m.role === "user" && m.providerTurnId === native.turnId)));
  const recorded = snapshot.inputs?.some(input => input.id === run.inputId && input.sourceKind === "user");
  const clearingAccepted = draft.acceptedRun === run.id;
  if (!clearingAccepted && !hasHistory && !recorded) return draft;
  const next = { ...draft };
  if (clearingAccepted) {
    delete next.acceptedRun;
    if (!next.prompt && !next.attachments?.length && run.status === "failed" && run.error.code === "Runtime:WorktreeUnavailable") {
      next.prompt = message.text;
      next.attachments = message.attachments ?? [];
    }
  }
  if (recorded || hasHistory) delete next.pendingMessage;
  return next;
}

export function useThreadStream(id: string | undefined, active: boolean, onSnapshot: (snapshot: ThreadSnapshotWithHistory) => void) {
  const view = useThreadView(id);
  const [error, setError] = useState<{ cause: unknown } | null>(null);
  const refreshRef = useRef<(threadId: string | undefined, force: boolean) => void>(() => {});
  useEffect(() => {
    if (!active || !id) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const current = () => getView(id);
    const session: { generation: number; source?: EventSource; timer?: ReturnType<typeof setTimeout>; settlingRetries: number } = { generation: 0, settlingRetries: 0 };
    function retry(work: () => void) { clearTimeout(session.timer); session.timer = setTimeout(work, 1000); }
    function accept(snapshot: ThreadSnapshotWithHistory, terminalRunId?: string) {
      const input = useDraftStore.getState().threadInputs[id!];
      if (input) {
        const next = settleDraft(input, snapshot, terminalRunId);
        if (next !== input) updateThreadInput(id!, () => next);
      }
      onSnapshot(snapshot);
    }
    async function read(force = false) {
      clearTimeout(session.timer);
      const request = ++session.generation;
      session.source?.close(); delete session.source;
      try {
        const value = await ((!force ? claimThreadPrefetch(id!) : undefined) ?? threads.snapshot(id!, signal));
        if (signal.aborted || request !== session.generation) return;
        const previous = current();
        const target = previous?.settling;
        const targetRun = target ? value.runs.find(r => r.id === target.runId) : undefined;
        const expectHistory = !!target && targetRun?.status !== "failed" && targetRun?.status !== "cancelled" &&
          (previous.live?.streamingMessages.length || previous.live?.toolCalls.length || previous.live?.reasonings?.length ||
            value.attempts.some(a => a.id === target.attemptId && a.native.kind !== "unobserved"));
        if (expectHistory && session.settlingRetries < 3) {
          const attempt = value.attempts.find(a => a.id === target.attemptId);
          const native = attempt?.native;
          if (!attempt || !native || native.kind === "unobserved" || !value.history?.some(h => h.status === "available" &&
            h.binding.instanceId === attempt.instanceId && h.binding.providerThreadId === attempt.providerThreadId &&
            (previous.live?.streamingMessages.filter(m => m.providerTurnId === native.turnId) ?? []).every(m => h.value.messages.some(saved => saved.providerTurnId === native.turnId && saved.messageId === m.messageId)) && (h.value.latestTurn?.providerTurnId === native.turnId ||
            h.value.messages.some(m => m.providerTurnId === native.turnId)))) {
            session.settlingRetries += 1;
            retry(read);
            return;
          }
        }
        session.settlingRetries = 0;
        putView({ snapshot: value, ...(previous?.notices && { notices: previous.notices }) });
        accept(value);
        setError(null);
        connect();
      } catch (cause) { if (!signal.aborted && request === session.generation) { setError({ cause }); if (!isThreadNotFound(cause)) retry(read); } }
    }
    function connect() {
      const cached = current();
      if (!cached || signal.aborted) return;
      const stream = new EventSource(`${THREAD_STREAM_PATH.replace(":threadId", encodeURIComponent(id!))}?afterSeq=${cached.snapshot.throughSeq}`);
      session.source = stream;
      stream.onerror = () => {
        if (signal.aborted || session.source !== stream) return;
        stream.close(); delete session.source; setError({ cause: new Error("Thread stream disconnected") }); retry(connect);
      };
      let ready = false;
      let buffered: ThreadLiveSnapshot | null = null;
      let missedTerminal: { runId: string; attemptId: string } | undefined;
      const receive = (frame: MessageEvent<string>) => {
        const previous = current();
        if (signal.aborted || session.source !== stream || !previous) return;
        let event;
        try { event = decodeSseFrame(threadStreamEventSchema, frame.data); }
        catch (cause) { setError({ cause }); void read(); return; }
        if ("threadId" in event && event.threadId !== id || event.type === "live.snapshot" && event.snapshot && event.snapshot.threadId !== id) return;
        const activeRunId = previous.snapshot.thread.activeRun?.runId;
        const incomingRunId = event.type === "live.snapshot" ? event.snapshot?.runId : "runId" in event ? event.runId : undefined;
        if (event.type === "live.snapshot" && event.snapshot && activeRunId !== incomingRunId &&
            !previous.snapshot.runs.some(run => run.id === incomingRunId && "finishedAt" in run)) {
          buffered = event.snapshot;
          return;
        }
        if (buffered && (incomingRunId === buffered.runId || event.type === "live.request") && event.type !== "live.snapshot" && event.type !== "live.heartbeat" && event.type !== "live.notice") {
          if (event.type === "live.terminal") { buffered = null; void read(); }
          else if ("runId" in event || event.type === "live.request") buffered = reduceLive(buffered, event);
          return;
        }
        if (event.type === "live.snapshot" && event.snapshot === null) buffered = null;
        if (activeRunId && incomingRunId && activeRunId !== incomingRunId) return;
        if (event.type === "sync.resync_required") { void read(); return; }
        if (event.type === "sync.ready") {
          ready = true; setError(null);
          if (missedTerminal) { putView({ ...previous, settling: missedTerminal }); void read(); }
          return;
        }
        if (event.type === "sync.event") {
          if (event.entry.threadId !== id || event.entry.seq <= previous.snapshot.throughSeq) return;
          if ((event.fromSeq ?? event.entry.seq) > previous.snapshot.throughSeq + 1) { void read(); return; }
          const change = event.entry.change;
          if (!ready && change.kind === "attemptUpdated" && change.attempt.native.kind === "terminal") missedTerminal = { runId: change.attempt.runId, attemptId: change.attempt.id };
          const snapshot = reduceChange(previous.snapshot, event.entry);
          if (snapshot !== previous.snapshot) { const restored = buffered && buffered.runId === snapshot.thread.activeRun?.runId ? buffered : null;
            putView({ ...previous, snapshot, ...(restored && { live: restored, notices: restored.notices ?? previous.notices ?? [] }) });
            if (restored) buffered = null;
            accept(snapshot); }
        } else if (event.type === "live.terminal") {
          putView({ ...previous, settling: event }); accept(previous.snapshot, event.runId); void read();
        } else if (event.type === "live.snapshot") putView({ ...previous, live: event.snapshot,
          ...(event.snapshot?.notices && { notices: event.snapshot.notices }) });
        else if (event.type === "live.notice") putView({ ...previous, notices: [...previous.notices?.filter(n => n.noticeId !== event.notice.noticeId) ?? [], event.notice].slice(-32) });
        else if (event.type !== "live.heartbeat") putView({ ...previous, live: reduceLive(previous.live ?? null, event) });
      };
      for (const schema of threadStreamEventSchema.options) stream.addEventListener(schema.shape.type.value, receive);
    }
    refreshRef.current = (threadId, force) => { if (id === threadId && (force || current()?.settling || !current())) void read(force); };
    const cached = current();
    if (!cached || cached.seeded || cached.settling) void read();
    else { putView(cached); accept(cached.snapshot); connect(); }
    return () => { refreshRef.current = () => {}; controller.abort(); session.source?.close(); delete session.source; clearTimeout(session.timer); };
  }, [id, active, onSnapshot]);
  return { snapshot: view?.snapshot, live: view?.live ?? null, notices: view?.notices ?? [], error, refresh: useCallback((force = false) => refreshRef.current(id, force), [id]) };
}
