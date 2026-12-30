import type { ThreadExecutionOutcomes } from "@workloom/contracts";
import { useRef, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { getRunExecutionOutcome, type RunExecutionOutcome } from "./execution-outcomes";
import { ExecutionCountsLine } from "./execution-outcome-view";
import { InsightDetailRow } from "./insight-detail-popover";
import { observedWindow, sampleTime } from "./run-insight-model";
import { InsightReadStatus, InsightReplyExcerpt } from "./run-insight-readings";
import { clock } from "./run-evidence";
import { reviewHeading, runCaption } from "./run-review-model";
import { sessionHistory, type HistoryPoint } from "./session-insight-series";
import { SessionInsightTrend } from "./session-insight-trend";
import type { useConversationInsights } from "./use-conversation-insights";
import type { projectRunReview } from "./run-review-model";

type Reader = ReturnType<typeof useConversationInsights>;
type Projection = ReturnType<typeof projectRunReview>;

function LatestWindow({ reader, disconnected, startedAt }: {
  reader: Reader; disconnected: boolean; startedAt?: string | undefined;
}) {
  const { t, i18n } = useTranslation("workbench");
  const latest = observedWindow(reader.head, startedAt, disconnected || reader.headFailed);
  const observation = latest && "observation" in latest ? latest.observation : null;
  const used = observation?.used ?? null;
  const capacity = observation?.capacity ?? null;
  const locale = i18n.resolvedLanguage;
  const known = used !== null && capacity !== null;
  return <section aria-label={t("reviewContextWindow")} className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 className="text-section">{t("reviewContextWindow")}</h3>
      {observation && <time dateTime={observation.at} className="text-meta text-secondary">
        {t(latest?.stale ? "reviewObservationPrior" : "reviewObservationLatest")} · {sampleTime(observation.at, locale)}
      </time>}
    </div>
    {known ? <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <strong data-window-percent="" className="font-mono text-display">
          {new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(used / capacity)}
        </strong>
        <span className="font-mono text-meta text-secondary">{used.toLocaleString(locale)} / {capacity.toLocaleString(locale)} Token</span>
      </div>
      <progress aria-label={t("reviewContextOccupancy")} value={Math.min(used, capacity)} max={capacity}
        className="block h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-subtle [&::-webkit-progress-value]:bg-sage" />
      <p className="text-meta text-secondary">
        {t("reviewWindowRemaining", { remaining: Math.max(0, capacity - used).toLocaleString(locale) })}
        {observation?.precision === "estimated" && " · " + t("reviewWindowEstimate")}
      </p>
    </> : <p className="text-secondary">{used !== null ? used.toLocaleString(locale) + " Token" :
      capacity !== null ? t("reviewWindowCapacityOnly", { capacity: capacity.toLocaleString(locale) }) :
        t(observation ? "reviewWindowUnknown" : "reviewNoWindow")}</p>}
  </section>;
}

function ContextPoints({ points }: { points: readonly HistoryPoint[] }) {
  const { t, i18n } = useTranslation("workbench");
  const locale = i18n.resolvedLanguage;
  return <ol className="divide-y divide-hairline">
    {points.slice().reverse().map(({ seq, sample, boundary }) => <li key={seq} className="space-y-1 py-2">
      <time dateTime={sample.at} className="text-meta text-secondary">{sampleTime(sample.at, locale)}</time>
      {sample.kind === "compaction" ? <p>{t(sample.phase === "completed" ? "reviewSessionCompacted" : "reviewSessionCompactionStarted")}</p>
        : <p>{sample.used === null ? t("reviewWindowUnknown") : sample.used.toLocaleString(locale) +
          (sample.capacity === null ? "" : " / " + sample.capacity.toLocaleString(locale)) + " Token"}
          {sample.precision === "estimated" && " · " + t("reviewWindowEstimate")}</p>}
      {boundary && <p className="text-meta text-secondary">{t(boundary)}</p>}
    </li>)}
  </ol>;
}

function RunRow({ round, choose, featured = false, runOutcome }: {
  featured?: boolean;
  round: Projection["rounds"][number]; choose: (id: string, source: HTMLButtonElement) => void;
  runOutcome?: RunExecutionOutcome | undefined;
}) {
  const { t } = useTranslation("workbench");
  const execution = round.executions.at(-1)!;
  const { run, busy } = execution;
  const { start, duration, status } = runCaption(execution, t);
  const title = reviewHeading(round, t);
  const blocked = runOutcome?.counts.blockedGoals ?? 0;
  const unverified = runOutcome?.counts.unverifiedGoals ?? 0;
  const failedCalls = runOutcome?.counts.failedCalls ?? 0;
  return <li>
    <Button variant="ghost" className={cn("h-auto items-start justify-start gap-3 whitespace-normal px-2 text-left",
      featured ? "-ms-[9px] w-[calc(100%+9px)] py-1" : "w-full py-2")}
      data-open-run={run.id} onClick={event => choose(run.id, event.currentTarget)}>
      <span className="min-w-0 flex-1">
        <span className={cn("block [overflow-wrap:anywhere]", featured && "text-pretty text-[14px]/[21px] text-primary")}>{title}</span>
        <span className={cn("mt-1 block text-meta text-secondary", featured && "font-normal tabular-nums")}>
          {[clock(start ?? run.createdAt).slice(0, 8), status, duration, round.executions.length > 1 &&
            t("reviewRunRetryCount", { count: round.executions.length })].filter(Boolean).join(" · ")}
        </span>
        {(blocked > 0 || unverified > 0 || failedCalls > 0) && (
          <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-meta text-secondary">
            {blocked > 0 && <span className="text-danger">{t("outcomeBlockedCount", { count: blocked })}</span>}
            {unverified > 0 && <span className="text-amber">{t("outcomeUnverifiedCount", { count: unverified })}</span>}
            {failedCalls > 0 && <span>{t("outcomeFailedCallsCount", { count: failedCalls })}</span>}
          </span>
        )}
        {!!busy.length && <span className="mt-1 block text-meta text-sage">{t("reviewMemberBusy")} · {busy.join("、")}</span>}
      </span>
      <ArrowUpRight aria-hidden="true" className="mt-0.5 text-secondary" />
    </Button>
  </li>;
}

export function ConversationInsightOverview({ reader, projection, progress, executionOutcomes, disconnected, choose, startedAt, recordsFallback, paging }: {
  reader: Reader; progress: Projection | undefined; projection: Projection | undefined; disconnected: boolean; choose: (id: string, source: HTMLButtonElement) => void;
  executionOutcomes?: ThreadExecutionOutcomes | undefined;
  startedAt?: string | undefined;
  recordsFallback?: ReactNode; paging?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const region = useRef<HTMLDivElement>(null);
  const pages = reader.head ? [reader.head, ...reader.older] : [];
  const { points, segments, gaps, lost } = sessionHistory(pages);
  const canPlot = points.some(({ sample }) => sample.kind === "compaction" || sample.used !== null);

  const newestFirst = (page: Projection | undefined) =>
    page?.rounds.slice().sort((a, b) => b.executions.at(-1)!.offset - a.executions.at(-1)!.offset) ?? [];
  const rounds = newestFirst(progress);
  const latest = rounds.find(round => round.executions.at(-1)?.run.status !== "queued");
  const current = latest?.executions.at(-1);
  const attention = new Set(rounds.filter(round => {
    const item = round.executions.at(-1)!;
    const hasBlockedGoal = round.executions.some(exec => (getRunExecutionOutcome(executionOutcomes, exec.run.id)?.counts.blockedGoals ?? 0) > 0);
    return round !== latest && (item.busy.length || item.pending.length || item.run.status === "running" || item.run.status === "failed" || hasBlockedGoal);
  }));
  const featured = new Set([latest, ...attention].map(round => round?.executions.at(-1)?.run.id));
  const history = (projection === progress ? rounds : newestFirst(projection))
    .filter(round => !featured.has(round.executions.at(-1)!.run.id));

  return <div ref={region} tabIndex={-1} className="space-y-5">
    {executionOutcomes && (
      <section aria-label={t("outcomeSectionTitle")} className="border-b border-hairline pb-3">
        <ExecutionCountsLine counts={executionOutcomes.totals} />
      </section>
    )}
    {latest && current && <section className="space-y-2 border-b border-hairline pb-3">
      <h3 className="text-section">{t("reviewProgress")}</h3>
      <ol><RunRow featured round={latest} choose={choose} runOutcome={getRunExecutionOutcome(executionOutcomes, latest.executions.at(-1)!.run.id)} /></ol>
      <InsightReplyExcerpt text={current.reply} />
      <ol>{[...attention].map(round => <RunRow featured key={round.executions[0]!.run.id} round={round} choose={choose} runOutcome={getRunExecutionOutcome(executionOutcomes, round.executions.at(-1)!.run.id)} />)}</ol>
    </section>}
    <div className="space-y-4 border-b border-hairline pb-3">
      {(reader.head || reader.status === "ready") && <LatestWindow reader={reader} disconnected={disconnected} startedAt={startedAt} />}
      {canPlot && <SessionInsightTrend points={points} segments={segments} lost={lost}
        renderSelection={(selection, label) => <InsightDetailRow id="observation" detail={{
          title: t("reviewSelectedObservation"), content: <><p>{label}</p><p className="text-meta text-secondary">{t("reviewSessionNoRun")}</p></>,
        }}>
          {selection}
        </InsightDetailRow>} />}
      {points.length > 0 && <InsightDetailRow id="context" detail={{
        title: t("reviewSessionHistory"), content: <ContextPoints points={points} />,
      }}><span className="block text-section">{t("reviewSessionHistory")}</span></InsightDetailRow>}
      <InsightReadStatus reader={reader} disconnected={disconnected} gaps={gaps.filter(gap => gap !== "collector_loss" || !canPlot)}
        onRetry={() => region.current?.focus({ preventScroll: true })} />
      {reader.nextBefore !== null && <Button size="xs" variant="outline" data-load-context="" disabled={reader.status !== "ready" || disconnected}
        onClick={() => { region.current?.focus({ preventScroll: true }); reader.loadMore(); }}>{t("reviewSessionEarlier")}</Button>}
    </div>
    {(history.length > 0 || !projection?.rounds.length || paging || projection?.partial) && <section className="space-y-2">
      <h3 className="text-section">{t("reviewRecords")}</h3>
      {projection ? <>
        {projection.partial && <p className="text-meta text-secondary">{t("reviewPartialRounds")}</p>}
        {!projection.rounds.length && <p className="text-secondary">{t("reviewNoRuns")}</p>}
        <ol>{history.map(round => <RunRow key={round.executions[0]!.run.id} round={round} choose={choose} runOutcome={getRunExecutionOutcome(executionOutcomes, round.executions.at(-1)!.run.id)} />)}</ol>
      </> : recordsFallback}
      {paging}
    </section>}
  </div>;
}
