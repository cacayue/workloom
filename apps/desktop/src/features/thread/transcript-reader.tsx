import { useRightPanelStore } from "@/stores/right-panel-store";
import { keepPreviousData, useQueryClient, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Run, ThreadInput, ThreadSummary } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { HISTORY_PAGE, threads } from "./api";
import { ServerConversation } from "./conversation-stream";
import { ThreadFind, useFindHighlight, type FindHit } from "./thread-find";
import { ProgressiveOutlineRail } from "./progressive-outline-rail";
import { ReturnToBottom } from "./draft-hero-layout";
import { savedReading, useReadingViewport, useTurnSummaries } from "./viewport-scroll-store";

export function TranscriptReader({ threadId, sideGutter, banners, snapshot: tail, onForked, onQuote, ...props }: ComponentProps<typeof ServerConversation> & {
  threadId: string | undefined; sideGutter: number; banners: ReactNode; onForked: ((thread: ThreadSummary) => void) | undefined;
  onQuote: (text: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const view = useRef<HTMLDivElement>(null);
  const [saved] = useState(() => savedReading(threadId));
  const [offset, setOffset] = useState<number | undefined>(() => {
    const index = saved && !saved.pinnedToBottom ? tail?.outline?.findIndex(turn => turn.runId === saved.anchorRunId) ?? -1 : -1;
    return index >= 0 && index < (tail?.runsOffset ?? 0) ? index - index % HISTORY_PAGE : undefined;
  });
  const [hit, setHit] = useState<FindHit>();
  const [quote, setQuote] = useState("");
  const [forking, setForking] = useState(false);
  const [forkError, setForkError] = useState("");
  const forkIds = useRef(new Map<string, string>());
  const actions = useRef({ onRetry: props.onRetry, onForked });
  useLayoutEffect(() => { actions.current = { onRetry: props.onRetry, onForked }; }, [props.onRetry, onForked]);
  const retry = useCallback((input: ThreadInput) => actions.current.onRetry?.(input), []);
  const openDiff = useCallback((runId: string, path?: string) => {
    if (threadId) useRightPanelStore.getState().openDiffTab(threadId, "turn", runId, path);
  }, [threadId]);
  const fork = useCallback(async (run: Run) => {
    if (!threadId) return;
    const target = forkIds.current.get(run.id) ?? crypto.randomUUID();
    forkIds.current.set(run.id, target);
    setForking(true); setForkError("");
    try {
      const result = await threads.fork(threadId, run.id, target);
      if (result.kind === "created") { forkIds.current.delete(run.id); actions.current.onForked?.(result.thread); }
      else setForkError(t(result.reason === "unsupported" ? "forkUnavailable" : "forkIncomplete"));
    } catch { setForkError(t("forkFailed")); }
    finally { setForking(false); }
  }, [threadId, t]);
  const page = useQuery({ queryKey: ["transcript-page", threadId, offset], enabled: !!threadId && offset !== undefined,
    queryFn: ({ signal }) => threads.snapshot(threadId!, signal, true, { offset: offset!, limit: HISTORY_PAGE }), placeholderData: keepPreviousData, retry: false });
  const snapshot = offset === undefined ? tail : page.data ?? tail;
  const live = offset === undefined ? props.live : null;
  const turns = useTurnSummaries(tail, props.live);
  const { reading, record, select, toBottom } = useReadingViewport(view, threadId, !!tail, snapshot, live, props.pendingMessage?.runId, offset === undefined);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const target = useRef<string | null>(null);
  const [initialRun] = useState(() => new URLSearchParams(window.location.search).get("runId"));
  const followedLink = useRef(false);
  const bottom = useRef(false);
  const restoring = useRef(offset !== undefined);
  const currentOffset = snapshot?.runsOffset ?? 0;
  const latestOffset = tail?.runsOffset ?? 0;
  const locatePage = useCallback((id: string) => {
    const index = turns.findIndex(turn => turn.runId === id);
    const start = !id ? 0 : index < 0 ? latestOffset : index - index % HISTORY_PAGE;
    setOffset(start >= latestOffset || (index >= latestOffset && id) ? undefined : start);
  }, [turns, latestOffset]);
  useLayoutEffect(() => {
    if (followedLink.current || !initialRun || !turns.some(turn => turn.runId === initialRun)) return;
    followedLink.current = true;
    target.current = initialRun;
    locatePage(initialRun);
  }, [initialRun, locatePage, turns]);
  const nav = useRef(locatePage);
  useLayoutEffect(() => { nav.current = locatePage; }, [locatePage]);
  const found = useCallback((match: FindHit | undefined) => {
    setHit(match);
    if (match) { anchor.current = null; target.current = null; nav.current(match.runId); }
  }, []);
  function jump(id: string) {
    setHit(undefined);
    if (snapshot?.runs.some(run => run.id === id)) select(id);
    else { target.current = id; anchor.current = null; locatePage(id); }
  }
  function slide(direction: number) {
    if (!view.current || !snapshot) return;
    const edge = direction < 0 ? snapshot.runs[0] : snapshot.runs.at(-1);
    const el = edge && view.current.querySelector('[data-run-id="' + CSS.escape(edge.id) + '"]');
    anchor.current = edge && el ? { id: edge.id, top: el.getBoundingClientRect().top } : null;
    target.current = null;
    const start = Math.max(0, currentOffset + direction * (HISTORY_PAGE - 1));
    setOffset(start >= latestOffset ? undefined : start);
  }
  useLayoutEffect(() => {
    if (!view.current || !snapshot || (offset !== undefined && snapshot.runsOffset !== offset)) return;
    if (restoring.current && saved?.anchorRunId) {
      const node = view.current.querySelector('[data-run-id="' + CSS.escape(saved.anchorRunId) + '"]');
      if (node) view.current.scrollBy(0, node.getBoundingClientRect().top - view.current.getBoundingClientRect().top - saved.offsetTop);
      restoring.current = false;
      record();
    }
    if (target.current) {
      if (snapshot.runs.some(run => run.id === target.current)) { select(target.current); target.current = null; }
    }
    else if (anchor.current) {
      const el = view.current.querySelector('[data-run-id="' + CSS.escape(anchor.current.id) + '"]');
      if (el) view.current.scrollBy(0, el.getBoundingClientRect().top - anchor.current.top);
      anchor.current = null; record();
    } else if (bottom.current) { bottom.current = false; toBottom(); }
  }, [snapshot, offset, select, record, toBottom, saved]);
  useFindHighlight(view, hit, snapshot);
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
    {threadId && <ThreadFind threadId={threadId} tail={tail} live={props.live} view={view} onHit={found} />}
    <ProgressiveOutlineRail turns={turns} sideGutter={sideGutter} activeRunId={reading.activeRunId ?? ""} onSelect={jump} />
    <div ref={view} onScroll={record} className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pt-5 sm:px-6">
      <div className="mx-auto flex min-h-full max-w-[760px] flex-col space-y-5 pb-6 text-[13.5px]/[22px] [overflow-wrap:anywhere]">
        {banners}
        {!!forkError && <Banner tone="amber" role="alert">{forkError}</Banner>}
        {page.isError && <Button size="xs" onClick={() => void page.refetch()}>{t("retryHistory")}</Button>}
        {currentOffset > 0 && <Button size="xs" disabled={page.isFetching} onClick={() => slide(-1)}>{t("earlierTurns")}</Button>}
        <ServerConversation {...props} onOpenDiff={openDiff} live={live} snapshot={snapshot} pendingMessage={offset === undefined ? props.pendingMessage : undefined} hit={hit}
          onRetry={props.onRetry ? retry : undefined} onFork={onForked && !forking ? fork : undefined} />
        {offset !== undefined && <Button size="xs" disabled={page.isFetching} onClick={() => slide(1)}>{t("laterTurns")}</Button>}
      </div>
    </div>
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1">
      {quote && !snapshot?.thread.archivedAt && <Button className="pointer-events-auto" size="xs" onMouseDown={e => e.preventDefault()} onClick={() => {
        onQuote(quote); window.getSelection()?.removeAllRanges(); document.getElementById("message-input")?.focus();
      }}>{t("quoteSelection")}</Button>}
      {threadId && (!reading.pinnedToBottom || offset !== undefined) && <div className="pointer-events-auto"><ReturnToBottom unread={reading.hasUnreadBelow} onReturn={() => {
        if (offset === undefined) toBottom();
        else { bottom.current = true; anchor.current = null; target.current = null; setOffset(undefined); }
      }} /></div>}
    </div>
  </>;
}
