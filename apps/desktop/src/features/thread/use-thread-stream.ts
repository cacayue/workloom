import { useQueryClient } from "@tanstack/react-query";
import { decodeSseFrame } from "@/api/decode-sse-frame";
import { openStream } from "./opening-stream";
import { markOpen } from "./open-timing";
import { receiveFrame, liveReceived, replayReceived, snapshotReceived } from "@/api/send-measurement";
import { classifyDecodeFailure, classifySnapshotStatus, createStreamDiagnostic } from "@/api/session-diagnostics";
import { useCallback, useEffect, useEffectEvent, useState, useRef } from "react";
import { withCurrentReply, threadStreamEventSchema, type BoardView, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory, type ThreadStreamEvent } from "@workloom/contracts";
import { ThreadAccessRecheckError, checkedHistory, onHistoryDenied, threads } from "./api";
import { hasThreadGrant, takeThreadGrant } from "./thread-admission";
import { settleThreadInputFromSnapshot } from "./draft-store";
import { isThreadRevoked } from "./thread-failure";

import {
  acceptsDetail,
  applyThreadRunExecutionOutcomes,
  applyThreadSnapshotExecutionOutcomes,
  clearView,
  getThreadOutcomeEpoch,
  getView,
  invalidateThreadOutcomes,
  onViewCleared,
  putView,
  recordThreadOutcomeObserved,
  touchView,
  useThreadView,
} from "./thread-store";
import { reduceChange, reduceLive } from "./thread-reducer";

export class ThreadStreamDisconnected extends Error {}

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

export function useThreadStream(id: string | undefined, active: boolean, memberGrant?: WeakRef<ThreadSnapshotWithHistory>) {
  const client = useQueryClient();
  const cachedView = useThreadView(id);
  const [retrySession, setRetrySession] = useState(0);
  const [streamReady, setStreamReady] = useState<{
    scope: string;
    session: number;
    generation: number;
    live: boolean;
    syncReady: boolean;
  } | null>(null);
  const streamScope = active && id ? id : null;
  const permitted = hasThreadGrant(id, cachedView?.snapshot) ||
    (!!cachedView && memberGrant?.deref() === cachedView.snapshot);
  const admittedMember = useEffectEvent((snapshot: ThreadSnapshotWithHistory) => memberGrant?.deref() === snapshot);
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
  const refreshRef = useRef<(threadId: string | undefined, force: boolean) => Promise<boolean | undefined> | void>(() => {});
  useEffect(() => {
    if (!active || !id) return;
    const setError = (value: { cause: unknown } | null) => {
      setErrorState(value ? { scope: id, session: activeSession, cause: value.cause } : null);
    };
    const initial = takeThreadGrant(id);
    const controller = initial?.controller ?? new AbortController();
    const signal = controller.signal;
    const current = () => getView(id);
    // Board bodies never enter the reusable thread cache or the durable event stream.
    const diag = initial?.stream?.diag ?? createStreamDiagnostic(id);
    const session: {
      generation: number;
      connectionId?: string | undefined;
      retryTrigger?: "stream_error" | "resync" | "snapshot_error" | "manual";
      closedReason?: "switch" | "access_revoked";
      source?: EventSource;
      boardRequest?: AbortController;
      timer?: ReturnType<typeof setTimeout>;
      settlingRetries: number;
      outcomeInFlight: Map<string, number>;
      outcomePendingSeq: Map<string, number>;
    } = {
      generation: 0,
      settlingRetries: 0,
      outcomeInFlight: new Map(),
      outcomePendingSeq: new Map(),
    };
    async function refreshExecutionOutcomes(runId: string, observedSeq: number) {
      recordThreadOutcomeObserved(id!, runId, observedSeq);
      const generation = session.generation;
      if (session.outcomeInFlight.get(runId) === generation) {
        const prevPending = session.outcomePendingSeq.get(runId) ?? 0;
        if (observedSeq > prevPending) session.outcomePendingSeq.set(runId, observedSeq);
        return;
      }
      session.outcomeInFlight.set(runId, generation);
      const expectedEpoch = getThreadOutcomeEpoch(id);
      let appliedThroughSeq: number | undefined;
      try {
        const result = await threads.executionOutcomes(id!, runId, signal);
        if (signal.aborted || generation !== session.generation) return;
        const latest = current();
        if (!latest) return;
        if (!result) {
          if (latest.snapshot.executionOutcomes !== undefined) void read();
          return;
        }
        const applied = applyThreadRunExecutionOutcomes(id!, result, {
          minSeq: observedSeq,
          expectedEpoch,
          expectedRunId: runId,
        });
        if (applied) appliedThroughSeq = result.throughSeq;
      } catch (cause) {
        if (signal.aborted || generation !== session.generation) return;
        if (isThreadRevoked(cause)) {
          setError({ cause });
          clearView(id, client);
        }
      } finally {
        if (session.outcomeInFlight.get(runId) === generation) {
          session.outcomeInFlight.delete(runId);
          const pendingSeq = session.outcomePendingSeq.get(runId);
          session.outcomePendingSeq.delete(runId);
          if (
            pendingSeq !== undefined &&
            !signal.aborted &&
            generation === session.generation &&
            (appliedThroughSeq === undefined || appliedThroughSeq < pendingSeq)
          ) {
            void refreshExecutionOutcomes(runId, pendingSeq);
          }
        }
      }
    }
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
    async function read(admission?: Promise<ThreadSnapshotWithHistory>) {
      if (signal.aborted) return;
      clearTimeout(session.timer);
      if (session.retryTrigger) {
        diag.recovery(session.connectionId, "retry", { trigger: session.retryTrigger });
        delete session.retryTrigger;
      }
      // A terminal handoff refreshes history in the same reader. A disconnect invalidates the reader.
      if (!current()?.settling) clearBoard();
      const request = ++session.generation;
      if (session.source) {
        diag.close(session.connectionId, "reconnect");
        session.source.close(); delete session.source;
      }
      setStreamReady(null);
      try {
        const value = await (admission ?? threads.snapshot(id!, signal));
        if (signal.aborted || request !== session.generation) return;
        diag.recovery(session.connectionId, "snapshot_returned", { throughSeq: value.throughSeq });
        const previous = current();
        if (!acceptsDetail(id!, previous, value.thread.id, value.throughSeq, "snapshot")) {
          throw new Error("Unexpected or outdated thread snapshot");
        }
        snapshotReceived(value);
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
        const mergedSnapshot = applyThreadSnapshotExecutionOutcomes(previous, value);
        putView({
          snapshot: withCurrentReply(mergedSnapshot.snapshot, previous?.live),
          ...(mergedSnapshot.outcomeWatermarks && { outcomeWatermarks: mergedSnapshot.outcomeWatermarks }),
          outcomeEpoch: mergedSnapshot.outcomeEpoch,
          delegationSeq: (previous?.delegationSeq ?? 0) + 1,
          ...(previous?.notices && { notices: previous.notices }),
        });
        setDelegationFailure(undefined);
        accept(value);
        // A snapshot repairs a read failure, but only sync.ready restores the live stream.
        setErrorState(previous => previous && previous.scope === id && previous.session === activeSession &&
          previous.cause instanceof ThreadStreamDisconnected ? previous : null);
        connect();
        return true;
      } catch (cause) {
        if (!signal.aborted && request === session.generation) {
          if (isThreadRevoked(cause)) {
            if (!session.closedReason) {
              session.closedReason = "access_revoked";
              diag.close(session.connectionId, "access_revoked");
            }
          } else {
            diag.failure(session.connectionId, {
              reason: "snapshot_error",
              stage: "snapshot",
              status: classifySnapshotStatus(cause),
            });
            session.retryTrigger = "snapshot_error";
          }
          clearBoard();
          setError({ cause });
          if (isThreadRevoked(cause)) clearView(id, client);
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
        if (isThreadRevoked(cause)) {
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
      const early = initial?.stream?.claim(cached.snapshot.throughSeq);
      if (initial) delete initial.stream;
      const { stream, connectionId } = early ?? openStream(id!, cached.snapshot.throughSeq, diag);
      session.connectionId = connectionId;
      const streamGeneration = session.generation;
      session.source = stream;
      stream.onerror = () => {
        if (signal.aborted || session.source !== stream) return;
        diag.failure(connectionId, { reason: "stream_error" });
        session.retryTrigger = "stream_error";
        invalidateThreadOutcomes(id);
        clearBoard();
        stream.close(); delete session.source;
        setStreamReady(null);
        setError({ cause: new ThreadStreamDisconnected("Thread stream disconnected") });
        // EventSource hides 403/404. Recheck access on the local snapshot before reconnecting.
        retry(read);
      };
      let ready = false;
      let liveObserved = false;
      let operableReported = false;
      const reportOperable = (throughSeq?: number) => {
        if (operableReported || !ready || !liveObserved) return;
        operableReported = true;
        diag.recovery(connectionId, "operable", { throughSeq });
      };
      let buffered: ThreadLiveSnapshot | null = null;
      let missedTerminal: { runId: string; attemptId: string } | undefined;
      const receive = (frame: MessageEvent<string>) => {
        const previous = current();
        if (signal.aborted || session.source !== stream || !previous) return;
        let event;
        try { event = decodeSseFrame(threadStreamEventSchema, frame.data); }
        catch (cause) {
          diag.failure(connectionId, { reason: "decode_error", ...classifyDecodeFailure(cause) });
          session.retryTrigger = "resync";
          setError({ cause }); void read(); return;
        }
        if ("threadId" in event && event.threadId !== id || event.type === "live.snapshot" && event.snapshot && event.snapshot.threadId !== id) return;
        if (import.meta.env.DEV) {
          if (event.type === "sync.ready" || event.type === "sync.resync_required" || event.type === "live.snapshot")
            markOpen(id!, event.type, true, connectionId);
          if ((event.type === "live.snapshot" && event.snapshot?.streamingMessages.some(m => m.text.trim())) ||
              (event.type === "live.message" && event.message.text.trim())) markOpen(id!, "live.text", false, connectionId);
        }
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
        if (event.type === "sync.resync_required") {
          diag.failure(connectionId, { reason: "resync_required" });
          session.retryTrigger = "resync";
          void read();
          return;
        }
        if (event.type === "sync.ready") {
          ready = true; setError(null);
          diag.recovery(connectionId, "sync_ready", { throughSeq: event.throughSeq });
          refreshBoard();
          if (missedTerminal) { putView({ ...previous, settling: missedTerminal }); void read(); return; }
          setStreamReady(prev => ({
            scope: id!,
            session: activeSession,
            generation: streamGeneration,
            live: prev && prev.scope === id && prev.session === activeSession && prev.generation === streamGeneration ? prev.live : false,
            syncReady: true,
          }));
          reportOperable(event.throughSeq);
          return;
        }
        if (event.type === "sync.event") {
          if (!acceptsDetail(id!, previous, event.entry.threadId, event.entry.seq, "delta")) return;
          if ((event.fromSeq ?? event.entry.seq) > previous.snapshot.throughSeq + 1) {
            diag.failure(connectionId, { reason: "sequence_gap" });
            session.retryTrigger = "resync";
            void read();
            return;
          }
          const change = event.entry.change;
          if (change.kind === "historyChanged") {
            void client.invalidateQueries({ queryKey: ["transcript-page", id] });
            void client.invalidateQueries({ queryKey: ["transcript-find", id] });
            if (change.executionRunId) {
              void client.invalidateQueries({ queryKey: ["turn-process", id, change.executionRunId] });
              if (previous.snapshot.executionOutcomes !== undefined) {
                const nextSnapshot = reduceChange(previous.snapshot, event.entry);
                putView({ ...previous, snapshot: nextSnapshot });
                void refreshExecutionOutcomes(change.executionRunId, event.entry.seq);
                return;
              }
            }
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
            diag.watermark(connectionId, event.entry.seq, snapshot.throughSeq);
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
              liveObserved = true;
              diag.recovery(connectionId, "requests_checked", { throughSeq: snapshot.throughSeq });
              setStreamReady(prev => ({
                scope: id!,
                session: activeSession,
                generation: streamGeneration,
                live: true,
                syncReady: prev && prev.scope === id && prev.session === activeSession && prev.generation === streamGeneration ? prev.syncReady : false,
              }));
              reportOperable(snapshot.throughSeq);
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
            if (ready && previous.snapshot.executionOutcomes !== undefined) {
              const terminalRunId =
                change.kind === "runUpdated" && "finishedAt" in change.run
                  ? change.run.id
                  : change.kind === "attemptUpdated" && (
                      change.attempt.native.kind === "terminal" ||
                      (change.attempt.dispatch.kind === "possiblyDelivered" && change.attempt.dispatch.loss)
                    )
                    ? change.attempt.runId
                    : undefined;
              if (terminalRunId) void refreshExecutionOutcomes(terminalRunId, event.entry.seq);
            }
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
          liveObserved = true;
          diag.recovery(connectionId, "requests_checked", { throughSeq: previous.snapshot.throughSeq });
          setStreamReady(prev => {
            if (event.snapshot) {
              return {
                scope: id!,
                session: activeSession,
                generation: streamGeneration,
                live: true,
                syncReady: prev && prev.scope === id && prev.session === activeSession && prev.generation === streamGeneration ? prev.syncReady : false,
              };
            }
            return prev && prev.scope === id && prev.session === activeSession && prev.generation === streamGeneration
              ? { ...prev, live: false }
              : null;
          });
          reportOperable(previous.snapshot.throughSeq);
        } else if (event.type === "live.notice") putView({ ...previous, notices: [...previous.notices?.filter(n => n.noticeId !== event.notice.noticeId) ?? [], event.notice].slice(-32) });
        else if (event.type !== "live.heartbeat") {
          const live = reduceLive(previous.live ?? null, event);
          if (event.type === "live.message" && live && live !== previous.live) liveReceived(previous.snapshot, live, event.message);
          putView({ ...previous, live });
        }
      };
      for (const schema of threadStreamEventSchema.options) stream.addEventListener(schema.shape.type.value, receive);
      if (early) for (const frame of early.frames.splice(0)) receive(frame);
    }
    refreshRef.current = (threadId, force) => {
      if (id === threadId && (force || current()?.settling || !current())) {
        if (force) session.retryTrigger = "manual";
        return read();
      }
    };
    const cached = current();
    if (!cached || cached.seeded || cached.settling) void read(initial?.result);
    else if (initial?.authorized === cached.snapshot || admittedMember(cached.snapshot)) {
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
        if (isThreadRevoked(cause)) clearView(id, client);
        else if (!(cause instanceof ThreadAccessRecheckError)) retry(read);
      });
    }
    const close = () => {
      retryBoard.current = () => {};
      refreshRef.current = () => {};
      retryDelegations.current = () => {};
      session.boardRequest?.abort();
      controller.abort();
      if (session.source) {
        session.source.close();
        delete session.source;
        if (!session.closedReason) {
          session.closedReason = "switch";
          diag.close(session.connectionId, "switch");
        }
      }
      clearTimeout(session.timer);
      setStreamReady(null);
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
        if (!session.closedReason) {
          session.closedReason = "access_revoked";
          diag.close(session.connectionId, "access_revoked");
        }
        setSessionState(prev => prev.session !== activeSession ? prev : { ...prev, permitted: false });
        setError({ cause });
        if (!signal.aborted) clearView(id, client);
      }
    });
    return () => { stopDenied(); unsubscribe(); close(); };
  }, [id, active, activeSession, client, retrySession]);
  const syncReady = Boolean(active && !error && streamScope && streamReady?.scope === streamScope &&
    streamReady.session === activeSession && streamReady.syncReady);
  return {
    board: active && board?.session === activeSession ? board.value : "loading" as const,
    retryBoard: useCallback(() => retryBoard.current(), []),
    delegationError: active && view && delegationFailure?.session === activeSession ? delegationFailure.cause : undefined,
    retryDelegations: useCallback(() => retryDelegations.current(), []),
    snapshot: view?.snapshot, seeded: !!view?.seeded, delegationSeq: view?.delegationSeq ?? 0, live: view?.live, notices: view?.notices ?? [], error,
    syncReady,
    requestsReady: syncReady && !!view?.live && !!streamReady?.live,
    refresh: useCallback((force = false) => { void refreshRef.current(id, force); }, [id]),
    checkSnapshot: useCallback(async () => {
      if (!await refreshRef.current(id, true)) throw new Error("Snapshot not confirmed");
    }, [id]),
  };
}
