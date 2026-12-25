import { ArrowLeft } from "lucide-react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ConversationInsightsPage, PendingRequest, ServerProvider, ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { HISTORY_PAGE, readTurnProcess, threads } from "./api";
import { reviewExcerpt, reviewHeading, projectRunReview, runReviewModel, type ReviewExecution } from "./run-review-model";
import { RunReviewDetail, RunReviewOverview, type ReviewTurn } from "./run-review-tab";
import type { InspectionSource } from "./run-evidence";
import { LocateOriginal } from "./run-inspection-context";
import { AttemptUsageReading, InsightReadStatus } from "./run-insight-readings";
import { SessionInsightHistory } from "./session-insight-history";
import { useAttemptInsights, useConversationInsights } from "./use-conversation-insights";
import { ReplyFooterCandidate } from "./reply-footer-context";

type MemberSource = Extract<InspectionSource, { kind: "member" }>;

function toTurn(execution: ReviewExecution, question: string, providers: readonly ServerProvider[], disconnected: boolean): ReviewTurn {
  return {
    run: execution.run, model: runReviewModel(execution.run, providers) ?? "", question,
    target: { by: "run", id: execution.run.id }, read: threads.runDetails,
    tasks: execution.members, busy: execution.busy, reply: execution.reply, activity: execution.activity, pending: execution.pending,
    revision: JSON.stringify([execution.run.status, execution.attempts.length, execution.pending.map(request => request.id), disconnected]),
  };
}

function ExecutionDetail({ turn, execution, deferred, onRequest, onMember, usageDetails }: {
  turn: ReviewTurn; execution: ReviewExecution; deferred: boolean; usageDetails: ReactNode;
  onRequest: (request: PendingRequest) => boolean;
  onMember?: ((source: MemberSource, button: HTMLButtonElement) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const { run, offset } = execution;
  const [requestGone, setRequestGone] = useState(false);
  const process = useQuery({
    queryKey: ["turn-process", run.threadId, run.id],
    queryFn: deferred ? ({ signal }) => readTurnProcess(run.threadId, run.id, offset, signal) : skipToken,
    staleTime: Infinity, retry: false,
  });
  const tools = new Map(process.data?.tools.map(tool => [tool.toolCallId, tool]));
  const activity = execution.activity.map(item => {
    const tool = item.kind === "tool" && tools.get(item.tool?.toolCallId ?? item.key.slice("tool_call:".length));
    return tool ? { ...item, kind: "tool" as const, tool } : item;
  });
  return <>
    <RunReviewDetail turn={{ ...turn, activity }} onLocate={request => setRequestGone(!onRequest(request))}
      onMember={onMember} usageDetails={usageDetails} toolReadFailed={process.isError} retryTools={() => void process.refetch()} />
    {requestGone && <output className="block py-2 text-secondary">{t("inspectRequestUnavailable")}</output>}
  </>;
}

function LiveAttemptUsage({ owner, execution, head, disconnected, revoke }: {
  owner: { threadId: string; projectId: string | null }; execution: ReviewExecution; head: ConversationInsightsPage;
  disconnected: boolean; revoke: () => void;
}) {
  const attempts = execution.attempts.filter(attempt => attempt.dispatch.kind === "possiblyDelivered").map(attempt => attempt.id);
  const [opened, setOpened] = useState(false);
  const usage = useAttemptInsights(owner, execution.run.id, attempts, head, threads.insights, opened, disconnected, revoke);
  return <AttemptUsageReading attempts={attempts} usage={usage} pending={head.gaps.includes("recording_pending")} onOpen={() => setOpened(true)} />;
}

export function ThreadRunReview({ threadId, projectId, tail, snapshot, live, disconnected, providers, onReturn, onRequest }: {
  threadId: string; projectId: string | null | undefined; tail: ThreadSnapshotWithHistory | undefined; snapshot: ThreadSnapshotWithHistory | undefined;
  live: ThreadLiveSnapshot | null; disconnected: boolean; providers: readonly ServerProvider[];
  onReturn: (runId: string | undefined) => void; onRequest: (request: PendingRequest) => boolean;
}) {
  const { t } = useTranslation("workbench");
  const locateOriginal = useContext(LocateOriginal);
  const compactFooter = useContext(ReplyFooterCandidate);
  const tab = useRightPanelStore(state => state.byThreadId[threadId]?.tabs.find(item => item.kind === "run-review"));
  const [overviewOffset, setOverviewOffset] = useState<number>();
  const recent = tail?.runs.at(-1);
  const insightRevision = JSON.stringify([recent?.id, recent?.status, live?.attemptId, live?.phase]);
  const insights = useConversationInsights({ threadId, projectId }, threads.insights, insightRevision, disconnected);
  const recentStart = live?.startedAt ?? (recent && "startedAt" in recent && recent.startedAt || recent?.createdAt);
  const selectedId = tab?.runId;
  const scope = tab?.scope ?? "thread";
  const inTail = tail?.runs.some(run => run.id === selectedId);
  const inView = snapshot?.runs.some(run => run.id === selectedId);
  const index = tail?.outline?.findIndex(run => run.runId === selectedId) ?? -1;
  const offset = index >= 0 && !inTail && !inView ? index - index % HISTORY_PAGE : undefined;
  const requestedOffset = scope === "thread" ? overviewOffset : offset;
  const history = useQuery({
    queryKey: ["transcript-page", threadId, requestedOffset],
    queryFn: requestedOffset !== undefined
      ? ({ signal }) => threads.snapshot(threadId, signal, true, { offset: requestedOffset, limit: HISTORY_PAGE }) : skipToken,
    retry: false,
  });
  const overviewSnapshot = scope === "thread" && overviewOffset !== undefined ? history.data : tail;
  const current = inTail ? tail : inView ? snapshot : history.data ?? tail;
  const overview = useMemo(() => overviewSnapshot && projectRunReview(overviewSnapshot, live, compactFooter), [overviewSnapshot, live, compactFooter]);
  const projection = useMemo(() => current === overviewSnapshot ? overview : current && projectRunReview(current, live, compactFooter),
    [current, overviewSnapshot, live, overview, compactFooter]);
  const round = selectedId ? projection?.rounds.find(item => item.executions.some(execution => execution.run.id === selectedId)) : projection?.rounds.at(-1);
  const execution = round?.executions.find(item => item.run.id === selectedId) ?? round?.executions.at(-1);
  const turns = overview?.rounds.map(item => ({
    ...toTurn(item.executions.at(-1)!, reviewHeading(item, t), providers, disconnected),
    topic: reviewExcerpt(overviewSnapshot?.thread.title ?? ""),
    busy: item.executions.flatMap(entry => entry.busy),
  })) ?? [];
  const selected = overview?.rounds.findIndex(item => item.executions.some(entry => entry.run.id === selectedId));
  const latestOffset = tail?.runsOffset ?? 0;
  const pageStart = overviewOffset ?? latestOffset;
  const detail = round && execution && toTurn(execution, reviewHeading(round, t), providers, disconnected);
  const changeScope = (value: "thread" | "run", runId?: string) => useRightPanelStore.getState().openRunReview(threadId, value, runId);
  const back = useRef<HTMLButtonElement>(null);
  const focusBack = () => back.current?.focus({ preventScroll: true });
  useLayoutEffect(() => { back.current?.focus({ preventScroll: true }); }, []);
  return <>
    <div className="shrink-0 space-y-3 border-b border-hairline px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{t("reviewTitle")}</h2>
        <Button ref={back} size="sm" variant="ghost" data-overlay-initial-focus onClick={() => onReturn(scope === "run" ? execution?.run.id : undefined)}>
          <ArrowLeft aria-hidden="true" />{t(scope === "run" ? "reviewBackMessage" : "reviewBackThread")}
        </Button>
      </div>
      <SegmentedControl fullWidth value={scope} aria-label={t("reviewScope")}
        options={[{ value: "thread", label: t("reviewThread") }, { value: "run", label: t("reviewRun"), disabled: !turns.length && !detail }]}
        onValueChange={value => changeScope(value, value === "run" ? execution?.run.id : undefined)} />
    </div>
    <div key={scope + (scope === "run" ? selectedId ?? "" : "")} className="min-h-0 flex-1 overflow-y-auto p-4">
      {disconnected && <output className="mb-3 block text-secondary">{t("reviewDisconnected")}</output>}
      {scope === "thread" ? <>
        <RunReviewOverview turns={turns} selected={selected === -1 ? undefined : selected}
          contextRecords={<SessionInsightHistory reader={insights} disconnected={disconnected} currentStartedAt={recentStart} />}
          recordsFallback={overviewSnapshot ? undefined : history.isError ? <div className="space-y-2"><p role="alert">{t("inspectError")}</p>
            <Button variant="outline" onClick={() => void history.refetch()}>{t("inspectRetry")}</Button>
            <Button variant="outline" onClick={() => setOverviewOffset(undefined)}>{t("laterTurns")}</Button>
          </div> : <output>{t("loading")}</output>}
          partial={overview?.partial} choose={i => {
            changeScope("run", turns[i]?.run.id);
            back.current?.focus({ preventScroll: true });
          }} />
        {overviewSnapshot && (pageStart > 0 || overviewOffset !== undefined) && <div className="mt-3 flex flex-wrap gap-2">
          {pageStart > 0 && <Button variant="outline" size="xs" onClick={() => {
            setOverviewOffset(Math.max(0, pageStart - HISTORY_PAGE)); back.current?.focus();
          }}>{t("earlierTurns")}</Button>}
          {overviewOffset !== undefined && <Button variant="outline" size="xs" onClick={() => {
            const next = overviewOffset + HISTORY_PAGE;
            setOverviewOffset(next >= latestOffset ? undefined : next); back.current?.focus();
          }}>{t("laterTurns")}</Button>}
        </div>}
      </>
        : detail && execution && round ? <>
          {round.executions.length > 1 && <fieldset aria-label={t("reviewExecutions")} className="mb-3 flex flex-wrap gap-1.5">
            {round.executions.map((entry, i) => <Button size="xs" key={entry.run.id} aria-pressed={entry === execution} variant="outline"
              onClick={() => { changeScope("run", entry.run.id); back.current?.focus({ preventScroll: true }); }}>
              {t("reviewExecution", { order: i + 1 })}
            </Button>)}
          </fieldset>}
          <ExecutionDetail key={execution.run.id} turn={detail} execution={execution} deferred={!!current?.deferredProcess?.includes(execution.run.id)}
            usageDetails={<>
              <InsightReadStatus reader={insights} disconnected={disconnected} onRetry={focusBack} />
              {insights.head && projectId !== undefined && <LiveAttemptUsage owner={{ threadId, projectId }} execution={execution}
                head={insights.head} disconnected={disconnected} revoke={insights.revoke} />}
            </>}
            onRequest={onRequest} onMember={locateOriginal ? (source, button) => {
              if (source.parentId === threadId) locateOriginal(source, { button, target: detail.target });
            } : undefined} />
        </> : history.isError ? <div className="space-y-2"><p role="alert">{t("inspectError")}</p>
          <Button variant="outline" onClick={() => void history.refetch()}>{t("inspectRetry")}</Button></div>
          : !tail || (offset !== undefined && history.isPending) ? <output>{t("loading")}</output>
          : <p>{t("inspectUnavailable")}</p>}
    </div>
  </>;
}
