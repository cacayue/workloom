import { useReadingSelection } from "./reading-selection";
import { OutputScope } from "./latest-process";
import { readingFontFamily } from "./reading-fonts";
import { RunReviewOutlet } from "@/lib/review-slots";
import { createPortal } from "react-dom";
import { ConversationLoading } from "./conversation-loading";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ExecutionToolRef, PendingRequest, Run, ThreadInput, ThreadSummary } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { isAccessDenied } from "@/api/member-access";
import { isThreadNotFound } from "./thread-failure";
import { HISTORY_PAGE, threads } from "./api";
import { ServerConversation } from "./conversation-stream";
import type { LocateCallRequest } from "./execution-outcomes";
import { ThreadFind, useFindHighlight, type FindHit } from "./thread-find";
import { ReadingOutline, useOutlineGutter } from "./reading-outline";
import { ReturnToBottom } from "@/features/thread/conversation/ConversationPane";
import { savedReading, useReadingViewport, useTurnSummaries } from "./viewport-scroll-store";

const ThreadRunReview = lazy(() => import("./thread-run-review").then(module => ({ default: module.ThreadRunReview })));

// Gutter measurements affect only the rail, not the editor or the transcript.
function TranscriptOutline(props: Omit<ComponentProps<typeof ReadingOutline>, "sideGutter">) {
  const { paneRef, sideGutter } = useOutlineGutter();
  return <div ref={paneRef} className="pointer-events-none absolute inset-0">
    <ReadingOutline {...props} sideGutter={sideGutter} />
  </div>;
}

export function TranscriptReader({ outputScope, threadId, projectId, banners, snapshot: tail, onForked, onQuote, accessDenied, stopRun, ...props }: ComponentProps<typeof ServerConversation> & {
  outputScope?: string | undefined;
  stopRun?: { id: string; stop: () => void } | undefined;
  accessDenied?: boolean | undefined;
  threadId: string | undefined; projectId: string | null | undefined; banners: ReactNode; onForked: ((thread: ThreadSummary) => void) | undefined;
  onQuote: (text: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const view = useRef<HTMLDivElement>(null);
  const reviewOutlet = useContext(RunReviewOutlet);
  const reviewAnchor = useRef<{ runId: string; button: HTMLElement; top: number } | null>(null);
  const inspection = useRightPanelStore(state => state.inspection?.key === threadId ? state.inspection : null);
  // Wait for an evicted thread's tail. Adjacent pages overlap by one Run, so rounding
  // the anchor's index to a page boundary can strand it at the end of a different page.
  function initialPage() {
    if (!tail) return "restore" as const;
    const saved = savedReading(threadId);
    return saved && !saved.pinnedToBottom && saved.pageOffset < (tail.runsOffset ?? 0)
      && !tail.runs.some(run => run.id === saved.anchorRunId) ? saved.pageOffset : undefined;
  }
  const [requested, setOffset] = useState(initialPage);
  const [restoring, setRestoring] = useState(typeof requested === "number");
  if (requested === "restore" && tail) {
    const page = initialPage();
    setRestoring(typeof page === "number");
    setOffset(page);
  }
  const destination = requested === "restore" ? undefined : requested;
  const [displayed, setDisplayed] = useState<Awaited<ReturnType<typeof threads.snapshot>>>();
  const [hit, setHit] = useState<FindHit>();
  const [locateCallRequest, setLocateCallRequest] = useState<LocateCallRequest>();
  const [locateOrigin, setLocateOrigin] = useState<{ threadId: string; runId: string; evidenceId?: string | undefined; seq: number }>();
  const locateCallSeq = useRef(0);
  const [quote, setQuote] = useState("");
  const [forking, setForking] = useState(false);
  const [forkError, setForkError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState<{ runId: string; targetId: string; failed?: boolean }>();
  const pendingForks = [...(tail?.pendingForks ?? []).filter(item => item.targetId !== unconfirmed?.targetId),
    ...(unconfirmed ? [unconfirmed] : [])];
  const forkIds = useRef(new Map<string, string>());
  const actions = useRef({ onRetry: props.onRetry, onForked });
  useLayoutEffect(() => { actions.current = { onRetry: props.onRetry, onForked }; }, [props.onRetry, onForked]);
  const retry = useCallback((input: ThreadInput) => actions.current.onRetry?.(input), []);
  const submitFork = useCallback(async (runId: string, target: string) => {
    if (!threadId) return;
    forkIds.current.set(runId, target);
    setUnconfirmed(undefined);
    setForking(true); setForkError("");
    try {
      const result = await threads.fork(threadId, runId, target);
      if (result.kind === "created") { forkIds.current.delete(runId); actions.current.onForked?.(result.thread); }
      else if (result.reason === "unknown") setUnconfirmed({ runId, targetId: target });
      else if (result.reason === "notSent" || result.reason === "rejected") setUnconfirmed({ runId, targetId: target, failed: true });
      else setForkError(t(result.reason === "unsupported" ? "forkUnavailable" : "forkIncomplete"));
    } catch { setForkError(t("forkFailed")); setUnconfirmed({ runId, targetId: target }); }
    finally { setForking(false); }
  }, [threadId, t]);
  const fork = useCallback((run: Run) => submitFork(run.id, forkIds.current.get(run.id) ??
    tail?.pendingForks?.findLast(item => item.runId === run.id)?.targetId ?? crypto.randomUUID()), [submitFork, tail?.pendingForks]);
  const page = useQuery({ queryKey: ["transcript-page", threadId, destination], gcTime: 0, enabled: !!threadId && !!tail && !accessDenied && destination !== undefined,
    queryFn: ({ signal }) => threads.snapshot(threadId!, signal, true, { offset: destination!, limit: HISTORY_PAGE }), retry: false });
  // Keep the displayed page and its live state together until the destination succeeds.
  const nextPage = destination === undefined ? undefined : page.isSuccess && !page.isFetching ? page.data : displayed;
  if (nextPage !== displayed && (destination !== undefined || tail)) setDisplayed(nextPage);
  const denied = accessDenied || isAccessDenied(page.error) || isThreadNotFound(page.error);
  // Do not let the tail's first ResizeObserver notification overwrite the saved older-page anchor.
  if (restoring && (displayed || destination === undefined)) setRestoring(false);
  const snapshot = denied || !tail || restoring ? undefined : displayed ?? tail;
  const offset = displayed ? displayed.runsOffset ?? 0 : undefined;
  const navigating = destination === undefined ? !!displayed : !displayed || displayed !== page.data;
  const live = !denied && offset === undefined ? props.live : null;
  const pendingMessage = !denied && offset === undefined ? props.pendingMessage : undefined;
  const turns = useTurnSummaries(denied ? undefined : tail, denied ? null : props.live);
  const ready = !!snapshot;
  useReadingSelection(view, threadId, ready);
  const { reading, record, holdReadingPosition, select, toBottom } = useReadingViewport(view, threadId, ready, snapshot, live, pendingMessage?.runId, offset === undefined);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const target = useRef<string | null>(null);
  const targetInput = useRef<string | null>(null);
  const focusLinkedTarget = useRef(false);
  const returnFocus = useRef<string | null>(null);
  const [linkTarget, setLinkTarget] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return { runId: params.get("runId"), inputId: params.get("inputId") };
  });
  const followedLink = useRef<string | null>(null);
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const nextRun = params.get("runId");
      const nextInput = params.get("inputId");
      followedLink.current = null;
      setLinkTarget(prev => prev.runId === nextRun && prev.inputId === nextInput ? prev : { runId: nextRun, inputId: nextInput });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const bottom = useRef(false);
  const currentOffset = snapshot?.runsOffset ?? 0;
  const latestOffset = tail?.runsOffset ?? 0;
  const visibleRuns = snapshot?.runs;
  const openReview = useCallback((runId: string) => {
    const viewport = view.current;
    const button = viewport?.querySelector<HTMLElement>(
      `[data-run-id="${CSS.escape(runId)}"] [data-review]`,
    );
    if (viewport && button) {
      holdReadingPosition();
      reviewAnchor.current = { runId, button, top: button.getBoundingClientRect().top - viewport.getBoundingClientRect().top };
    } else reviewAnchor.current = null;
    if (threadId) useRightPanelStore.getState().openRunReview(threadId, "run", runId);
  }, [holdReadingPosition, threadId]);
  const openDiff = useCallback((runId: string, path?: string) => {
    if (!threadId) return;
    holdReadingPosition();
    const index = visibleRuns?.findIndex(run => run.id === runId) ?? -1;
    useRightPanelStore.getState().openDiffTab(threadId, "turn", runId, path,
      index < 0 ? undefined : currentOffset + index + 1);
  }, [currentOffset, holdReadingPosition, threadId, visibleRuns]);
  const locatePage = useCallback((id: string) => {
    bottom.current = false;
    const index = turns.findIndex(turn => turn.runId === id);
    const start = !id ? 0 : index < 0 ? latestOffset : index - index % HISTORY_PAGE;
    setOffset(start >= latestOffset || (index >= latestOffset && id) ? undefined : start);
  }, [turns, latestOffset]);
  useLayoutEffect(() => {
    const linkKey = linkTarget.runId ? `${linkTarget.runId}\0${linkTarget.inputId ?? ""}` : null;
    if (!linkKey || !linkTarget.runId || followedLink.current === linkKey || !turns.some(turn => turn.runId === linkTarget.runId)) return;
    followedLink.current = linkKey;
    target.current = linkTarget.runId;
    targetInput.current = linkTarget.inputId;
    focusLinkedTarget.current = true;
    locatePage(linkTarget.runId);
  }, [linkTarget, locatePage, turns]);
  const nav = useRef(locatePage);
  useLayoutEffect(() => { nav.current = locatePage; }, [locatePage]);
  const found = useCallback((match: FindHit | undefined) => {
    setHit(match);
    if (match) { anchor.current = null; target.current = null; nav.current(match.runId); }
  }, []);
  function jump(id: string) {
    setHit(undefined);
    if (snapshot?.runs.some(run => run.id === id)) {
      anchor.current = null; target.current = null; bottom.current = false;
      setOffset(offset); select(id);
    }
    else { target.current = id; anchor.current = null; locatePage(id); }
  }
  function slide(direction: number) {
    if (!view.current || !snapshot) return;
    const edge = direction < 0 ? snapshot.runs[0] : snapshot.runs.at(-1);
    const el = edge && view.current.querySelector('[data-run-id="' + CSS.escape(edge.id) + '"]');
    anchor.current = edge && el ? { id: edge.id, top: el.getBoundingClientRect().top } : null;
    target.current = null;
    bottom.current = false;
    const start = Math.max(0, currentOffset + direction * (HISTORY_PAGE - 1));
    setOffset(start >= latestOffset ? undefined : start);
  }
  const focusTurn = useCallback((runId: string) => {
    const row = view.current?.querySelector<HTMLElement>('[data-run-id="' + CSS.escape(runId) + '"]');
    const button = row?.querySelector<HTMLElement>("[data-review]") ?? row;
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "nearest", behavior: "instant" });
    return !!button;
  }, []);
  function closeReview() {
    if (threadId) useRightPanelStore.getState().setPanelOpen(threadId, false);
  }
  function backToMessage(runId: string | undefined) {
    const origin = reviewAnchor.current;
    reviewAnchor.current = null;
    closeReview();
    if (runId && !snapshot?.runs.some(run => run.id === runId)) {
      returnFocus.current = runId;
      jump(runId);
    } else requestAnimationFrame(() => {
      const viewport = view.current;
      if (origin && origin.runId === runId && viewport?.contains(origin.button)) {
        const closeMotion = document.getElementById("thread-inspector-panel")?.getAnimations()
          .filter(animation => animation instanceof CSSTransition && animation.transitionProperty === "width") ?? [];
        const restore = () => {
          if (view.current !== viewport || !viewport.contains(origin.button)) return;
          origin.button.focus({ preventScroll: true });
          const top = origin.button.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
          viewport.scrollBy({ top: top - origin.top, behavior: "instant" });
          record();
        };
        if (closeMotion.length) void Promise.allSettled(closeMotion.map(animation => animation.finished)).then(restore);
        else restore();
        return;
      }
      if (!runId || !focusTurn(runId)) document.querySelector<HTMLElement>("[data-insights]")?.focus();
    });
  }
  function backToRequest(request: PendingRequest) {
    const key = CSS.escape(JSON.stringify([request.attemptId, request.id]));
    const card = view.current?.closest("article")?.querySelector<HTMLElement>('[data-runtime-request="' + key + '"]');
    if (!card) return false;
    closeReview();
    requestAnimationFrame(() => {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
    return true;
  }
  function locateCall(ref: ExecutionToolRef, evidenceId?: string): boolean {
    if (ref.threadId !== threadId) return false;
    const onCurrentPage = snapshot?.runs.some(run => run.id === ref.runId);
    const index = !onCurrentPage ? tail?.outline?.findIndex(item => item.runId === ref.runId) ?? -1 : -1;
    if (!onCurrentPage && index < 0) return false;
    const seq = ++locateCallSeq.current;
    closeReview();
    setHit(undefined);
    setLocateCallRequest({ ref, seq });
    setLocateOrigin({ threadId: ref.threadId, runId: ref.runId, evidenceId, seq });
    if (onCurrentPage) {
      requestAnimationFrame(() => {
        const el = view.current?.querySelector<HTMLElement>(`[data-run-id="${CSS.escape(ref.runId)}"]`);
        el?.scrollIntoView({ block: "nearest", behavior: "instant" });
      });
    } else {
      target.current = ref.runId;
      anchor.current = null;
      bottom.current = false;
      const start = index - (index % HISTORY_PAGE);
      setOffset(start >= latestOffset ? undefined : start);
    }
    return true;
  }
  const locateOriginRunExists = !!locateOrigin && (
    snapshot?.runs.some(run => run.id === locateOrigin.runId) ||
    tail?.runs.some(run => run.id === locateOrigin.runId) ||
    tail?.outline?.some(item => item.runId === locateOrigin.runId)
  );
  const activeLocateOrigin = !denied && locateOrigin?.threadId === threadId && locateOriginRunExists ? locateOrigin : undefined;
  const candidateLocateCall = !denied && !navigating && locateCallRequest?.ref.threadId === threadId ? locateCallRequest : undefined;
  const activeLocateCall = candidateLocateCall && snapshot?.runs.some(r => r.id === candidateLocateCall.ref.runId) ? candidateLocateCall : undefined;
  const returnToOriginReview = useCallback((runId: string) => {
    if (!threadId || denied || !activeLocateOrigin || activeLocateOrigin.runId !== runId) return;
    useRightPanelStore.getState().openRunReview(threadId, "run", activeLocateOrigin.runId);
  }, [activeLocateOrigin, denied, threadId]);
  useLayoutEffect(() => {
    if (!view.current || !ready || !snapshot || navigating) return;
    const runId = target.current;
    if (runId) {
      if (!snapshot.runs.some(run => run.id === runId)) return;
      // Measure the destination after the new page's prompt bubbles have folded.
      const frame = requestAnimationFrame(() => {
        if (target.current !== runId) return;
        const linkedInput = targetInput.current;
        const shouldFocusLinked = focusLinkedTarget.current;
        target.current = null;
        targetInput.current = null;
        focusLinkedTarget.current = false;
        // The old page is gone. Anchor immediately, before late diff cards resize.
        const section = view.current?.querySelector<HTMLElement>('[data-run-id="' + CSS.escape(runId) + '"]');
        const inputEl = linkedInput && section
          ? section.querySelector<HTMLElement>('[data-input-id="' + CSS.escape(linkedInput) + '"]')
            ?? section.querySelector<HTMLElement>('[data-find-item="user_message:' + CSS.escape(linkedInput) + '"]')
          : null;
        if (inputEl) {
          inputEl.scrollIntoView({ block: "start", behavior: "instant" });
          record();
          if (shouldFocusLinked) inputEl.focus({ preventScroll: true });
        } else {
          select(runId, "instant");
          if (shouldFocusLinked) section?.focus({ preventScroll: true });
        }
        if (returnFocus.current === runId) {
          returnFocus.current = null;
          focusTurn(runId);
        }
      });
      return () => cancelAnimationFrame(frame);
    } else if (anchor.current) {
      const el = view.current.querySelector('[data-run-id="' + CSS.escape(anchor.current.id) + '"]');
      if (el) view.current.scrollBy(0, el.getBoundingClientRect().top - anchor.current.top);
      anchor.current = null; record();
    } else if (bottom.current) { bottom.current = false; toBottom(); }
  }, [snapshot, ready, navigating, select, record, toBottom, focusTurn]);
  useFindHighlight(view, hit, snapshot, holdReadingPosition);
  useEffect(() => {
    const selection = () => {
      const range = window.getSelection();
      const text = range && !range.isCollapsed && view.current?.contains(range.anchorNode) && view.current.contains(range.focusNode) ? range.toString() : "";
      setQuote(text.trim());
    };
    document.addEventListener("selectionchange", selection);
    return () => document.removeEventListener("selectionchange", selection);
  }, []);
  const client = useQueryClient();
  const lastFinished = tail?.runs.findLast(r => "finishedAt" in r)?.id;
  const observed = useRef({ threadId, lastFinished });
  useEffect(() => {
    if (observed.current.threadId === threadId && lastFinished && observed.current.lastFinished !== lastFinished)
      void client.invalidateQueries({ queryKey: ["inspector-diff", threadId] });
    observed.current = { threadId, lastFinished };
  }, [client, threadId, lastFinished]);
  return <>
    {(!inspection || inspection.returnToReview) && threadId && reviewOutlet?.node?.dataset.reviewOwner === threadId && createPortal(
      <div hidden={!!inspection} className={inspection ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
        {denied ? <p className="p-4">{t("inspectUnavailable")}</p> : tail &&
          <Suspense fallback={<ConversationLoading className="block p-4 text-xs text-secondary" />}>
            <ThreadRunReview key={JSON.stringify([threadId, projectId])} threadId={threadId} projectId={projectId} tail={tail} snapshot={snapshot} live={props.live}
              providers={props.providers} disconnected={!!props.offline} visible={!inspection} onReturn={backToMessage} onRequest={backToRequest} onLocateCall={locateCall}
              returnHighlight={activeLocateOrigin ? { runId: activeLocateOrigin.runId, evidenceId: activeLocateOrigin.evidenceId } : undefined} />
          </Suspense>}
      </div>,
      reviewOutlet.node,
    )}
    {threadId && tail && !denied && <ThreadFind threadId={threadId} tail={tail} live={props.live} view={view} onHit={found} onLand={holdReadingPosition} />}
    <TranscriptOutline turns={turns} activeRunId={reading.activeRunId ?? ""} onSelect={jump} />
    <div ref={view} data-reading-viewport style={{ contain: "size layout", containerType: "size" }} onScroll={record} className="min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges] px-4 pt-5 sm:px-6">
      <div style={{ fontFamily: readingFontFamily }} className="@container mx-auto flex min-h-full max-w-[760px] flex-col space-y-5 pb-6 text-[13.5px]/[22px] [overflow-wrap:anywhere]">
        {banners}
        {snapshot && onForked && !snapshot.thread.archivedAt && !snapshot.thread.readOnly &&
          pendingForks.map(({ runId, targetId, failed }) =>
            <Banner key={targetId} tone="amber" role="alert">
              {(unconfirmed?.targetId === targetId && forkError) || t(failed ? "forkRejected" : "forkUnknown", { id: targetId.slice(0, 8) })}
              {!failed && <Button size="xs" disabled={forking} onClick={() => void submitFork(runId, targetId)}>{t("checkFork")}</Button>}
              <Button size="xs" variant="outline" disabled={forking} onClick={() => void submitFork(runId, crypto.randomUUID())}>{t("anotherFork")}</Button>
            </Banner>)}
        {!!forkError && !unconfirmed && <Banner tone="amber" role="alert">{forkError}</Banner>}
        {page.isError && <Button size="xs" disabled={page.isFetching} onClick={() => void page.refetch()}>{t("retryHistory")}</Button>}
        {currentOffset > 0 && <Button size="xs" disabled={navigating && page.isFetching} onClick={() => slide(-1)}>{t("earlierTurns")}</Button>}
        <OutputScope.Provider value={!inspection && offset === undefined && !denied ? outputScope : undefined}>
          <ServerConversation {...props} onOpenReview={reviewOutlet && threadId ? openReview : undefined} onOpenDiff={openDiff} live={live} snapshot={snapshot} pendingMessage={pendingMessage} hit={hit}
            locateCallRequest={activeLocateCall}
            onReturnToReview={activeLocateOrigin ? returnToOriginReview : undefined}
            offline={props.offline}
            onRetry={props.onRetry ? retry : undefined} onFork={onForked && !forking ? fork : undefined} />
        </OutputScope.Provider>
        {offset !== undefined && <Button size="xs" disabled={navigating && page.isFetching} onClick={() => slide(1)}>{t("laterTurns")}</Button>}
      </div>
    </div>
    <div data-reading-actions className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1">
      {offset !== undefined && stopRun && !props.error && <Button size="xs" variant="outline" onClick={stopRun.stop}
        className="workspace-float pointer-events-auto self-center rounded-full bg-surface/85 shadow-popover backdrop-blur-xl group-has-[button[data-action-mode=stop]:enabled]/conversation:hidden">
        {t("progressStop")}
      </Button>}
      {quote && snapshot && !snapshot.thread.archivedAt && <Button className="pointer-events-auto" size="xs" onMouseDown={e => e.preventDefault()} onClick={() => {
        onQuote(quote); window.getSelection()?.removeAllRanges(); document.getElementById("message-input")?.focus();
      }}>{t("quoteSelection")}</Button>}
      {threadId && (!reading.pinnedToBottom || offset !== undefined) && <div className="pointer-events-auto"><ReturnToBottom unread={reading.hasUnreadBelow} onReturn={() => {
        if (offset === undefined) { anchor.current = null; target.current = null; setOffset(undefined); toBottom(); }
        else { bottom.current = true; anchor.current = null; target.current = null; setOffset(undefined); }
      }} /></div>}
    </div>
  </>;
}
