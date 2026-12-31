import { isActiveRunStatus } from "./run-activity";
import { clearReadingSelection } from "./reading-selection";
import { formatPromptFragmentsText, resolveExactPromptFragments } from "./composer-review";
import { historyOwner } from "./history-owner";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from "react";

type Reading = {
  pageOffset: number;
  anchorRunId: string | null;
  activeRunId: string | null;
  offsetTop: number;
  pinnedToBottom: boolean;
  hasUnreadBelow: boolean;
};

const initial: Reading = {
  pageOffset: 0,
  anchorRunId: null,
  activeRunId: null,
  offsetTop: 0,
  pinnedToBottom: true,
  hasUnreadBelow: false,
};

const useReadings = create(() => new Map<string, Reading>());

export function clearReading(id: string) {
  clearReadingSelection(id);
  const states = new Map(useReadings.getState());
  if (states.delete(id)) useReadings.setState(states, true);
}

export function savedReading(id: string | undefined) {
  return id ? useReadings.getState().get(id) : undefined;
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
  tail = true,
) {
  const history = useMemo(() => snapshot?.history?.map(entry => {
    if (entry.status !== "available") return entry.status;
    const { messages, toolCalls, reasonings } = entry.value;
    return [messages.length, messages.at(-1)?.text.length, toolCalls.length, reasonings?.length].join(":");
  }).join("|"), [snapshot?.history]);
  const runCount = snapshot?.runs.length;
  const pageOffset = snapshot?.runsOffset ?? 0;
  const lastStatus = snapshot?.runs.at(-1)?.status;
  const revision = useMemo(() => ({ history, runCount, lastStatus, live, pending }), [history, runCount, lastStatus, live, pending]);
  // Persist exact offsets for restoration without repainting the transcript on every pixel.
  const reading = useReadings(useShallow(states => {
    const { activeRunId, pinnedToBottom, hasUnreadBelow } = (id && states.get(id)) || initial;
    return { activeRunId, pinnedToBottom, hasUnreadBelow };
  }));
  const previous = useRef<{ id: string; revision: typeof revision } | null>(null);
  const selectedRef = useRef<{ threadId: string; runId: string; scrollTop: number; scrolling: boolean } | null>(null);

  const foldRef = useRef<{ anchor: HTMLElement | null; top: number }>({ anchor: null, top: 0 });
  const released = useRef(false);
  // Smooth scrolling reports intermediate positions before reaching its target.
  const returning = useRef(false);
  const cancelReturn = useCallback(() => {
    const view = scroll.current;
    if (returning.current && view) view.scrollTo({ top: view.scrollTop, behavior: "instant" });
    returning.current = false;
  }, [scroll]);
  const recordedTop = useRef(0);
  const needsInitialRecord = useRef(false);
  const touchY = useRef(0);
  const record = useCallback(() => {
    const view = scroll.current;
    if (!view || !id || !ready) return;
    recordedTop.current = view.scrollTop;
    const top = view.getBoundingClientRect().top;
    const allRuns = runs(view);
    const anchor = allRuns.find(run => run.getBoundingClientRect().bottom > top + 1);
    const gap = view.scrollHeight - view.clientHeight - view.scrollTop;
    const pinnedToBottom = tail && (released.current ? gap <= 1 : gap < 50);
    if (pinnedToBottom) {
      released.current = false;
      returning.current = false;
    }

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
      pageOffset,
      anchorRunId: anchor?.dataset.runId ?? null,
      activeRunId,
      offsetTop: anchor ? anchor.getBoundingClientRect().top - top : view.scrollTop,
      pinnedToBottom,
      hasUnreadBelow: !pinnedToBottom && !!useReadings.getState().get(id)?.hasUnreadBelow,
    };
    useReadings.setState(states => new Map(states).set(id, state), true);
  }, [id, pageOffset, ready, scroll, tail]);

  useLayoutEffect(() => {
    const view = scroll.current;
    if (!id || !ready || !view) {
      previous.current = null;
      return;
    }
    const saved = useReadings.getState().get(id) ?? initial;
    if (tail && saved.pinnedToBottom) {
      // ResizeObserver anchors the initial layout before paint, after prompt sizes are known.
      // Reading scrollHeight here as well forces a second full layout during the mount.
      if (previous.current?.id !== id) needsInitialRecord.current = true;
      else if (previous.current.revision.history !== history || previous.current.revision.runCount !== runCount ||
          previous.current.revision.pending !== pending) {
        view.scrollTo(0, view.scrollHeight);
        record();
      }
    } else if (previous.current?.id !== id) {
      // Long prompts collapse after their first measurement. Scrolling now would queue a
      // scroll event that records the wrong Run before ResizeObserver sees the final layout.
      recordedTop.current = view.scrollTop;
      released.current = !saved.pinnedToBottom;
      if (!saved.anchorRunId) view.scrollTo(0, saved.offsetTop);
    } else if (previous.current.revision !== revision) {
      useReadings.setState(states => new Map(states).set(id, { ...saved, hasUnreadBelow: true }), true);
    }
    previous.current = { id, revision };
  }, [id, ready, revision, record, scroll, tail, history, runCount, pending]);

  useLayoutEffect(() => {
    const view = scroll.current;
    if (!id || !ready || !view?.firstElementChild) return;
    const fold = foldRef.current;
    fold.anchor = null;
    const unlock = () => {
      fold.anchor = null;
      if (selectedRef.current?.scrolling) selectedRef.current = null;
    };
    const keepTrigger = (event: MouseEvent) => {
      const trigger = event.target instanceof Element ? event.target.closest<HTMLElement>("button[aria-expanded]") : null;
      if (!trigger || !view.contains(trigger)) return;
      // The live checklist grows below the last line. Keep following only at the tail.
      if (trigger.hasAttribute("data-live-tasks") && tail && savedReading(id)?.pinnedToBottom) {
        unlock();
        return;
      }
      fold.anchor = trigger;
      fold.top = trigger.getBoundingClientRect().top;
      release();
    };
    const observer = new ResizeObserver(entries => {
      const link = view.querySelector<HTMLElement>("[data-file-link]:focus");
      if (link && entries.some(entry => entry.target === view)) {
        link.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        record();
        return;
      }
      if (fold.anchor?.isConnected) {
        const delta = fold.anchor.getBoundingClientRect().top - fold.top;
        if (Math.abs(delta) > 0.5) view.scrollBy(0, delta);
        return;
      }
      if (returning.current) {
        view.scrollTo({ top: view.scrollHeight, behavior: "smooth" });
        return;
      }
      // Prompt measurement can move the destination while a smooth jump is still
      // leaving the bottom. Resolve against the new layout before following the tail.
      const jumping = selectedRef.current;
      if (jumping?.scrolling) {
        const target = runs(view).find(run => run.dataset.runId === jumping.runId);
        if (target) {
          const top = view.scrollTop + target.getBoundingClientRect().top - view.getBoundingClientRect().top;
          const next = Math.max(0, Math.min(top, view.scrollHeight - view.clientHeight));
          if (Math.abs(next - jumping.scrollTop) > 0.5) {
            jumping.scrollTop = next;
            jumping.scrolling = false;
            view.scrollTo({ top: next, behavior: "instant" });
            record();
          }
          return;
        }
      }
      const saved = savedReading(id);
      if (needsInitialRecord.current) {
        needsInitialRecord.current = false;
        if (selectedRef.current?.scrolling) return;
        if (tail && (!saved || saved.pinnedToBottom)) view.scrollTo(0, view.scrollHeight);
        record();
        return;
      }
      if (tail && saved?.pinnedToBottom) {
        view.scrollTo(0, view.scrollHeight);
        return;
      }
      // The first notification restores a remount; later ones preserve the same anchor
      // across reflow. Never undo an in-flight navigation or a scroll not yet recorded.
      if (selectedRef.current?.scrolling || view.scrollTop !== recordedTop.current) return;
      const anchor = runs(view).find(run => run.dataset.runId === saved?.anchorRunId);
      if (anchor && saved) {
        const delta = anchor.getBoundingClientRect().top - view.getBoundingClientRect().top - saved.offsetTop;
        if (Math.abs(delta) <= 0.5) return;
        view.scrollBy(0, delta);
      }
      record();
    });
    const finishScroll = () => {
      const picked = selectedRef.current;
      if (picked?.threadId === id) {
        picked.scrolling = false;
        record();
      }
    };
    function release() {
      cancelReturn();
      released.current = true;
      const saved = useReadings.getState().get(id!);
      if (saved?.pinnedToBottom) useReadings.setState(states => new Map(states).set(id!, { ...saved, pinnedToBottom: false }), true);
    }
    const selection = () => {
      const range = window.getSelection();
      if (fold.anchor && !fold.anchor.matches("button")) unlock();
      if (!range || range.isCollapsed || !view.contains(range.anchorNode)) return;
      release();
      // A find match in a clipped fence owns the next scroll. Pinning the
      // entire answer here would undo its reveal when ResizeObserver fires.
      const fence = range.focusNode?.parentElement?.closest("[data-reading-block] pre");
      if (fence && range.rangeCount) {
        const match = range.getRangeAt(0).getBoundingClientRect();
        const bounds = fence.getBoundingClientRect();
        const viewport = view.getBoundingClientRect();
        if (match.top < Math.max(bounds.top, viewport.top) || match.bottom > Math.min(bounds.bottom, viewport.bottom)) {
          unlock();
          return;
        }
      }
      // A trace changes order relative to the answer and loses its command
      // line on settlement. Anchor the side the reader actually selected.
      const selected = range.anchorNode?.parentElement?.closest('details[data-call] pre, [data-find-item^="assistant_message:"]');
      if (selected instanceof HTMLElement && selected.contains(range.focusNode)) {
        fold.anchor = selected;
        fold.top = selected.getBoundingClientRect().top;
      }
    };
    document.addEventListener("selectionchange", selection);
    const wheel = (event: WheelEvent) => { unlock(); if (event.deltaY < 0) release(); };
    const start = (event: TouchEvent) => { unlock(); touchY.current = event.touches[0]?.clientY ?? 0; };
    const move = (event: TouchEvent) => { if ((event.touches[0]?.clientY ?? 0) > touchY.current) release(); start(event); };
    const key = (event: KeyboardEvent) => {
      // A selected passage in a programmatically focused reply is the Tab
      // starting point. Once a link has focus, leave native tab order alone.
      if (event.key === "Tab" && !event.defaultPrevented && !event.shiftKey && !event.altKey &&
          !event.ctrlKey && !event.metaKey && event.target instanceof HTMLElement && event.target.tabIndex === -1) {
        const selected = window.getSelection();
        if (selected && !selected.isCollapsed && event.target.contains(selected.anchorNode) &&
            event.target.contains(selected.focusNode)) {
          const range = selected.getRangeAt(0);
          for (const link of event.target.querySelectorAll<HTMLElement>("[data-file-link]:enabled")) {
            if (!range.intersectsNode(link) || !link.getClientRects().length) continue;
            event.preventDefault();
            link.focus({ preventScroll: true });
            link.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
            break;
          }
        }
      }
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) unlock();
      if (["ArrowUp", "PageUp", "Home"].includes(event.key)) release();
    };
    view.addEventListener("click", keepTrigger, true);
    view.addEventListener("pointerdown", unlock, true);
    view.addEventListener("wheel", wheel, { passive: true });
    view.addEventListener("touchstart", start, { passive: true });
    view.addEventListener("touchmove", move, { passive: true });
    view.addEventListener("keydown", key);
    view.addEventListener("scrollend", finishScroll);
    observer.observe(view);
    observer.observe(view.firstElementChild);
    return () => {
      unlock();
      document.removeEventListener("selectionchange", selection);
      returning.current = false;
      observer.disconnect(); view.removeEventListener("scrollend", finishScroll);
      view.removeEventListener("click", keepTrigger, true); view.removeEventListener("pointerdown", unlock, true);
      view.removeEventListener("wheel", wheel); view.removeEventListener("touchstart", start);
      view.removeEventListener("touchmove", move); view.removeEventListener("keydown", key); };
  }, [id, ready, scroll, record, tail, cancelReturn]);

  const select = useCallback((runId: string, behavior: ScrollBehavior = "smooth") => {
    const view = scroll.current;
    if (!view || !id) return;
    const anchor = runs(view).find(run => run.dataset.runId === runId);
    if (!anchor) return;
    cancelReturn();
    // A previous disclosure must not pull an explicit outline jump back on resize.
    foldRef.current.anchor = null;
    const anchorTop = view.scrollTop + anchor.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const maxScroll = Math.max(0, view.scrollHeight - view.clientHeight);
    const targetTop = Math.min(maxScroll, Math.max(0, anchorTop));
    view.scrollTo({ top: targetTop, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : behavior });
    const scrolling = Math.abs(view.scrollTop - targetTop) > 0.5;
    selectedRef.current = { threadId: id, runId, scrollTop: targetTop, scrolling };
    if (!scrolling) recordedTop.current = view.scrollTop;
    const pinnedToBottom = tail && maxScroll - targetTop < 50;
    const prev = useReadings.getState().get(id) ?? initial;
    useReadings.setState(
      states => new Map(states).set(id, {
        ...prev,
        pageOffset,
        anchorRunId: runId,
        activeRunId: runId,
        offsetTop: anchorTop - targetTop,
        pinnedToBottom,
        hasUnreadBelow: !pinnedToBottom && prev.hasUnreadBelow,
      }),
      true,
    );
  }, [id, pageOffset, scroll, tail, cancelReturn]);

  const toBottom = useCallback(() => {
    const view = scroll.current;
    selectedRef.current = null;
    if (!view) return;
    foldRef.current.anchor = null;
    released.current = true;
    returning.current = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    view.scrollTo({ top: view.scrollHeight, behavior: returning.current ? "smooth" : "instant" });
    record();
  }, [scroll, record]);

  const holdReadingPosition = useCallback((match?: HTMLElement) => {
    cancelReturn();
    // The first visible row may be the preceding turn, whose footer can still shrink.
    foldRef.current.anchor = match ?? null;
    if (match) foldRef.current.top = match.getBoundingClientRect().top;
    selectedRef.current = null;
    released.current = true;
    record();
  }, [record, cancelReturn]);

  return { reading, record, holdReadingPosition, select, toBottom };
}

export function useTurnSummaries(snapshot: ThreadSnapshotWithHistory | undefined, live: ThreadLiveSnapshot | null) {
  const turns = useMemo(() => {
    if (!snapshot) return [];
    const inputs = new Map(snapshot.inputs?.filter(input => input.sourceKind === "user").map(input => [input.id, input]));
    const resolve = historyOwner(snapshot.attempts);
    const echoes = new Map<string, string>();
    const answers = new Map<string, string>();
    for (const entry of snapshot.history ?? []) {
      if (entry.status !== "available") continue;
      for (const message of entry.value.messages) {
        const runId = resolve(entry.binding, message)?.runId;
        if (!runId) continue;
        if (message.role === "assistant") answers.set(runId, message.text);
        else if (!echoes.has(runId)) echoes.set(runId, message.text);
      }
    }
    const loaded = snapshot.runs.map((run, index) => {
      const input = inputs.get(run.inputId);
      const fragments = input ? resolveExactPromptFragments(input, input.prompt) : undefined;
      const prompt = fragments ? formatPromptFragmentsText(fragments) : (input?.prompt ?? echoes.get(run.id));
      return {
        runId: run.id, index: (snapshot.runsOffset ?? 0) + index + 1, status: isActiveRunStatus(run.status) ? "running" as const : "completed" as const,
        promptSummary: prompt?.trimStart().slice(0, 100).split(/[。！？!?\n]/u, 1)[0] || run.id,
        answerSnippet: answers.get(run.id)?.trimStart().slice(0, 180) ?? "",
      };
    });
    if (!snapshot.outline) return loaded;
    const items = new Map(snapshot.outline.map((item, i) => [item.runId, { runId: item.runId, index: i + 1, status: item.status, promptSummary: item.promptSummary || item.runId, answerSnippet: item.answerSnippet }]));
    return [...items.values()].map(item => loaded.find(r => r.runId === item.runId) ?? item)
      .concat(loaded.filter(item => !items.has(item.runId)));
  }, [snapshot]);
  const latest = live?.streamingMessages.at(-1);
  return useMemo(() => latest ? turns.map(turn => turn.runId === live?.runId ? { ...turn, answerSnippet: latest.text.trimStart().slice(0, 180) } : turn) : turns, [turns, latest, live?.runId]);
}
