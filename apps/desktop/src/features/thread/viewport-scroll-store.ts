import { create } from "zustand";
import type { ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from "react";

type Reading = {
  anchorRunId: string | null;
  activeRunId: string | null;
  offsetTop: number;
  pinnedToBottom: boolean;
  hasUnreadBelow: boolean;
};

const initial: Reading = {
  anchorRunId: null,
  activeRunId: null,
  offsetTop: 0,
  pinnedToBottom: true,
  hasUnreadBelow: false,
};

const useReadings = create(() => new Map<string, Reading>());

function runs(view: HTMLElement) {
  return Array.from(view.querySelectorAll<HTMLElement>("[data-run-id]"));
}

function isRunVisible(view: HTMLElement, el: HTMLElement) {
  const vRect = view.getBoundingClientRect();
  const rRect = el.getBoundingClientRect();
  return rRect.bottom > vRect.top + 4 && rRect.top < vRect.bottom - 4;
}

export function useReadingViewport(
  scroll: RefObject<HTMLDivElement | null>,
  id: string | undefined,
  ready: boolean,
  snapshot: ThreadSnapshotWithHistory | undefined,
  live: ThreadLiveSnapshot | null,
  pending: string | undefined,
) {
  const history = useMemo(() => snapshot?.history?.map(entry => {
    if (entry.status !== "available") return entry.status;
    const { messages, toolCalls, reasonings } = entry.value;
    return [messages.length, messages.at(-1)?.text.length, toolCalls.length, reasonings?.length].join(":");
  }).join("|"), [snapshot?.history]);
  const runCount = snapshot?.runs.length;
  const lastStatus = snapshot?.runs.at(-1)?.status;
  const revision = useMemo(() => ({ history, runCount, lastStatus, live, pending }), [history, runCount, lastStatus, live, pending]);
  const reading = useReadings(states => (id ? states.get(id) ?? initial : initial));
  const previous = useRef<{ id: string; revision: typeof revision } | null>(null);
  const selectedRef = useRef<{ threadId: string; runId: string; scrollTop: number; scrolling: boolean } | null>(null);

  const record = useCallback(() => {
    const view = scroll.current;
    if (!view || !id || !ready) return;
    const top = view.getBoundingClientRect().top;
    const allRuns = runs(view);
    const anchor = allRuns.find(run => run.getBoundingClientRect().bottom > top + 1);
    const pinnedToBottom = view.scrollHeight - view.clientHeight - view.scrollTop < 50;

    let activeRunId = anchor?.dataset.runId ?? null;
    const picked = selectedRef.current;
    if (picked && picked.threadId === id) {
      const targetEl = allRuns.find(run => run.dataset.runId === picked.runId);
      const userScrolledAway = Math.abs(view.scrollTop - picked.scrollTop) > 24;
      if (targetEl && isRunVisible(view, targetEl) && !userScrolledAway) {
        activeRunId = picked.runId;
      } else if (userScrolledAway && !picked.scrolling) {
        selectedRef.current = null;
      }
    }

    const state: Reading = {
      anchorRunId: anchor?.dataset.runId ?? null,
      activeRunId,
      offsetTop: anchor ? anchor.getBoundingClientRect().top - top : view.scrollTop,
      pinnedToBottom,
      hasUnreadBelow: !pinnedToBottom && !!useReadings.getState().get(id)?.hasUnreadBelow,
    };
    useReadings.setState(states => new Map(states).set(id, state), true);
  }, [id, ready, scroll]);

  useLayoutEffect(() => {
    const view = scroll.current;
    if (!id || !ready || !view) {
      previous.current = null;
      return;
    }
    const saved = useReadings.getState().get(id) ?? initial;
    if (saved.pinnedToBottom) {
      view.scrollTo(0, view.scrollHeight);
    } else if (previous.current?.id !== id) {
      const anchor = runs(view).find(run => run.dataset.runId === saved.anchorRunId);
      if (anchor) {
        view.scrollBy(0, anchor.getBoundingClientRect().top - view.getBoundingClientRect().top - saved.offsetTop);
      } else if (!saved.anchorRunId) {
        view.scrollTo(0, saved.offsetTop);
      }
    } else if (previous.current.revision !== revision) {
      useReadings.setState(states => new Map(states).set(id, { ...saved, hasUnreadBelow: true }), true);
    }
    previous.current = { id, revision };
    record();
  }, [id, ready, revision, record, scroll]);

  useLayoutEffect(() => {
    const view = scroll.current;
    if (!id || !ready || !view?.firstElementChild) return;
    const observer = new ResizeObserver(() => {
      if (useReadings.getState().get(id)?.pinnedToBottom) view.scrollTo(0, view.scrollHeight);
    });
    const finishScroll = () => {
      const picked = selectedRef.current;
      if (picked?.threadId === id) {
        picked.scrolling = false;
        record();
      }
    };
    view.addEventListener("scrollend", finishScroll);
    observer.observe(view);
    observer.observe(view.firstElementChild);
    return () => { observer.disconnect(); view.removeEventListener("scrollend", finishScroll); };
  }, [id, ready, scroll, record]);

  const select = useCallback((runId: string) => {
    const view = scroll.current;
    if (!view || !id) return;
    const anchor = runs(view).find(run => run.dataset.runId === runId);
    if (!anchor) return;
    const delta = anchor.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const maxScroll = Math.max(0, view.scrollHeight - view.clientHeight);
    const targetTop = Math.min(maxScroll, Math.max(0, view.scrollTop + delta));
    view.scrollTo({ top: targetTop, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    selectedRef.current = { threadId: id, runId, scrollTop: targetTop, scrolling: view.scrollTop !== targetTop };
    const pinnedToBottom = maxScroll - targetTop < 50;
    const prev = useReadings.getState().get(id) ?? initial;
    useReadings.setState(
      states => new Map(states).set(id, {
        ...prev,
        anchorRunId: runId,
        activeRunId: runId,
        offsetTop: view.scrollTop + delta - targetTop,
        pinnedToBottom,
        hasUnreadBelow: !pinnedToBottom && prev.hasUnreadBelow,
      }),
      true,
    );
  }, [id, scroll]);

  const toBottom = useCallback(() => {
    const view = scroll.current;
    selectedRef.current = null;
    view?.scrollTo({ top: view.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [scroll]);

  return { reading, record, select, toBottom };
}

export function useTurnSummaries(snapshot: ThreadSnapshotWithHistory | undefined, live: ThreadLiveSnapshot | null) {
  const turns = useMemo(() => {
    if (!snapshot) return [];
    const prompts = new Map(snapshot.inputs?.filter(input => input.sourceKind === "user").map(input => [input.id, input.prompt]));
    const runsByTurn = new Map(snapshot.attempts.flatMap(a => a.native.kind === "unobserved" ? [] : [[a.instanceId + "\0" + a.native.turnId, a.runId] as const]));
    const echoes = new Map<string, string>();
    const answers = new Map<string, string>();
    for (const entry of snapshot.history ?? []) {
      if (entry.status !== "available") continue;
      for (const message of entry.value.messages) {
        const runId = runsByTurn.get(entry.binding.instanceId + "\0" + message.providerTurnId);
        if (!runId) continue;
        if (message.role === "assistant") answers.set(runId, message.text);
        else if (!echoes.has(runId)) echoes.set(runId, message.text);
      }
    }
    return snapshot.runs.map((run, index) => ({
      runId: run.id, index: index + 1, status: run.status === "running" || run.status === "queued" ? "running" as const : "completed" as const,
      promptSummary: (prompts.get(run.inputId) ?? echoes.get(run.id))?.trimStart().slice(0, 100).split(/[。！？!?\n]/u, 1)[0] || run.id,
      answerSnippet: answers.get(run.id)?.trimStart().slice(0, 180) ?? "",
    }));
  }, [snapshot]);
  const latest = live?.streamingMessages.at(-1);
  return useMemo(() => latest ? turns.map(turn => turn.runId === live?.runId ? { ...turn, answerSnippet: latest.text.trimStart().slice(0, 180) } : turn) : turns, [turns, latest, live?.runId]);
}
