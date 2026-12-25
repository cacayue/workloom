import { useEffect, useState } from "react";
import { threads } from "./api";
import { getView } from "./thread-store";

type IntentRead = { id: string; request: ReturnType<typeof threads.snapshot>; controller: AbortController; ready: boolean; expiry?: ReturnType<typeof setTimeout> };
let pending: IntentRead | undefined;

// Until navigation claims it, the result never enters the thread view cache.
export function claimThreadPrefetch(id: string, signal: AbortSignal) {
  const entry = pending;
  if (entry?.id !== id) return;
  pending = undefined;
  clearTimeout(entry.expiry);
  const cancel = () => entry.controller.abort();
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  return { ready: entry.ready, request: entry.request.finally(() => signal.removeEventListener("abort", cancel)) };
}

function createIntent() {
  let scheduled: { id: string; timer: ReturnType<typeof setTimeout> } | undefined;
  function clearScheduled() {
    clearTimeout(scheduled?.timer);
    scheduled = undefined;
  }
  function release(entry: IntentRead | undefined = pending) {
    if (!entry || pending !== entry) return;
    clearTimeout(entry.expiry);
    entry.controller.abort();
    pending = undefined;
  }
  function start(id: string) {
    clearScheduled();
    const cached = getView(id);
    if (cached && !cached.seeded || pending?.id === id) return;
    release();
    const controller = new AbortController();
    const request = threads.snapshot(id, controller.signal);
    const entry: IntentRead = { id, controller, request, ready: false };
    pending = entry;
    void request.then(() => {
      entry.ready = true;
      if (pending === entry && entry.expiry === undefined) entry.expiry = setTimeout(() => release(entry), 1_000);
    }, () => release(entry));
  }
  return {
    enter(id: string) {
      clearScheduled();
      scheduled = { id, timer: setTimeout(() => start(id), 70) };
    },
    down: start,
    leave(id: string) {
      if (scheduled?.id === id) clearScheduled();
      const entry = pending;
      if (entry?.id === id) {
        clearTimeout(entry.expiry);
        entry.expiry = setTimeout(() => release(entry), 120);
      }
    },
    dispose() {
      clearScheduled();
      release();
    },
  };
}

export function useThreadIntentPrefetch() {
  const [intent] = useState(createIntent);
  useEffect(() => () => intent.dispose(), [intent]);
  return intent;
}
