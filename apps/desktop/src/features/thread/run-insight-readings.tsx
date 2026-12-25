import type { ConversationInsightsPage } from "@workloom/contracts";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { sampleTime, type ReviewWindow } from "./run-insight-model";
import type { useAttemptInsights, useConversationInsights } from "./use-conversation-insights";

type Reader = ReturnType<typeof useConversationInsights>;
type Gap = ConversationInsightsPage["gaps"][number];

const gapMessage = {
  recording_pending: "reviewInsightsRecording",
  collector_loss: "reviewInsightsLost",
  retention: "reviewInsightsRetention",
  attempt_unobserved: "reviewInsightsUnobserved",
} as const;

export function WindowReading({ window, withTrend = false }: { window: ReviewWindow | null; withTrend?: boolean }) {
  const { t, i18n } = useTranslation("workbench");
  const observation = window && "observation" in window ? window.observation : undefined;
  const used = observation ? observation.used : window && "used" in window ? window.used : null;
  const capacity = observation ? observation.capacity : window && "capacity" in window ? window.capacity : null;
  const locale = i18n.resolvedLanguage;
  return <section aria-label={t("reviewContextWindow")} className="space-y-2">
    <h3 className="font-medium">{t("reviewContextWindow")}</h3>
    {window ? <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        {used !== null ? <span><strong className={withTrend ? "text-heading tabular-nums" : "text-page-title tabular-nums"}>{used.toLocaleString(locale)}</strong>
          <span className="text-secondary">{capacity !== null ? " / " + capacity.toLocaleString(locale) : ""} Token</span></span>
          : <p className="text-secondary">{capacity === null ? t("reviewWindowUnknown") :
            t("reviewWindowCapacityOnly", { capacity: capacity.toLocaleString(locale) })}</p>}
        <span className="text-meta text-secondary">{"observation" in window
          ? <>{t(window.stale ? "reviewObservationPrior" : "reviewObservationLatest")}{" · "}<time dateTime={window.observation.at}>{sampleTime(window.observation.at, locale)}</time></>
          : t(window.stale ? "reviewWindowStale" : "reviewWindowLatest", { round: window.round })}</span>
      </div>
      {!withTrend && used !== null && capacity !== null && <progress aria-label={t("reviewContextOccupancy")} value={used} max={capacity}
        className="block h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-subtle [&::-webkit-progress-value]:bg-sage" />}
      {observation?.precision === "estimated" && <p className="text-meta text-secondary">{t("reviewWindowEstimate")}</p>}
      {!withTrend && <p className="text-meta text-secondary">{t("reviewNoComposition")}</p>}
    </> : <p className="text-secondary">{t("reviewNoWindow")}</p>}
  </section>;
}

export function InsightReadStatus({ reader, disconnected, gaps, onRetry }: {
  reader: Reader; disconnected: boolean; gaps?: readonly Gap[]; onRetry: () => void;
}) {
  const { t } = useTranslation("workbench");
  return <div className="empty:hidden space-y-2 text-meta text-secondary">
    {reader.status === "loading" && !reader.head && !disconnected && <output>{t("reviewInsightsLoading")}</output>}
    {reader.status === "unavailable" && <output>{t("inspectUnavailable")}</output>}
    {reader.status === "error" && <div className="flex flex-wrap items-center gap-2">
      <p role="alert">{t(reader.head ? "reviewInsightsErrorKept" : "reviewInsightsError")}</p>
      <Button size="xs" variant="outline" onClick={() => { onRetry(); reader.retry(); }}>{t("reviewRetry")}</Button>
    </div>}
    {gaps?.map(gap => <p key={gap}>{t(gapMessage[gap])}</p>)}
  </div>;
}

const usageReason = {
  baseline_missing: "reviewUsageNoBaseline",
  counter_reset: "reviewUsageReset",
  incomplete: "reviewUsageIncomplete",
  compaction_in_interval: "reviewUsageCompaction",
} as const;

export function AttemptUsageReading({ attempts, usage, pending, onOpen }: {
  attempts: readonly string[]; usage: ReturnType<typeof useAttemptInsights>; pending: boolean; onOpen: () => void;
}) {
  const { t } = useTranslation("workbench");
  const summary = useRef<HTMLElement>(null);
  if (!attempts.length) return null;
  return <details className="border-t border-hairline py-3" onToggle={event => { if (event.currentTarget.open) onOpen(); }}>
    <summary ref={summary} className="cursor-pointer font-medium marker:text-secondary">{t("reviewUsage")}</summary>
    <AttemptUsageValues attempts={attempts} usage={usage} pending={pending} onRetry={() => summary.current?.focus({ preventScroll: true })} />
  </details>;
}

export function AttemptUsageValues({ attempts, usage, pending, onRetry }: {
  attempts: readonly string[]; usage: ReturnType<typeof useAttemptInsights>; pending: boolean; onRetry?: () => void;
}) {
  const { t, i18n } = useTranslation("workbench");
  const format = (value: number) => value.toLocaleString(i18n.resolvedLanguage);
  return <>
    {attempts.map((id, index) => {
      const sample = usage.entries.get(id);
      const counts = sample?.counts;
      return <div key={id} className="mt-3 space-y-1.5">
        {attempts.length > 1 && <p className="font-medium">{t("reviewAttemptUsage", { order: index + 1 })}</p>}
        {sample?.coverage === "partial" && <p className="text-meta text-secondary">
          {t("reviewUsagePartial")}{sample.reason && " · " + t(usageReason[sample.reason])}
        </p>}
        {counts ? <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 tabular-nums">
          <dt>{t("reviewInput")}</dt><dd className="text-right">{format(counts.input)} Token</dd>
          {counts.cacheRead !== null && <><dt className={counts.cacheReadIncludedInInput ? "pl-3 text-secondary" : undefined}>
            {t(counts.cacheReadIncludedInInput ? "reviewCache" : "reviewCacheSeparate")}
          </dt><dd className="text-right">{format(counts.cacheRead)} Token</dd></>}
          {counts.cacheWrite !== null && <><dt>{t("reviewCacheWrite")}</dt><dd className="text-right">{format(counts.cacheWrite)} Token</dd></>}
          <dt>{t("reviewOutput")}</dt><dd className="text-right">{format(counts.output)} Token</dd>
        </dl> : <p className="text-secondary">{t(!sample && (usage.loading || pending) ? "reviewInsightsLoading" : "reviewUsageUnknown")}</p>}
      </div>;
    })}
    {usage.failed && <div className="mt-2 flex flex-wrap items-center gap-2">
      <p role="alert" className="text-secondary">{t("reviewInsightsErrorKept")}</p>
      <Button size="xs" variant="outline" onClick={() => { onRetry?.(); usage.retry(); }}>{t("reviewRetry")}</Button>
    </div>}
  </>;
}
