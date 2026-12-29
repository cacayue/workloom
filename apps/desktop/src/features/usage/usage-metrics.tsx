import type { UsageSummaryResponse } from "@workloom/contracts";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/cn";
import { UsageOverview } from "./usage-coverage";
import { UsageDetailTable } from "./usage-detail-table";
import { UsageTotals } from "./usage-totals";
import { color, format, type Metric } from "./usage-values";

type Props = { data: UsageSummaryResponse; metric: Metric };

type ChartProps = Props & {
  price?: "estimatedUsd" | "reportedUsd";
  layout?: { width: number; height: number; left: number; labels: string[] };
};
const rightGutter = 26;

function dateLabels(dates: string[], plotWidth: number) {
  if (dates.length < 3) return dates;
  const last = dates.length - 1;
  const span = Date.parse(dates[last]!) - Date.parse(dates[0]!);
  // Sample only labels, always including both ends. Check actual time gaps for sparse histories.
  const minGap = 46 * span / plotWidth;
  for (let steps = Math.min(last, Math.floor(plotWidth / 52)); steps > 1; steps--) {
    const labels = Array.from({ length: steps + 1 }, (_, i) => dates[Math.round(i * last / steps)]!);
    if (labels.every((d, i) => !i || Date.parse(d) - Date.parse(labels[i - 1]!) >= minGap)) return labels;
  }
  return [dates[0]!, dates[last]!];
}

function fitTrend(width: number, dates: string[], ticks: { label: string }[]) {
  // Keep the scale in CSS pixels. Reserve one tabular digit per character plus the gutter.
  const left = Math.max(...ticks.map(tick => tick.label.length)) * 8 + 12;
  const height = Math.max(148, Math.min(196, Math.round(width * 0.37)));
  return { width, height, left, labels: dateLabels(dates, width - left - rightGutter) };
}

export function DailyChart({ data, metric, price, layout }: ChartProps) {
  const { t } = useTranslation("workbench");
  const id = useId();
  const figure = useRef<HTMLElement>(null);
  const [available, setAvailable] = useState(500);
  const days = data.byDay;
  const title = price ? t(price === "estimatedUsd" ? "usageEstimated" : "usageReported")
    : t(metric === "totalTokens" ? "usageDailyTokens" : "usageDailyCost");
  const field = price ?? metric;
  const values = days.flatMap(d => d.byProvider.flatMap(p => p.usage[field] ?? []));
  const hasValues = values.length > 0;
  useLayoutEffect(() => {
    const node = figure.current;
    if (!node || !hasValues || layout) return;
    if (node.clientWidth) setAvailable(node.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) setAvailable(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasValues, layout]);
  const peak = Math.max(...values, 0);
  const ticks = (peak ? [1, 0.75, 0.5, 0.25, 0] : [0]).map(ratio => ({
    value: peak * ratio, label: format(peak * ratio, metric),
  }));
  const { width, height, left, labels } = layout ?? fitTrend(available, days.map(d => d.date), ticks);
  const right = width - rightGutter;
  const bottom = height - 31;
  const first = Date.parse(days[0]?.date ?? "");
  const span = Date.parse(days.at(-1)?.date ?? "") - first;
  const x = (date: string) => left + (span ? (Date.parse(date) - first) / span : 0.5) * (right - left);
  const y = (value: number) => bottom - value / (peak || 1) * (bottom - 23);
  return <figure ref={figure} className={cn("min-w-0", !hasValues && "flex items-baseline gap-3")}>
    <figcaption className="text-section">{title}</figcaption>
    {!hasValues ? <div className="text-secondary">{t("usageUnknown")}</div> :
      <svg aria-label={title} viewBox={`0 0 ${width} ${height}`} className="w-full text-secondary">
        {ticks.map(({ value, label }) => <g key={value} transform={"translate(0 " + y(value) + ")"}>
          <line x1={left} x2={right} stroke="currentColor" strokeOpacity=".18" />
          <text x={left - 9} y="4" textAnchor="end" fontSize="12" fill="currentColor">{label}</text>
        </g>)}
        {labels.map(date => <text key={date} x={x(date)} y={height - 7} textAnchor="middle" fontSize="12" fill="currentColor">{date.slice(5)}</text>)}
        {data.byProvider.map((provider, index) => {
          const segments: { x: number; y: number; date: string; value: number }[][] = [];
          for (const day of days) {
            const value = day.byProvider.find(p => p.instanceId === provider.instanceId)?.usage[field];
            if (value == null) continue;
            const prev = segments.at(-1)?.at(-1);
            if (!prev || Date.parse(day.date) - Date.parse(prev.date) > 86400000) segments.push([]);
            segments.at(-1)!.push({ x: x(day.date), y: y(value), date: day.date, value });
          }
          const gradient = id + "-" + index;
          return <g key={provider.instanceId} color={color(index)}>
            <defs><linearGradient id={gradient} x2="0%" y2="100%">
              <stop stopColor="currentColor" stopOpacity=".28" /><stop offset="100%" stopColor="currentColor" stopOpacity=".02" />
            </linearGradient></defs>
            {segments.map(points => {
              const start = points[0]!;
              const dense = points.length > 1 && points[1]!.x - start.x < 4;
              const line = points.reduce((path, point, i) => {
                const prev = points[i - 1];
                if (!prev) return path;
                const mid = (prev.x + point.x) / 2;
                return path + ` C${mid} ${prev.y} ${mid} ${point.y} ${point.x} ${point.y}`;
              }, `M${start.x} ${start.y}`);
              return <g key={start.date}>
                <path d={line + ` V${bottom} H${start.x} Z`} fill={"url(#" + gradient + ")"} />
                <path d={line} stroke="currentColor" strokeWidth={dense ? 1.2 : 2} fill="none" />
                {points.map(p => <circle key={p.date} cx={p.x} cy={p.y} r={dense ? 1 : points.length > 15 ? 1.5 : 3} fill="currentColor">
                  <title>{provider.displayName} · {p.date} · {format(p.value, metric)}</title></circle>)}
              </g>;
            })}
          </g>;
        })}
      </svg>}
  </figure>;
}

export function UsageMetrics({ data, metric }: Props) {
  const { t } = useTranslation("workbench");
  const [detail, setDetail] = useState<"model" | "day">("model");
  return <div className="space-y-5 tabular-nums">
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <UsageOverview data={data} metric={metric}>
        {metric === "costUsd" && data.totals.reportedUsd != null && data.totals.estimatedUsd != null
          ? <div><DailyChart data={data} metric={metric} price="reportedUsd" />
            <DailyChart data={data} metric={metric} price="estimatedUsd" /></div>
          : <DailyChart data={data} metric={metric} />}
      </UsageOverview>
    </div>
    {metric === "costUsd" && data.totals.hasEstimatedCost && <p className="text-secondary">
      {t("usageBasis", { basis: data.totals.estimateBases.join(" · ") || t("usageUnknown") })}
    </p>}
    <UsageTotals usage={data.totals} metric={metric} />
    <section className="space-y-2 border-t border-hairline pt-4">
      <div className="flex items-center justify-between">
        <h3 className="text-section">{t("usageDetails")}</h3>
        <SegmentedControl size="sm" aria-label={t("usageDetails")} value={detail} onValueChange={setDetail}
          options={[{ value: "model", label: t("usageModel") }, { value: "day", label: t("usageDay") }]} />
      </div>
      <UsageDetailTable data={data} metric={metric} detail={detail} />
    </section>
  </div>;
}
