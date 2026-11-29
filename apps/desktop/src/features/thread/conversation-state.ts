import { useEffect, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ModelSelection, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { getApiErrorMessage } from "@/api/error-message";
import { threads } from "./api";

interface Draft {
  prompt: string;
  selection?: ModelSelection;
  commandId?: string;
  acceptedRun?: string;
  pendingMessage?: { runId: string; text: string };
}

interface ComposerState {
  drafts: Record<string, Draft>;
  lastWorktreeByProject: Record<string, string | null>;
  lastUsedProjectId: string | null;
}

export const emptyDraft: Draft = { prompt: "" };
export const useComposerState = create<ComposerState>()(persist(
  (): ComposerState => ({ drafts: {}, lastWorktreeByProject: {}, lastUsedProjectId: null }),
  { name: "workloom-composer", storage: createJSONStorage(() => sessionStorage) },
));

export function updateDraft(id: string, update: (draft: Draft) => Draft) {
  useComposerState.setState(state => ({ drafts: { ...state.drafts, [id]: update(state.drafts[id] ?? emptyDraft) } }));
}

export function rememberWorktree(projectId: string, worktreeId: string | null) {
  useComposerState.setState(state => ({
    lastUsedProjectId: projectId,
    lastWorktreeByProject: { ...state.lastWorktreeByProject, [projectId]: worktreeId },
  }));
}

function settleDraft(snapshot: ThreadSnapshotWithHistory) {
  const id = snapshot.thread.id;
  const draft = useComposerState.getState().drafts[id];
  if (!draft) return;
  if (draft.pendingMessage) {
    const run = snapshot.runs.find(run => run.id === draft.pendingMessage?.runId);
    if (run && run.status !== "queued" && run.status !== "running" && !draft.acceptedRun) {
      updateDraft(id, current => {
        const next = { ...current };
        delete next.pendingMessage;
        return next;
      });
    }
  }
  if (!draft.acceptedRun) return;
  const run = snapshot.runs.find(run => run.id === draft.acceptedRun);
  if (!run || run.status === "queued") return;
  updateDraft(id, ({ selection, prompt }) => ({
    ...(selection && { selection }),
    prompt: run.status === "failed" && run.error.code === "Runtime:WorktreeUnavailable" ? prompt : "",
    ...(run.status === "running" && { pendingMessage: { runId: run.id, text: prompt } }),
  }));
}

export function useConversationRead(id: string, active: boolean, onSnapshot: (snapshot: ThreadSnapshotWithHistory) => void) {
  const [snapshot, setSnapshot] = useState<ThreadSnapshotWithHistory>();
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;
    const task: { timer?: ReturnType<typeof setTimeout> } = {};
    async function poll(cursor?: number) {
      let next = cursor;
      try {
        const page = cursor === undefined ? undefined : await threads.changes(id, cursor, signal);
        if (!page || page.resyncRequired || page.events.length) {
          const value = await threads.snapshot(id, signal);
          if (signal.aborted) return;
          settleDraft(value);
          onSnapshot(value);
          setSnapshot(value);
          next = value.throughSeq;
        } else next = page.nextAfterSeq;
        if (!signal.aborted) setError("");
      } catch (error) {
        if (!signal.aborted) setError(getApiErrorMessage(error, "连接已断开，正在重连"));
      }
      if (!signal.aborted) task.timer = setTimeout(() => void poll(next), 1000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(task.timer);
    };
  }, [id, active, onSnapshot, revision]);

  return { snapshot, error, refresh: () => refresh(n => n + 1) };
}
