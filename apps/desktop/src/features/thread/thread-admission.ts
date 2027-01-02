import { prepareStream } from "./opening-stream";
import { markOpen, startOpenTiming, targetReply } from "./open-timing";
import type { ThreadSnapshotWithHistory } from "@workloom/contracts";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { ApiClientError, openThreadPage } from "@/api/orpc-client";
import { snapshotReceived } from "@/api/send-measurement";
import { checkedHistory, HISTORY_PAGE, threads } from "./api";
import { acceptsDetail, getView, onViewCleared, putView } from "./thread-store";

// Only a committed navigation starts this read. The mounted stream takes ownership;
// an unclaimed response is never published to the view cache.
type Opening = {
  id: string;
  controller: AbortController;
  result: ReturnType<typeof threads.snapshot>;
  authorized?: ThreadSnapshotWithHistory;
  claimed?: boolean;
  stream?: ReturnType<typeof prepareStream>;
};
let opening: Opening | undefined;

export function hasThreadGrant(id: string | undefined, snapshot: ThreadSnapshotWithHistory | undefined) {
  return !!(opening && opening.id === id && opening.authorized && opening.authorized === snapshot &&
    !opening.controller.signal.aborted);
}

export function takeThreadGrant(id: string) {
  if (opening?.id !== id) return;
  const grant = hasThreadGrant(id, getView(id)?.snapshot) ? opening : undefined;
  if (!grant) opening.controller.abort();
  opening = undefined;
  return grant;
}

function unavailable(id: string) {
  return { id, ready: false, error: { cause: new ApiClientError({ code: "Thread:NotFound", message: "Thread unavailable" }, 404) } };
}

// Browser back/forward and direct links do not pass through the sidebar.
export function useThreadAdmission(id: string | undefined) {
  const initial = () => id && opening?.id === id && opening.controller.signal.aborted ? unavailable(id) : ({
    id, ready: !id || !!getView(id)?.seeded || hasThreadGrant(id, getView(id)?.snapshot),
    error: null as { cause: unknown } | null,
  });
  const [state, setState] = useState(initial);
  if (state.id !== id) setState(initial());
  const pending = state.id === id && !state.ready && !state.error;
  useLayoutEffect(() => {
    if (!id) return;
    // A committed route can outlive the frame that started its read. Keep its
    // exact grant until the stream takes ownership or this route leaves.
    if (opening?.id === id) opening.claimed = true;
    const abandon = () => {
      if (opening?.id === id && opening.claimed) {
        opening.controller.abort();
        opening = undefined;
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
    const view = getView(id);
    const cached = view?.snapshot;
    const read = (signal: AbortSignal) => cached ? checkedHistory(id, signal, cached) : threads.snapshot(id, signal);
    // A direct link or explicit retry has no sidebar request. Hand the stream
    // this exact checked snapshot too, not a second check after the editor opens.
    if (!opening && !view?.settling && !view?.seeded) {
      const owner = new AbortController();
      opening = { id, controller: owner, result: read(owner.signal), claimed: true };
    }
    const initial = opening?.id === id ? opening : undefined;
    const admission = initial?.result ?? read(controller.signal);
    void admission.then(value => {
      if (controller.signal.aborted) return;
      if (!cached || initial) {
        if ((initial && (initial.controller.signal.aborted || opening !== initial)) || !acceptsDetail(id, getView(id), value.thread.id, value.throughSeq, "snapshot")) {
          setState({ id, ready: false, error: { cause: new Error("Thread read superseded") } });
          return;
        }
        if (initial) {
          initial.authorized = value;
          initial.stream ??= prepareStream(id, value.throughSeq, initial.controller.signal);
        }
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

export function beginThreadOpen(id: string | undefined, navigate: () => Promise<void> | undefined, onRemoved?: () => void) {
  opening?.controller.abort();
  opening = undefined;
  const cached = id ? getView(id) : undefined;
  startOpenTiming(id, !!cached);
  if (!id) return navigate();
  if (cached?.seeded || cached?.settling) return navigate();
  const controller = new AbortController();
  const page = cached ? cached.snapshot : openThreadPage(id, HISTORY_PAGE, controller.signal);
  if (import.meta.env.DEV && page instanceof Promise) {
    void page.then(() => {
      if (!controller.signal.aborted) markOpen(id, "snapshot");
    }, () => {});
  }
  const result = checkedHistory(id, controller.signal, page);
  if (import.meta.env.DEV) void result.then(value => {
    if (controller.signal.aborted) return;
    markOpen(id, "access");
    targetReply(id, value.thread.activeRun?.runId ?? value.runs.at(-1)?.id);
  }, () => {});
  const request: Opening = { id, controller, result };
  opening = request;
  const unsubscribe = onViewCleared(id, () => controller.abort());
  const release = () => {
    unsubscribe();
    if (opening === request && !request.claimed) {
      opening = undefined;
      controller.abort();
    }
  };
  // The next frame can precede popstate. Let the actual route take ownership
  // of either the grant or the denial, and discard a superseded navigation.
  const commit = () => {
    const navigation = navigate();
    if (navigation) void navigation.then(release, release);
    else release();
  };
  if (!cached) {
    // The read may reject before React attaches the route's error handler.
    void result.catch(() => {});
    return commit();
  }
  // Do not mount a cached destination (including its title) under a former grant.
  void result.then(snapshot => {
    if (opening !== request || controller.signal.aborted) return release();
    request.authorized = snapshot;
    request.stream = prepareStream(id, snapshot.throughSeq, controller.signal);
    commit();
  }, () => {
    if (opening !== request) return release();
    if (controller.signal.aborted && onRemoved) {
      // A sidebar row can disappear. History, in contrast, still visits its slot.
      opening = undefined;
      onRemoved();
      return release();
    }
    commit();
  });
}
