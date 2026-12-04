import { useEffect, useState } from "react";
import { threads } from "./api";
import { putView, useThreadStore } from "./thread-store";

const inFlight = new Map<string, { request: ReturnType<typeof threads.snapshot>; controller: AbortController }>();

// Navigation takes ownership of a pending hover read instead of fetching the same history twice.
export function claimThreadPrefetch(id: string) {
  const entry = inFlight.get(id);
  inFlight.delete(id);
  return entry?.request;
}

function createIntent() {
  const releases = new Map<string, ReturnType<typeof setTimeout>>();
  let delay: ReturnType<typeof setTimeout> | undefined;
  function retain(id: string) {
    clearTimeout(releases.get(id));
    releases.delete(id);
  }
  function start(id: string) {
    clearTimeout(delay);
    retain(id);
    const cached = useThreadStore.getState().views.get(id);
    if (cached && !cached.seeded || inFlight.has(id)) return;
    const controller = new AbortController();
    const request = threads.snapshot(id, controller.signal);
    const entry = { controller, request };
    inFlight.set(id, entry);
    void request.then(snapshot => {
      if (inFlight.get(id) === entry && useThreadStore.getState().views.get(id) === cached) putView({ snapshot });
    }, () => { /* Navigation owns visible errors and retries. */ }).finally(() => {
      if (inFlight.get(id) === entry) inFlight.delete(id);
    });
  }
  function release(id: string) {
    retain(id);
    inFlight.get(id)?.controller.abort();
    inFlight.delete(id);
  }
  return {
    enter(id: string, pointerType: string) {
      if (pointerType !== "mouse") return;
      retain(id);
      clearTimeout(delay);
      delay = setTimeout(() => start(id), 150);
    },
    down: start,
    leave(id: string) {
      clearTimeout(delay);
      retain(id);
      if (inFlight.has(id)) releases.set(id, setTimeout(() => release(id), 1000));
    },
    dispose() {
      clearTimeout(delay);
      for (const id of releases.keys()) release(id);
      for (const id of inFlight.keys()) release(id);
    },
  };
}

export function useThreadIntentPrefetch() {
  const [intent] = useState(createIntent);
  useEffect(() => () => intent.dispose(), [intent]);
  return intent;
}
