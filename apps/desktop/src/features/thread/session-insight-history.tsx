import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { InsightReadStatus, WindowReading } from "./run-insight-readings";
import { observedWindow, sampleTime } from "./run-insight-model";
import { sessionHistory } from "./session-insight-series";
import { SessionInsightTrend } from "./session-insight-trend";
import type { useConversationInsights } from "./use-conversation-insights";

export function SessionInsightHistory({ reader, disconnected, currentStartedAt }: {
  reader: ReturnType<typeof useConversationInsights>; disconnected: boolean; currentStartedAt?: string | undefined;
}) {
  const { t, i18n } = useTranslation("workbench");
  const region = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLElement>(null);
  const paging = useRef(false);
  const pages = reader.head ? [reader.head, ...reader.older] : [];
  const { points, segments, gaps, lost } = sessionHistory(pages);
  const hasTrend = points.some(({ sample, modelChanged }) => modelChanged || sample.kind === "compaction" || sample.used !== null);
  const hasRecords = points.length > 0 || reader.nextBefore !== null;
  const latest = observedWindow(reader.head, currentStartedAt, disconnected || reader.headFailed);
  const locale = i18n.resolvedLanguage;

  useLayoutEffect(() => {
    if (reader.status === "unavailable" && paging.current && document.activeElement === document.body) {
      region.current?.focus({ preventScroll: true });
    }
    if (reader.status !== "loading") paging.current = false;
  }, [reader.status]);

  return <div ref={region} tabIndex={-1} className="space-y-4" data-session-history="">
    {(latest || reader.status === "ready") && <WindowReading window={latest} withTrend />}
    {hasTrend && <SessionInsightTrend points={points} segments={segments} lost={lost} />}
    {hasRecords ? <details className="border-y border-hairline py-2">
      <summary ref={summary} className="min-h-8 cursor-pointer py-1.5 font-medium marker:text-secondary">{t("reviewSessionHistory")}</summary>
      <div className="mt-2 space-y-2">
        <InsightReadStatus reader={reader} disconnected={disconnected} gaps={gaps.filter(gap => gap !== "collector_loss" || !hasTrend)}
          onRetry={() => { paging.current = true; summary.current?.focus({ preventScroll: true }); }} />
        <ol className="divide-y divide-hairline">
          {points.slice().reverse().map(({ seq, sample, boundary }) => <li key={seq} data-history-record={seq} className="space-y-1 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <time dateTime={sample.at} className="text-meta tabular-nums text-secondary">{sampleTime(sample.at, locale)}</time>
              {sample.kind === "window" && <p className="tabular-nums">
                {sample.used === null ? t("reviewWindowUnknown") : sample.used.toLocaleString(locale)
                  + (sample.capacity === null ? "" : " / " + sample.capacity.toLocaleString(locale)) + " Token"}
                {sample.precision === "estimated" && <span className="ml-2 text-meta text-secondary">{t("reviewWindowEstimate")}</span>}
              </p>}
            </div>
            {sample.kind === "window" && sample.model && <p className="text-meta text-secondary [overflow-wrap:anywhere]">{sample.model}</p>}
            {sample.kind === "compaction" && <p>{t(sample.phase === "completed" ? "reviewSessionCompacted" : "reviewSessionCompactionStarted")}</p>}
            {boundary && <p className="text-meta text-secondary">{t(boundary)}</p>}
          </li>)}
        </ol>
        {reader.nextBefore !== null && <Button data-session-older="" size="xs" variant="outline"
          disabled={reader.status !== "ready" || disconnected} onClick={() => {
            paging.current = true;
            summary.current?.focus({ preventScroll: true });
            reader.loadMore();
          }}>{t("reviewSessionEarlier")}</Button>}
        {reader.status === "loading" && reader.head && <output className="text-meta text-secondary">{t("reviewInsightsLoading")}</output>}
      </div>
    </details> : <InsightReadStatus reader={reader} disconnected={disconnected} gaps={gaps}
      onRetry={() => region.current?.focus({ preventScroll: true })} />}
  </div>;
}
