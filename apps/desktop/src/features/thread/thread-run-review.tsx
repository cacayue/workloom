import { skipToken, useQuery } from "@tanstack/react-query";
import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ExecutionToolRef, PendingRequest, ServerProvider, ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { isDetailUnavailable } from "./thread-failure";
import { Button } from "@/components/ui/button";
import { ConversationReadFeedback } from "./conversation-read-feedback";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { ThreadAccessRecheckError, HISTORY_PAGE, readTurnProcess, threads } from "./api";
import { ConversationInsightPanel, type InsightView } from "./conversation-insight-panel";
import { LocateOriginal } from "./run-inspection-context";
import { projectRunReview, reviewToolsByRef, type ReviewExecution } from "./run-review-model";
import { useConversationInsights } from "./use-conversation-insights";

type Props = {
  threadId: string; projectId: string | null | undefined; tail: ThreadSnapshotWithHistory | undefined; snapshot: ThreadSnapshotWithHistory | undefined;
  live: ThreadLiveSnapshot | null; disconnected: boolean; visible: boolean; providers: readonly ServerProvider[];
  onReturn: (runId: string | undefined) => void; onRequest: (request: PendingRequest) => boolean;
  onLocateCall?: ((ref: ExecutionToolRef, evidenceId?: string) => boolean) | undefined;
  returnHighlight?: { readonly runId: string; readonly evidenceId?: string | undefined } | undefined;
};

export function ThreadRunReview(props: Props) {
  const { threadId } = props;
  const tab = useRightPanelStore(state => state.byThreadId[threadId]?.tabs.find(item => item.kind === "run-review"));
  const entry = useRightPanelStore(state => state.reviewEntry?.key === threadId ? state.reviewEntry : null);
  if (!tab) return null;
  const view: InsightView = tab.scope === "run" && tab.runId ? { scope: "run", runId: tab.runId } : { scope: "thread" };
  const originRun = entry ? entry.runId : view.scope === "run" ? view.runId : undefined;
  return <ConnectedInsightPanel key={entry?.sequence} {...props} view={view} originRun={originRun} />;
}

function useReviewHistory(threadId: string, offset: number | undefined) {
  return useQuery({
    queryKey: ["transcript-page", threadId, offset], gcTime: 0,
    queryFn: offset !== undefined ? ({ signal }) => threads.snapshot(threadId, signal, true, { offset, limit: HISTORY_PAGE }) : skipToken,
    retry: false,
  });
}

function readableWindow(read: ReturnType<typeof useReviewHistory>) {
  return isDetailUnavailable(read.error) || read.error instanceof ThreadAccessRecheckError ? undefined : read.data;
}

function HistoryFeedback({ read, onLatest }: { read: ReturnType<typeof useReviewHistory>; onLatest?: (() => void) | undefined }) {
  const { t } = useTranslation("workbench");
  const unavailable = isDetailUnavailable(read.error);
  if (unavailable) return <output className="text-secondary">{t("inspectUnavailable")}</output>;
  if (read.isError) return <div className="space-y-2">
    <ConversationReadFeedback state={{ kind: "failed", stage: "records", retry: () => void read.refetch() }} />
    {onLatest && <Button variant="outline" size="xs" onClick={onLatest}>{t("laterTurns")}</Button>}
  </div>;
  return <ConversationReadFeedback state={{ kind: read.isFetching ? "reading" : "waiting" }} />;
}

function fillDeferredTools(execution: ReviewExecution, data: Awaited<ReturnType<typeof readTurnProcess>>): ReviewExecution {
  const tools = reviewToolsByRef(data.toolEntries);
  return { ...execution, activity: execution.activity.map(item => {
    if (item.kind !== "tool") return item;
    const tool = tools.get(item.key.slice("tool_call:".length));
    // The transcript can contain a tool stub without its result or command.
    return tool === undefined ? item : { ...item, tool: tool?.call, ...(tool?.attemptId !== undefined && { attemptId: tool.attemptId }) };
  }) };
}

function ConnectedInsightPanel({ threadId, projectId, tail, snapshot, live, disconnected, visible, providers,
  view, originRun, returnHighlight, onReturn, onRequest, onLocateCall }: Props & { view: InsightView; originRun: string | undefined }) {
  const { t } = useTranslation("workbench");
  const locateOriginal = useContext(LocateOriginal);
  const [overviewOffset, setOverviewOffset] = useState<number>();
  const owner = { threadId, projectId };
  const currentLive = live?.threadId === threadId ? live : null;
  const latest = tail?.runs.findLast(run => run.status !== "queued");
  const insightRevision = JSON.stringify([latest?.id, latest?.status, currentLive?.attemptId, currentLive?.phase]);
  const reader = useConversationInsights(owner, threads.insights, insightRevision, disconnected);
  const selected = view.scope === "run" ? view.runId : undefined;
  const inTail = tail?.runs.some(run => run.id === selected);
  const inTranscript = snapshot?.runs.some(run => run.id === selected);
  const index = selected && !inTail && !inTranscript ? tail?.outline?.findIndex(run => run.runId === selected) ?? -1 : -1;
  const runOffset = index >= 0 ? index - index % HISTORY_PAGE : undefined;
  const overviewRead = useReviewHistory(threadId, overviewOffset);
  const runRead = useReviewHistory(threadId, runOffset);
  const overviewSnapshot = overviewOffset === undefined ? tail : readableWindow(overviewRead);
  const runSnapshot = inTail ? tail : inTranscript ? snapshot : readableWindow(runRead);
  const progress = useMemo(() => tail && projectRunReview(tail, currentLive), [tail, currentLive]);
  const overview = useMemo(() => overviewSnapshot === tail ? progress
    : overviewSnapshot && projectRunReview(overviewSnapshot, currentLive), [overviewSnapshot, tail, progress, currentLive]);
  const runProjection = useMemo(() => runSnapshot === overviewSnapshot ? overview
    : runSnapshot && projectRunReview(runSnapshot, currentLive), [runSnapshot, overviewSnapshot, overview, currentLive]);
  const round = runProjection?.rounds.find(item => item.executions.some(execution => execution.run.id === selected));
  const raw = round?.executions.find(item => item.run.id === selected);
  const deferred = raw && reader.status !== "unavailable" && runSnapshot?.deferredProcess?.includes(raw.run.id) ? raw : undefined;
  const process = useQuery({
    queryKey: ["turn-process", threadId, selected],
    queryFn: deferred ? ({ signal }) => readTurnProcess(threadId, deferred.run.id, deferred.offset, signal) : skipToken,
    staleTime: Infinity, retry: false,
  });
  const execution = raw && (deferred && process.data && !isDetailUnavailable(process.error) && !(process.error instanceof ThreadAccessRecheckError) ? fillDeferredTools(raw, process.data) : raw);
  const tailStart = tail?.runsOffset ?? 0;
  const pageStart = overview?.offset ?? overviewOffset ?? tailStart;
  const overviewPaging = overview && (pageStart > 0 || overviewOffset !== undefined) ? <div className="flex flex-wrap gap-2">
    {pageStart > 0 && <Button size="xs" variant="outline" onClick={() => setOverviewOffset(Math.max(0, pageStart - HISTORY_PAGE))}>{t("earlierTurns")}</Button>}
    {overviewRead.isError && <HistoryFeedback read={overviewRead} />}
    {overviewOffset !== undefined && <Button size="xs" variant="outline" onClick={() => {
      const next = pageStart + HISTORY_PAGE;
      setOverviewOffset(next >= tailStart ? undefined : next);
    }}>{t("laterTurns")}</Button>}
  </div> : undefined;

  return <ConversationInsightPanel owner={owner} reader={reader} providers={providers} read={threads.insights} readRun={threads.runDetails}
    view={view} onViewChange={next => useRightPanelStore.getState().setRunReviewView(threadId, next.scope, next.scope === "run" ? next.runId : undefined)}
    latestRunId={latest?.id} latestStartedAt={currentLive?.startedAt ?? latest?.startedAt}
    progress={progress} overview={overview} round={round} execution={execution}
    executionOutcomes={tail?.executionOutcomes}
    highlightEvidenceId={view.scope === "run" && returnHighlight?.runId === view.runId ? returnHighlight.evidenceId : undefined}
    disconnected={disconnected} visible={visible}
    revision={JSON.stringify([execution?.run.status, execution?.attempts.length, execution?.pending.map(item => item.id), disconnected])}
    overviewFallback={<HistoryFeedback read={overviewRead} onLatest={overviewOffset !== undefined ? () => setOverviewOffset(undefined) : undefined} />}
    overviewPaging={overviewPaging}
    runFallback={(!tail || (!inTail && !inTranscript && runOffset !== undefined && (runRead.isError || runRead.isPending))) && <HistoryFeedback read={runRead} />}
    toolRead={deferred && { loading: process.isFetching, failed: process.isError, retry: () => void process.refetch() }}
    onReturn={() => onReturn(originRun)} onRequest={onRequest} onLocateCall={onLocateCall}
    onMember={locateOriginal ? (member, button, runId) => {
      if (member.parentThreadId !== threadId || !member.childThreadId) return;
      locateOriginal({ kind: "member", id: member.childThreadId, parentId: threadId, delegationId: member.id,
        runId: member.boundRunId, attemptId: member.boundAttemptId }, { target: { by: "run", id: runId }, button });
    } : undefined} />;
}
