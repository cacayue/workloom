import { CornerUpLeft } from "lucide-react";
import { useReadingSelection } from "./reading-selection";
import { OutputScope } from "./latest-process";
import { readingFontFamily } from "./reading-fonts";
import { RunReviewOutlet } from "@/lib/review-slots";
import { createPortal } from "react-dom";
import { ConversationLoading } from "./conversation-loading";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { CitationFragment, ExecutionToolRef, PendingRequest, Run, ThreadInput, ThreadSummary } from "@workloom/contracts";
import { TranscriptCitationOverlay } from "./transcript-citation-overlay";
import type { CitationBodyEntry } from "./citation-anchor";
import type { CitationNavigationCommand, CitationNavigationResult } from "./use-thread-citations";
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

export function TranscriptReader({
  outputScope, threadId, projectId, banners, snapshot: tail, onForked, accessDenied, stopRun,
  citationViewportRef, citationSupported = false, citationReadOnly = true, lookupCitationBody,
  citationJumpRef, onCitationJumpResult, onInsertCitation, onInsertPlainQuote, citationReturnVisible = false, onCitationReturn, citationNotice, onCitationNotice,
  ...props
}: ComponentProps<typeof ServerConversation> & {
  outputScope?: string | undefined;
  stopRun?: { id: string; stop: () => void } | undefined;
  accessDenied?: boolean | undefined;
  threadId: string | undefined; projectId: string | null | undefined; banners: ReactNode; onForked: ((thread: ThreadSummary) => void) | undefined;
  citationViewportRef?: RefObject<HTMLDivElement | null> | undefined;
  citationSupported?: boolean | undefined;
  citationReadOnly?: boolean | undefined;
  lookupCitationBody?: ((key: string) => CitationBodyEntry | undefined) | undefined;
  citationJumpRef?: RefObject<((cmd: CitationNavigationCommand) => void) | null> | undefined;
  onCitationJumpResult?: ((res: CitationNavigationResult) => void) | undefined;
  onInsertCitation?: ((fragment: CitationFragment, options: { focus: boolean }) => boolean) | undefined;
  onInsertPlainQuote?: ((text: string) => boolean) | undefined;
  citationReturnVisible?: boolean | undefined;
  onCitationReturn?: (() => void) | undefined;
  citationNotice?: string | undefined;
  onCitationNotice?: ((text: string) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const view = useRef<HTMLDivElement>(null);
  const setViewRef = useCallback((node: HTMLDivElement | null) => {
    view.current = node;
    if (citationViewportRef) citationViewportRef.current = node;
  }, [citationViewportRef]);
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
  type CitationNavState =
    | { kind: "jump"; runId: string; destination: number | undefined; seq: number; staleErrorUpdatedAt?: number | undefined }
    | {
        kind: "return";
        runId: string;
        destination: number | undefined;
        seq: number;
        anchorOffsetTop: number;
        wasTail: boolean;
        triggerId?: string | undefined;
        staleErrorUpdatedAt?: number | undefined;
      };
  const [citationNav, setCitationNav] = useState<CitationNavState | null>(null);
  const citationNavRef = useRef<CitationNavState | null>(null);
  const handledCitationSeqRef = useRef<number | null>(null);
  const onCitationJumpResultRef = useRef(onCitationJumpResult);
  const citationEnvRef = useRef({ snapshot, turns, latestOffset, destination, offset, navigating, page, holdReadingPosition, record });
  useLayoutEffect(() => {
    citationNavRef.current = citationNav;
    onCitationJumpResultRef.current = onCitationJumpResult;
    citationEnvRef.current = { snapshot, turns, latestOffset, destination, offset, navigating, page, holdReadingPosition, record };
  }, [citationNav, onCitationJumpResult, snapshot, turns, latestOffset, destination, offset, navigating, page, holdReadingPosition, record]);
  useLayoutEffect(() => {
    if (!citationJumpRef) return;
    const resolveDestination = (runId: string, allowTailFallback = false) => {
      const env = citationEnvRef.current;
      const index = env.turns.findIndex(turn => turn.runId === runId);
      if (index >= 0) {
        const start = index - (index % HISTORY_PAGE);
        return { found: true as const, destination: start >= env.latestOffset || index >= env.latestOffset ? undefined : start };
      }
      if (env.snapshot?.runs.some(run => run.id === runId)) {
        return { found: true as const, destination: env.offset };
      }
      if (allowTailFallback) {
        return { found: true as const, destination: undefined };
      }
      return { found: false as const, destination: undefined };
    };
    citationJumpRef.current = (cmd: CitationNavigationCommand) => {
      const env = citationEnvRef.current;
      if (cmd.kind === "cancel") {
        if (cmd.seq === undefined || citationNavRef.current?.seq === cmd.seq) {
          citationNavRef.current = null;
          setCitationNav(null);
          if (env.page.isError && env.destination !== undefined) {
            setOffset(env.offset);
          }
        }
        return;
      }
      target.current = null;
      anchor.current = null;
      bottom.current = false;
      setHit(undefined);
      env.holdReadingPosition();

      if (cmd.kind === "jump") {
        const resolved = resolveDestination(cmd.runId);
        if (!resolved.found) {
          citationNavRef.current = null;
          setCitationNav(null);
          onCitationJumpResultRef.current?.({ seq: cmd.seq, kind: "jump", runId: cmd.runId, status: "unavailable" });
          return;
        }
        if (!env.navigating && env.snapshot?.runs.some(run => run.id === cmd.runId)) {
          citationNavRef.current = null;
          setCitationNav(null);
          onCitationJumpResultRef.current?.({ seq: cmd.seq, kind: "jump", runId: cmd.runId, status: "page_ready" });
          return;
        }
        const isRetrySameError = resolved.destination !== undefined && env.destination === resolved.destination && env.page.isError;
        const next: CitationNavState = {
          kind: "jump",
          runId: cmd.runId,
          destination: resolved.destination,
          seq: cmd.seq,
          ...(isRetrySameError ? { staleErrorUpdatedAt: env.page.errorUpdatedAt } : {}),
        };
        citationNavRef.current = next;
        setCitationNav(next);
        if (isRetrySameError) {
          void env.page.refetch();
        } else {
          setOffset(resolved.destination);
        }
        return;
      }

      const resolved = resolveDestination(cmd.anchorRunId, cmd.wasTail);
      if (!resolved.found) {
        citationNavRef.current = null;
        setCitationNav(null);
        onCitationJumpResultRef.current?.({ seq: cmd.seq, kind: "return", runId: cmd.anchorRunId, status: "unavailable" });
        return;
      }
      const isRetrySameError = resolved.destination !== undefined && env.destination === resolved.destination && env.page.isError;
      const next: CitationNavState = {
        kind: "return",
        runId: cmd.anchorRunId,
        destination: resolved.destination,
        seq: cmd.seq,
        anchorOffsetTop: cmd.anchorOffsetTop,
        wasTail: cmd.wasTail,
        ...(cmd.triggerId ? { triggerId: cmd.triggerId } : {}),
        ...(isRetrySameError ? { staleErrorUpdatedAt: env.page.errorUpdatedAt } : {}),
      };
      if (!env.navigating && env.snapshot?.runs.some(run => run.id === cmd.anchorRunId)) {
        citationNavRef.current = next;
        setCitationNav(next);
        return;
      }
      citationNavRef.current = next;
      setCitationNav(next);
      if (isRetrySameError) {
        void env.page.refetch();
      } else {
        setOffset(resolved.destination);
      }
    };
    return () => { citationJumpRef.current = null; };
  }, [citationJumpRef]);
  // Runs after child MessageMarkdown effects have registered citation bodies for the loaded page.
  useEffect(() => {
    const nav = citationNav;
    if (!nav || handledCitationSeqRef.current === nav.seq || destination !== nav.destination) return;
    if (
      nav.destination !== undefined &&
      page.isError &&
      !page.isFetching &&
      (nav.staleErrorUpdatedAt === undefined || page.errorUpdatedAt !== nav.staleErrorUpdatedAt)
    ) {
      handledCitationSeqRef.current = nav.seq;
      citationNavRef.current = null;
      onCitationJumpResultRef.current?.({ seq: nav.seq, kind: nav.kind, runId: nav.runId, status: "error" });
      return;
    }
    if (navigating || !ready || !snapshot) return;
    if (nav.kind === "jump") {
      const hasRun = snapshot.runs.some(run => run.id === nav.runId);
      handledCitationSeqRef.current = nav.seq;
      citationNavRef.current = null;
      if (hasRun) holdReadingPosition();
      onCitationJumpResultRef.current?.({
        seq: nav.seq,
        kind: "jump",
        runId: nav.runId,
        status: hasRun ? "page_ready" : "unavailable",
      });
      return;
    }
    const frame = requestAnimationFrame(() => {
      if (citationNavRef.current?.seq !== nav.seq || handledCitationSeqRef.current === nav.seq) return;
      handledCitationSeqRef.current = nav.seq;
      citationNavRef.current = null;
      const viewport = view.current;
      const el = viewport?.querySelector<HTMLElement>(`[data-run-id="${CSS.escape(nav.runId)}"]`);
      if (viewport && el) {
        const viewRect = viewport.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        viewport.scrollTop += elRect.top - viewRect.top - nav.anchorOffsetTop;
        record();
        onCitationJumpResultRef.current?.({ seq: nav.seq, kind: "return", runId: nav.runId, status: "restored" });
        if (nav.triggerId) {
          document.getElementById(nav.triggerId)?.focus({ preventScroll: true });
        }
        return;
      }
      if (viewport && nav.wasTail && nav.destination === undefined) {
        viewport.scrollTo({ top: viewport.scrollHeight, behavior: "instant" });
        record();
        onCitationJumpResultRef.current?.({ seq: nav.seq, kind: "return", runId: nav.runId, status: "restored" });
        return;
      }
      onCitationJumpResultRef.current?.({ seq: nav.seq, kind: "return", runId: nav.runId, status: "unavailable" });
    });
    return () => cancelAnimationFrame(frame);
  }, [citationNav, destination, holdReadingPosition, navigating, page.errorUpdatedAt, page.isError, page.isFetching, ready, record, snapshot]);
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
    <div ref={setViewRef} data-reading-viewport data-reading-tail={offset === undefined ? "true" : undefined} style={{ contain: "size layout", containerType: "size" }} onScroll={record} className="min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges] px-4 pt-5 sm:px-6">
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
    {lookupCitationBody && onInsertCitation && onInsertPlainQuote && (
      <TranscriptCitationOverlay
        viewportRef={view}
        threadId={threadId}
        citationSupported={citationSupported}
        readOnly={citationReadOnly || Boolean(snapshot?.thread.archivedAt || snapshot?.thread.readOnly)}
        lookupBody={lookupCitationBody}
        onInsertCitation={onInsertCitation}
        onInsertPlainQuote={onInsertPlainQuote}
        onNotice={onCitationNotice}
      />
    )}
    <div data-reading-actions className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex flex-wrap items-center justify-center gap-1.5">
      {citationNotice && (
        <output aria-live="polite" className="pointer-events-auto rounded-full border border-hairline bg-elevated/95 px-2.5 py-1 text-xs text-secondary shadow-popover backdrop-blur-xl">
          {citationNotice}
        </output>
      )}
      {citationReturnVisible && onCitationReturn && (
        <Button size="xs" variant="secondary" onClick={onCitationReturn}
          className="pointer-events-auto rounded-full shadow-popover">
          <CornerUpLeft className="size-3.5" aria-hidden="true" />
          {t("citationReturnOrigin")}
        </Button>
      )}
      {offset !== undefined && stopRun && !props.error && <Button size="xs" variant="outline" onClick={stopRun.stop}
        className="workspace-float pointer-events-auto self-center rounded-full bg-surface/85 shadow-popover backdrop-blur-xl group-has-[button[data-action-mode=stop]:enabled]/conversation:hidden">
        {t("progressStop")}
      </Button>}
      {threadId && (!reading.pinnedToBottom || offset !== undefined) && <div className="pointer-events-auto"><ReturnToBottom unread={reading.hasUnreadBelow} onReturn={() => {
        if (offset === undefined) { anchor.current = null; target.current = null; setOffset(undefined); toBottom(); }
        else { bottom.current = true; anchor.current = null; target.current = null; setOffset(undefined); }
      }} /></div>}
    </div>
  </>;
}
