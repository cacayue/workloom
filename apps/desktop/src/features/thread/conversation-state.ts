import { useCallback, useEffect, useState } from "react";
import type { ThreadSnapshotWithHistory } from "@workloom/contracts";
import { threads } from "./api";
import { updateThreadInput, useDraftStore, type ThreadInput } from "./draft-store";

function settleDraft(draft: ThreadInput, snapshot: ThreadSnapshotWithHistory): ThreadInput {
  if (draft.pendingMessage) {
    const { runId } = draft.pendingMessage;
    const run = snapshot.runs.find(run => run.id === runId);
    const hasUserMessage = snapshot.attempts.some(({ runId: attemptRun, instanceId, native }) => {
      if (attemptRun !== runId || native.kind === "unobserved") return false;
      return snapshot.history?.some(entry => entry.status === "available" && entry.binding.instanceId === instanceId &&
        entry.value.messages.some(message => message.role === "user" && message.providerTurnId === native.turnId));
    });
    const runEnded = !!run && run.status !== "queued" && run.status !== "running" && !draft.acceptedRun;
    if (hasUserMessage || runEnded) {
      draft = { ...draft };
      delete draft.pendingMessage;
    }
  }
  if (!draft.acceptedRun) return draft;
  const run = snapshot.runs.find(run => run.id === draft.acceptedRun);
  if (!run || run.status === "queued") return draft;
  const { selection, prompt } = draft;
  return {
    ...(selection && { selection }),
    prompt: run.status === "failed" && run.error.code === "Runtime:WorktreeUnavailable" ? prompt : "",
    ...(run.status === "running" && { pendingMessage: { runId: run.id, text: prompt } }),
  };
}

export function useConversationRead(id: string | undefined, active: boolean, onSnapshot: (snapshot: ThreadSnapshotWithHistory) => void) {
  const [snapshot, setSnapshot] = useState<ThreadSnapshotWithHistory>();
  const [error, setError] = useState<{ cause: unknown } | null>(null);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!active || id === undefined) return;
    const threadId = id;
    const controller = new AbortController();
    const { signal } = controller;
    const task: { timer?: ReturnType<typeof setTimeout> } = {};

    async function poll(cursor?: number, last?: ThreadSnapshotWithHistory) {
      let next = cursor;
      let latest = last;
      try {
        const page = cursor === undefined ? undefined : await threads.changes(threadId, cursor, signal);
        const full = !page || page.resyncRequired || page.events.length > 0;
        if (full || last?.thread.block?.kind === "threadBusy" || (last?.pendingRequests.length ?? 0) > 0) {
          let value = await threads.snapshot(threadId, signal, full);
          if (!full && last && last.throughSeq !== value.throughSeq) value = await threads.snapshot(threadId, signal);
          else if (!full && last) value = { ...value, history: last.history };
          latest = value;
          if (signal.aborted) return;
          const input = useDraftStore.getState().threadInputs[threadId];
          if (input) {
            const next = settleDraft(input, value);
            if (next !== input) updateThreadInput(threadId, () => next);
          }
          onSnapshot(value);
          setSnapshot(value);
          next = value.throughSeq;
        } else next = page.nextAfterSeq;
        if (!signal.aborted) setError(null);
      } catch (cause) {
        if (!signal.aborted) setError({ cause });
      }
      if (!signal.aborted) task.timer = setTimeout(() => void poll(next, latest), 1000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(task.timer);
    };
  }, [id, active, onSnapshot, revision]);

  return { snapshot, error, refresh: useCallback(() => refresh(n => n + 1), []) };
}
