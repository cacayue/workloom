import { isAccessDenied } from "@/api/member-access";
import { useQueryClient } from "@tanstack/react-query";
import { decodeSseFrame } from "@/api/decode-sse-frame";
import { receiveFrame, liveReceived, replayReceived, snapshotReceived } from "@/api/send-measurement";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { THREAD_STREAM_PATH, threadStreamEventSchema, type BoardView, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory, type ThreadStreamEvent } from "@workloom/contracts";
import { ThreadAccessRecheckError, checkedHistory, HISTORY_PAGE, onHistoryDenied, threads } from "./api";
import { ApiClientError, openThreadPage } from "@/api/orpc-client";
import { settleThreadInputFromSnapshot } from "./draft-store";
import { isThreadNotFound } from "./thread-failure";

import { clearView, getView, onViewCleared, putView, touchView, useThreadView } from "./thread-store";
import { reduceChange, reduceLive } from "./thread-reducer";

// Only a committed navigation starts this read. The mounted stream takes ownership;
// an unclaimed response is never published to the view cache.
type Opening = {
  id: string;
  controller: AbortController;
  result: ReturnType<typeof threads.snapshot>;
  authorized?: ThreadSnapshotWithHistory;
  claimed?: boolean;
};
let opening: Opening | undefined;
export class ThreadStreamDisconnected extends Error {}

function unavailable(id: string) {
  return { id, ready: false, error: { cause: new ApiClientError({ code: "Thread:NotFound", message: "Thread unavailable" }, 404) } };
}

// Browser back/forward and direct links do not pass through the sidebar.
export function useThreadAdmission(id: string | undefined) {
  const initial = () => id && opening?.id === id && opening.controller.signal.aborted ? unavailable(id) : ({
    id, ready: !id || !!getView(id)?.seeded ||
      (opening?.id === id && !opening.controller.signal.aborted && !!opening.authorized &&
        opening.authorized === getView(id)?.snapshot),
    error: null as { cause: unknown } | null,
  });
  const [state, setState] = useState(initial);
  if (state.id !== id) setState(initial());
  const pending = state.id === id && !state.ready && !state.error;
  useLayoutEffect(() => {
    if (!id) return;
    // A committed route can outlive the frame that started its read. Keep its
    // exact grant until the stream takes ownership or this route leaves.
    // Back/forward commits without a sidebar click. Check the exact cached
    // snapshot once and hand that same grant to the mounted stream.
    const cached = getView(id);
    if (!opening && cached && !cached.seeded && !cached.settling) {
      const controller = new AbortController();
      opening = { id, controller, result: checkedHistory(id, controller.signal, cached.snapshot) };
    }
    const request = opening?.id === id ? opening : undefined;
    if (request) request.claimed = true;
    const abandon = () => {
      if (request && opening === request) {
        opening = undefined;
        request.controller.abort();
      }
    };
    const stop = onViewCleared(id, () => {
      abandon();
      setState(unavailable(id));
    });
    return () => { stop(); abandon(); };
  }, [id]);
  useLayoutEffect(() => {
    if (!id || !pending) return;
    const controller = new AbortController();
    const stop = onViewCleared(id, () => controller.abort());
    // A sidebar cold read already checks access after the full response arrives.
    // Admit its snapshot and editor together instead of laying out an empty thread first.
    const initial = opening?.id === id ? opening : undefined;
    const cached = getView(id)?.snapshot;
    const admission = initial?.result ?? (cached ? checkedHistory(id, controller.signal, cached) : threads.snapshot(id, controller.signal));
    void admission.then(value => {
      if (controller.signal.aborted) return;
      if (!cached || initial) {
        if ((initial && (initial.controller.signal.aborted || opening !== initial)) || value.thread.id !== id) {
          setState({ id, ready: false, error: { cause: new Error("Thread read superseded") } });
          return;
        }
        if (initial) initial.authorized = value;
        if (value !== cached) {
          snapshotReceived(value);
          putView({ snapshot: value, delegationSeq: 1 });
        }
      }
      setState({ id, ready: true, error: null });
    },
      cause => { if (!controller.signal.aborted) setState({ id, ready: false, error: { cause } }); },
    );
    return () => { stop(); controller.abort(); };
  }, [id, pending]);
  const retry = useCallback(() => {
    if (opening?.id === id) {
      opening?.controller.abort();
      opening = undefined;
    }
    setState({ id, ready: false, error: null });
  }, [id]);
  return useMemo(() => ({ ...state, pending, retry }), [state, pending, retry]);
}

export function beginThreadOpen(id: string | undefined, navigate: () => void, onRemoved?: () => void) {
  opening?.controller.abort();
  opening = undefined;
  if (!id) return navigate();
  const cached = getView(id);
  if (cached?.seeded || cached?.settling) return navigate();
  const controller = new AbortController();
  const result = checkedHistory(id, controller.signal, cached
    ? cached.snapshot
    : openThreadPage(id, HISTORY_PAGE, controller.signal));
  const request: Opening = { id, controller, result };
  opening = request;
  const unsubscribe = onViewCleared(id, () => controller.abort());
  const release = () => {
    unsubscribe();
    // A revoked route may commit after the next frame. Hand it the denial,
    // not a fresh cold read. Leaving the route or a new selection releases it.
    if (opening === request && !request.claimed && !controller.signal.aborted) opening = undefined;
  };
  if (!cached) {
    void result.then(() => requestAnimationFrame(release), release);
    return navigate();
  }
  // Do not mount a cached destination (including its title) under a former grant.
  void result.then(snapshot => {
    if (opening !== request || controller.signal.aborted) return release();
    request.authorized = snapshot;
    navigate();
    requestAnimationFrame(release);
  }, () => {
    if (opening !== request) return release();
    if (controller.signal.aborted && onRemoved) {
      // A sidebar row can disappear. History, in contrast, still visits its slot.
      opening = undefined;
      onRemoved();
      return release();
    }
    navigate();
    requestAnimationFrame(release);
  });
}

function isDelegationRelevantChange(
  previous: ThreadSnapshotWithHistory,
  next: ThreadSnapshotWithHistory,
  change: Extract<ThreadStreamEvent, { type: "sync.event" }>["entry"]["change"],
): boolean {
  return (
    change.kind === "delegationUpdated" ||
    (change.kind === "systemMarkerRecorded" && change.marker.markerKind === "delegation_rejected") ||
    (change.kind === "threadUpdated" &&
      (previous.thread.collaborationEnabled !== next.thread.collaborationEnabled ||
        previous.thread.archivedAt !== next.thread.archivedAt)) ||
    (change.kind === "runUpdated" &&
      previous.runs.at(-1)?.firstContext?.policy.runtimeMode !== next.runs.at(-1)?.firstContext?.policy.runtimeMode)
  );
}

// A second member may transition while the Host is hydrating a blocked attempt.
export async function refreshDelegations(id: string, signal: AbortSignal) {
  while (!signal.aborted) {
    const before = getView(id)?.snapshot.delegations;
    const delegations = await threads.delegations(id, signal);
    const latest = getView(id);
    if (signal.aborted || !latest) return;
    if (latest.snapshot.delegations !== before) continue;
    const changed = JSON.stringify(delegations) !== JSON.stringify(before);
    putView({
      ...latest,
      delegationSeq: changed ? (latest.delegationSeq ?? 0) + 1 : latest.delegationSeq ?? 0,
      snapshot: { ...latest.snapshot, delegations },
    });
    return;
  }
}

export function useThreadStream(id: string | undefined, active: boolean) {
  const client = useQueryClient();
  const cachedView = useThreadView(id);
  const [retrySession, setRetrySession] = useState(0);
  const [liveThread, setLiveThread] = useState<string>();
  const streamScope = active && id ? id : null;
  const permitted = !!(opening?.id === id && opening?.authorized && opening.authorized === cachedView?.snapshot &&
    !opening.controller.signal.aborted);
  const [sessionState, setSessionState] = useState(() => ({ scope: streamScope, session: 1, permitted }));
  if (sessionState.scope !== streamScope) {
    setSessionState(prev => ({ scope: streamScope, session: prev.session + 1, permitted }));
  }
  const activeSession = sessionState.scope === streamScope ? sessionState.session : sessionState.session + 1;
  const view = active && (sessionState.scope === streamScope ? sessionState.permitted : permitted) ? cachedView : undefined;
  const [board, setBoard] = useState<{ session: number; value: BoardView | "error" }>();
  const [errorState, setErrorState] = useState<{ scope: string; session: number; cause: unknown } | null>(null);
  const error = streamScope && errorState?.scope === streamScope && errorState.session === activeSession
    ? { cause: errorState.cause }
    : null;
  const [delegationFailure, setDelegationFailure] = useState<{ session: number; cause: unknown }>();
  const retryDelegations = useRef<() => void>(() => {});
  const retryBoard = useRef<() => void>(() => {});
  const refreshRef = useRef<(threadId: string | undefined, force: boolean) => void>(() => {});
  useEffect(() => {
    if (!active || !id) return;
    const setError = (value: { cause: unknown } | null) => {
      setErrorState(value ? { scope: id, session: activeSession, cause: value.cause } : null);
    };
    const request = opening?.id === id ? opening : undefined;
    if (request) opening = undefined;
    const initial = request?.authorized && !request.controller.signal.aborted &&
      request.authorized === getView(id)?.snapshot ? request : undefined;
    const controller = initial?.controller ?? new AbortController();
    const signal = controller.signal;
    const current = () => getView(id);
    // Board bodies never enter the reusable thread cache or the durable event stream.
    const session: { generation: number; source?: EventSource; boardRequest?: AbortController; timer?: ReturnType<typeof setTimeout>; settlingRetries: number } = { generation: 0, settlingRetries: 0 };
    function clearBoard() {
      retryBoard.current = () => {};
      session.boardRequest?.abort();
      setBoard(undefined);
    }
    function refreshBoard() {
      if (current()?.snapshot.thread.archivedAt) return;
      session.boardRequest?.abort();
      retryBoard.current = () => { clearBoard(); refreshBoard(); };
      const request = new AbortController();
      session.boardRequest = request;
      void threads.board(id!, request.signal).then(value => {
        if (!request.signal.aborted) setBoard({ session: activeSession, value });
      }, () => {
        if (!request.signal.aborted) setBoard({ session: activeSession, value: "error" });
      });
    }
    function retry(work: () => void) { clearTimeout(session.timer); session.timer = setTimeout(work, 1000); }
    function accept(snapshot: ThreadSnapshotWithHistory, terminalRunId?: string) {
      setSessionState(prev => prev.session !== activeSession || prev.permitted ? prev : { ...prev, permitted: true });
      settleThreadInputFromSnapshot(id!, snapshot, terminalRunId);
    }
    async function read(admission?: Opening["result"]) {
      if (signal.aborted) return;
      clearTimeout(session.timer);
      // A terminal handoff refreshes history in the same reader. A disconnect invalidates the reader.
      if (!current()?.settling) clearBoard();
      const request = ++session.generation;
      session.source?.close(); delete session.source;
      setLiveThread(undefined);
      try {
        const value = await (admission ?? threads.snapshot(id!, signal));
        if (signal.aborted || request !== session.generation) return;
        if (value.thread.id !== id) throw new Error("Unexpected thread snapshot");
        snapshotReceived(value);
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
        if (previous?.snapshot.thread.collaborationEnabled && !value.thread.collaborationEnabled) {
          clearBoard();
        }
        putView({
          snapshot: value,
          delegationSeq: (previous?.delegationSeq ?? 0) + 1,
          ...(previous?.notices && { notices: previous.notices }),
        });
        setDelegationFailure(undefined);
        accept(value);
        setError(null);
        connect();
      } catch (cause) {
        if (!signal.aborted && request === session.generation) {
          clearBoard();
          setError({ cause });
          if (isThreadNotFound(cause) || isAccessDenied(cause)) clearView(id, client);
          else if (!(cause instanceof ThreadAccessRecheckError)) retry(read);
        }
      }
    }
    async function readDelegations() {
      const generation = session.generation;
      try {
        await refreshDelegations(id!, signal);
        if (!signal.aborted && generation === session.generation) setDelegationFailure(undefined);
      } catch (cause) {
        if (signal.aborted) return;
        if (isAccessDenied(cause) || isThreadNotFound(cause)) {
          setError({ cause });
          clearView(id, client);
          return;
        }
        if (generation === session.generation) setDelegationFailure({ session: activeSession, cause });
      }
    }
    retryDelegations.current = () => void readDelegations();
    function connect() {
      const cached = current();
      if (!cached || signal.aborted) return;
      const stream = new EventSource(`${THREAD_STREAM_PATH.replace(":threadId", encodeURIComponent(id!))}?afterSeq=${cached.snapshot.throughSeq}`);
      session.source = stream;
      stream.onerror = () => {
        if (signal.aborted || session.source !== stream) return;
        clearBoard();
        stream.close(); delete session.source;
        setLiveThread(undefined);
        setError({ cause: new ThreadStreamDisconnected("Thread stream disconnected") });
        // EventSource hides 403/404. Recheck access on the local snapshot before reconnecting.
        retry(read);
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
        receiveFrame(event);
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
          refreshBoard();
          if (missedTerminal) { putView({ ...previous, settling: missedTerminal }); void read(); }
          return;
        }
        if (event.type === "sync.event") {
          if (event.entry.threadId !== id || event.entry.seq <= previous.snapshot.throughSeq) return;
          if ((event.fromSeq ?? event.entry.seq) > previous.snapshot.throughSeq + 1) { void read(); return; }
          const change = event.entry.change;
          if (change.kind === "historyChanged") {
            void client.invalidateQueries({ queryKey: ["transcript-page", id] });
            void read();
            return;
          }
          if (change.kind === "timelineItemRecorded" && change.item.kind === "assistant_message" &&
              change.item.finishedAt && previous.snapshot.runs.some(run => run.id === change.runId && "finishedAt" in run)) {
            void read();
            return;
          }
          if (ready && change.kind === "boardChanged") {
            refreshBoard();
          }
          if (!ready && change.kind === "attemptUpdated") {
            const { id: attemptId, runId, native, dispatch } = change.attempt;
            // A Host restart settles the attempt without a native terminal event.
            if (native.kind === "terminal" || (dispatch.kind === "possiblyDelivered" && dispatch.loss)) {
              missedTerminal = { runId, attemptId };
            }
          }
          const snapshot = reduceChange(previous.snapshot, event.entry);
          if (snapshot !== previous.snapshot) {
            const delegationSeq = isDelegationRelevantChange(previous.snapshot, snapshot, change)
              ? (previous.delegationSeq ?? 0) + 1
              : previous.delegationSeq ?? 0;
            const restored = buffered && buffered.runId === snapshot.thread.activeRun?.runId ? buffered : null;
            if (!ready && change.kind === "runUpdated") replayReceived(id!, change.run.inputId, change.run.id);
            if (!ready && change.kind === "inputUpdated") replayReceived(id!, change.input.id);
            if (restored) liveReceived(snapshot, restored);
            putView({ ...previous, delegationSeq, snapshot, ...(restored && { live: restored, notices: restored.notices ?? previous.notices ?? [] }) });
            if (restored) {
              buffered = null;
              setLiveThread(id);
            }
            if (ready && change.kind === "threadUpdated") {
              const archivedChanged = previous.snapshot.thread.archivedAt !== snapshot.thread.archivedAt;
              const collaborationRevoked = previous.snapshot.thread.collaborationEnabled && !snapshot.thread.collaborationEnabled;
              const collaborationRestored = !previous.snapshot.thread.collaborationEnabled && snapshot.thread.collaborationEnabled;
              if (archivedChanged || collaborationRevoked) {
                clearBoard();
                if (!snapshot.thread.archivedAt) refreshBoard();
              } else if (collaborationRestored) {
                refreshBoard();
              }
            }
            accept(snapshot);
            if (change.kind === "delegationUpdated" && change.delegation.status === "blocked" ||
              change.kind === "systemMarkerRecorded" && change.marker.markerKind === "delegation_rejected" ||
              change.kind === "runUpdated" && "finishedAt" in change.run && (
                snapshot.inputs?.some(input => input.id === change.run.inputId && input.executionMentions?.some(entry => entry.kind === "target")) ||
                snapshot.systemMarkers?.some(({ marker }) => marker.markerKind === "delegation_requested" && marker.inputId === change.run.inputId)
              )) {
              void readDelegations();
            }
          }
        } else if (event.type === "live.terminal") {
          putView({ ...previous, settling: event }); accept(previous.snapshot, event.runId); void read();
        } else if (event.type === "live.snapshot") {
          // A reconnected idle thread already has an authoritative empty live state.
          // Keep the first null: undefined still exposes the snapshot's pending requests.
          if (event.snapshot === null && previous.live === null) return;
          if (event.snapshot) liveReceived(previous.snapshot, event.snapshot);
          putView({ ...previous, live: event.snapshot, ...(event.snapshot?.notices && { notices: event.snapshot.notices }) });
          setLiveThread(event.snapshot ? id : undefined);
        } else if (event.type === "live.notice") putView({ ...previous, notices: [...previous.notices?.filter(n => n.noticeId !== event.notice.noticeId) ?? [], event.notice].slice(-32) });
        else if (event.type !== "live.heartbeat") {
          const live = reduceLive(previous.live ?? null, event);
          if (event.type === "live.message" && live && live !== previous.live) liveReceived(previous.snapshot, live, event.message);
          putView({ ...previous, live });
        }
      };
      for (const schema of threadStreamEventSchema.options) stream.addEventListener(schema.shape.type.value, receive);
    }
    refreshRef.current = (threadId, force) => { if (id === threadId && (force || current()?.settling || !current())) void read(); };
    const cached = current();
    if (!cached || cached.seeded || cached.settling) void read(initial?.result);
    else if (initial?.authorized === cached.snapshot) {
      touchView(id);
      accept(cached.snapshot);
      connect();
    } else {
      const validated = initial?.result ?? checkedHistory(id, signal, cached.snapshot);
      void validated.then(() => {
        if (signal.aborted || session.generation) return;
        touchView(id);
        accept(cached.snapshot);
        connect();
      }, cause => {
        if (signal.aborted || session.generation) return;
        setError({ cause });
        if (isThreadNotFound(cause) || isAccessDenied(cause)) clearView(id, client);
        else if (!(cause instanceof ThreadAccessRecheckError)) retry(read);
      });
    }
    const close = () => {
      retryBoard.current = () => {};
      refreshRef.current = () => {};
      retryDelegations.current = () => {};
      session.boardRequest?.abort();
      controller.abort();
      session.source?.close();
      delete session.source;
      clearTimeout(session.timer);
      setLiveThread(undefined);
    };
    const unsubscribe = onViewCleared(id, () => {
      close();
      clearBoard();
      // An explicit access retry must acquire a new signal, never reuse the revoked reader.
      refreshRef.current = (threadId, force) => {
        if (force && threadId === id) setRetrySession(value => value + 1);
      };
    });
    const stopDenied = onHistoryDenied((threadId, cause) => {
      if (threadId === id) {
        setSessionState(prev => prev.session !== activeSession ? prev : { ...prev, permitted: false });
        setError({ cause });
        if (!signal.aborted) clearView(id, client);
      }
    });
    return () => { stopDenied(); unsubscribe(); close(); };
  }, [id, active, activeSession, client, retrySession]);
  return {
    board: active && board?.session === activeSession ? board.value : "loading" as const,
    retryBoard: useCallback(() => retryBoard.current(), []),
    delegationError: active && view && delegationFailure?.session === activeSession ? delegationFailure.cause : undefined,
    retryDelegations: useCallback(() => retryDelegations.current(), []),
    snapshot: view?.snapshot, seeded: !!view?.seeded, delegationSeq: view?.delegationSeq ?? 0, live: view?.live, notices: view?.notices ?? [], error,
    requestsReady: active && !!view?.live && liveThread === id && !error,
    refresh: useCallback((force = false) => refreshRef.current(id, force), [id]),
  };
}
