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

const emptyExpanded: Record<string, boolean> = {};
const useReadings = create(() => new Map<string, Reading>());
const useExpansions = create(() => new Map<string, Record<string, boolean>>());

export function useThreadExpansion(threadId: string) {
  const expanded = useExpansions(states => states.get(threadId) ?? emptyExpanded);
  const change = useCallback((key: string, value: boolean) => {
    useExpansions.setState(states => {
      const next = new Map(states);
      next.set(threadId, { ...(states.get(threadId) ?? emptyExpanded), [key]: value });
      return next;
    }, true);
  }, [threadId]);
  return useMemo(() => ({ expanded, change }), [expanded, change]);
}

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
  const history = useMemo(() => JSON.stringify(snapshot?.history), [snapshot?.history]);
  const revision = useMemo(
    () => ({
      history,
      pending,
      runs: snapshot?.runs.length,
      messages: live?.streamingMessages,
      tools: live?.toolCalls,
      reasoning: live?.reasonings,
    }),
    [history, pending, snapshot?.runs.length, live?.streamingMessages, live?.toolCalls, live?.reasonings],
  );
  const reading = useReadings(states => (id ? states.get(id) ?? initial : initial));
  const previous = useRef<{ id: string; revision: typeof revision } | null>(null);
  const selectedRef = useRef<{ threadId: string; runId: string; scrollTop: number } | null>(null);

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
      } else if (userScrolledAway) {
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
    observer.observe(view);
    observer.observe(view.firstElementChild);
    return () => observer.disconnect();
  }, [id, ready, scroll]);

  const select = useCallback((runId: string) => {
    const view = scroll.current;
    if (!view || !id) return;
    const anchor = runs(view).find(run => run.dataset.runId === runId);
    if (!anchor) return;
    const delta = anchor.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const maxScroll = Math.max(0, view.scrollHeight - view.clientHeight);
    const targetTop = Math.min(maxScroll, Math.max(0, view.scrollTop + delta));
    view.scrollTo({ top: targetTop, behavior: "instant" });
    selectedRef.current = { threadId: id, runId, scrollTop: view.scrollTop };
    const pinnedToBottom = view.scrollHeight - view.clientHeight - view.scrollTop < 50;
    const prev = useReadings.getState().get(id) ?? initial;
    useReadings.setState(
      states => new Map(states).set(id, {
        ...prev,
        anchorRunId: runId,
        activeRunId: runId,
        offsetTop: anchor.getBoundingClientRect().top - view.getBoundingClientRect().top,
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

export function useTurnSummaries(snapshot: ThreadSnapshotWithHistory | undefined) {
  return useMemo(() => {
    const prompts = new Map(snapshot?.inputs?.filter(input => input.sourceKind === "user").map(input => [input.id, input.prompt]));
    const echoes = new Map(snapshot?.history?.flatMap(entry => entry.status === "available" ? entry.value.messages.filter(m => m.role === "user").map(m => [JSON.stringify([entry.binding.instanceId, m.providerTurnId]), m.text] as const).reverse() : []));
    const inputIds = new Map(snapshot?.runs.map(run => [run.id, run.inputId]));
    for (const attempt of snapshot?.attempts ?? []) {
      const inputId = inputIds.get(attempt.runId);
      const echo = attempt.native.kind !== "unobserved" && echoes.get(JSON.stringify([attempt.instanceId, attempt.native.turnId]));
      if (inputId && echo && !prompts.has(inputId)) prompts.set(inputId, echo);
    }
    return snapshot?.runs.map(run => ({ runId: run.id, summary: prompts.get(run.inputId)?.trim().match(/^[^。！？!?\n]+/u)?.[0]?.slice(0, 100) || run.id })) ?? [];
  }, [snapshot]);
}
