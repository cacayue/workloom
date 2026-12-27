import type { UsageAggregate, UsageSummaryResponse } from "@workloom/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/cn";

type Metric = "costUsd" | "totalTokens";
const colors = ["var(--accent-sage)", "var(--accent-stale)", "var(--accent-amber)", "var(--accent-blue)", "var(--accent-signal)"];
const color = (index: number) => colors[index % colors.length];
const number = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
function format(value: number, metric: Metric) {
  if (metric === "totalTokens") return number.format(value);
  return "US$" + (value > 0 && value < 0.01 ? value.toPrecision(2) : value.toFixed(2));
}
function share(value: number | null, total: number | null) {
  return total && value !== null ? (value / total * 100).toFixed(1) + "%" : "—";
}
type Props = { data: UsageSummaryResponse; metric: Metric };

const unknownValue = "text-[13px]/[20px] font-normal text-secondary";

function itemizedCost(usage: UsageAggregate, metric: Metric) {
  return metric === "costUsd" && usage.reportedUsd !== undefined &&
    (usage.reportedUsd !== null || usage.estimatedUsd != null);
}

function DailyChart({ data, metric, price }: Props & { price?: "estimatedUsd" | "reportedUsd" }) {
  const { t } = useTranslation("workbench");
  const id = useId();
  const days = data.byDay;
  const title = price ? t(price === "estimatedUsd" ? "usageEstimated" : "usageReported")
    : t(metric === "totalTokens" ? "usageDailyTokens" : "usageDailyCost");
  const field = price ?? metric;
  const values = days.flatMap(d => d.byProvider.flatMap(p => p.usage[field] ?? []));
  const peak = Math.max(...values, 0);
  const first = Date.parse(days[0]?.date ?? "");
  const span = Date.parse(days.at(-1)?.date ?? "") - first;
  const x = (date: string) => 82 + (span ? (Date.parse(date) - first) / span : 0.5) * 392;
  const y = (value: number) => 155 - value / (peak || 1) * 132;
  const labels: string[] = [];
  for (const { date } of days) {
    const last = labels.at(-1);
    if (!last || x(date) - x(last) >= 58) labels.push(date);
  }
  return <figure className={cn("min-w-0", !values.length && "flex items-baseline gap-3")}>
    <figcaption className="text-section">{title}</figcaption>
    {!values.length ? <div className="text-secondary">{t("usageUnknown")}</div> :
      <svg aria-label={title} viewBox="0 0 500 186" className="w-full text-secondary">
        {(peak ? [1, 0.75, 0.5, 0.25, 0] : [0]).map(ratio => <g key={ratio} transform={"translate(0 " + y(peak * ratio) + ")"}>
          <line x1="82" x2="474" stroke="currentColor" strokeOpacity=".18" />
          <text x="73" y="4" textAnchor="end" fontSize="12" fill="currentColor">{format(peak * ratio, metric)}</text>
        </g>)}
        {labels.map(date => {
          return <text key={date} x={x(date)} y="179" textAnchor="middle" fontSize="12" fill="currentColor">{date.slice(5)}</text>;
        })}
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
              const line = points.reduce((path, point, i) => {
                const prev = points[i - 1];
                if (!prev) return path;
                const mid = (prev.x + point.x) / 2;
                return path + ` C${mid} ${prev.y} ${mid} ${point.y} ${point.x} ${point.y}`;
              }, `M${start.x} ${start.y}`);
              return <g key={start.date}>
                <path d={line + ` V155 H${start.x} Z`} fill={"url(#" + gradient + ")"} />
                <path d={line} stroke="currentColor" strokeWidth="2" fill="none" />
                {points.map(p => <circle key={p.date} cx={p.x} cy={p.y} r={points.length > 15 ? 1.5 : 3} fill="currentColor">
                  <title>{provider.displayName} · {p.date} · {format(p.value, metric)}</title></circle>)}
              </g>;
            })}
          </g>;
        })}
      </svg>}
  </figure>;
}

function Totals({ usage, metric }: { usage: UsageAggregate; metric: Metric }) {
  const { t } = useTranslation("workbench");
  const { totalTokens, cachedReadTokens, outputTokens, costUsd, knownCostCount, unknownCostCount } = usage;
  const uncached = totalTokens === null || cachedReadTokens === null || outputTokens === null || usage.hasUnknownTokens
    ? null : totalTokens - cachedReadTokens - outputTokens;
  const parts = [
    [t("usageInput"), uncached], [t("usageCached"), cachedReadTokens], [t("usageOutput"), outputTokens],
  ] as const;
  const stats = metric === "totalTokens" ? [[t("usageProcessed"), totalTokens], parts[1], parts[0], parts[2]] as const :
    usage.reportedUsd !== undefined ? [[t("usageReported"), usage.reportedUsd], [t("usageEstimated"), usage.estimatedUsd ?? null],
      [t("usageKnown"), knownCostCount], [t("usageUnknownCount"), unknownCostCount]] as const :
    [[t("usageCost"), costUsd], [t("usageAverage"), costUsd !== null && knownCostCount ? costUsd / knownCostCount : null],
      [t("usageKnown"), knownCostCount], [t("usageUnknownCount"), unknownCostCount]] as const;
  return <section className="space-y-3 border-t border-hairline pt-4">
    <h3 className="text-section">{t("usageTotal")}</h3>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {stats.map(([label, value], i) => <div key={label}>
        <dt className="text-secondary">{label}</dt>
        <dd className={cn("mt-1", value === null ? unknownValue : "text-base font-semibold")}>
          {value === null ? t("usageUnknown") : format(value, i < 2 ? metric : "totalTokens")}
        </dd>
      </div>)}
    </dl>
    {totalTokens !== null && totalTokens > 0 && uncached !== null && uncached >= 0 && <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-medium">{t("usageType")}</span>
        {parts.map(([label, value], i) => <span key={label} className="flex items-center gap-1.5 text-secondary">
          <span className="size-2 rounded-full" style={{ backgroundColor: color(i) }} />{label} {share(value, totalTokens)}</span>)}
      </div>
      <div className="flex h-2 overflow-hidden rounded-full">{parts.map(([label, value], i) =>
        <span key={label} style={{ width: share(value, totalTokens), backgroundColor: color(i) }} />)}</div>
    </>}
  </section>;
}

export function UsageMetrics({ data, metric }: Props) {
  const { t } = useTranslation("workbench");
  const [detail, setDetail] = useState<"model" | "day">("model");
  const total = data.totals[metric];
  const missing = metric === "totalTokens" ? data.totals.unknownTokensCount : data.totals.unknownCostCount;
  // Reported and estimated amounts can both be present without a combined total.
  const itemized = itemizedCost(data.totals, metric);
  const unmetered = total === null && !itemized && missing === data.totals.attemptCount;
  function display(usage: UsageAggregate, key: Metric) {
    if (itemizedCost(usage, key)) {
      return <span className="inline-flex flex-col">
        {usage.reportedUsd != null && <span>{t("usageReported")} {format(usage.reportedUsd, key)}</span>}
        {usage.estimatedUsd != null && <span>{t("usageEstimated")} {format(usage.estimatedUsd, key)}</span>}
      </span>;
    }
    if (usage[key] === null) return t("usageUnknown");
    const partial = key === "costUsd" ? usage.hasUnknownCost : usage.hasUnknownTokens;
    const value = format(usage[key], key);
    return partial ? <span title={t("usagePartialHint")}>≥ {value}</span> : value;
  }
  const rows = (detail === "model" ? data.byModel.map(m => ({
    key: m.instanceId + ":" + m.model, label: m.model === "unknown" ? t("usageUnknown") : m.model === "mixed" ? t("usageMixedModels") : m.model, driver: m.driver, usage: m.usage,
    provider: data.byProvider.find(p => p.instanceId === m.instanceId)?.displayName,
  })) : data.byDay.map(day => ({ key: day.date, label: day.date, driver: undefined, provider: undefined, usage: day.totals })))
    .sort((a, b) => (b.usage[metric] ?? -1) - (a.usage[metric] ?? -1));
  const sessionCosts = metric === "costUsd" && data.attempts?.flatMap(row =>
    row.sessionCosts?.map(cost => ({ ...cost, attemptId: row.attemptId, instanceId: row.instanceId })) ?? []);
  const separate = data.attempts?.filter(row => row.issues.includes("parent_scope_unknown"));
  return <div className="space-y-5 tabular-nums">
    {sessionCosts && sessionCosts.length > 0 && <details>
      <summary className="cursor-pointer">{t("usageSessionCosts")}</summary>
      {sessionCosts.map(row => <p key={JSON.stringify([row.attemptId, row.at, row.currency, row.amount])}>
        {row.instanceId} · {row.attemptId} · {row.at} · {row.currency} {row.amount}
      </p>)}
    </details>}
    {!!separate?.length && <ul className="space-y-1 text-secondary">
      {separate.map(row => <li key={row.attemptId} className="flex justify-between gap-3">
        <span>{row.instanceId} · {row.actualModel ?? t("usageUnknown")} · {row.attemptId}</span>
        {display(row.usage, metric)}
      </li>)}
    </ul>}
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-3">
        <div className={unmetered ? "hidden" : itemized ? "text-heading" : "text-3xl font-semibold tracking-tight"}>
          {display(data.totals, metric)}
        </div>
        <div className={cn("flex flex-wrap items-center gap-2", unmetered ? "text-heading" : "text-secondary")}>
          {t("usageCount", { n: data.totals.attemptCount })}
          {metric === "costUsd" && data.totals.hasEstimatedCost &&
            <span className="rounded-md bg-subtle px-2 py-1" title={t("usageBasis", { basis: data.totals.estimateBases.join(" · ") || t("usageUnknown") })}>{t("usageEstimate")}</span>}
          {missing > 0 && <span className="text-meta text-amber">{t("usageMissing", { n: missing })}</span>}
        </div>
        {data.byProvider.map((p, i) => <div key={p.instanceId} className="flex items-center gap-2">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color(i) }} />
          <ProviderGlyph driver={p.driver} className="size-4 shrink-0" />
          <div className="min-w-0 flex-1"><div className="truncate" title={p.displayName}>{p.displayName}</div>
            <span className="text-meta text-secondary">{t("usageCount", { n: p.usage.attemptCount })}</span></div>
          <strong className={p.usage[metric] === null && !itemizedCost(p.usage, metric) ? unknownValue : undefined}>
            {display(p.usage, metric)}
          </strong>
          <span className="w-12 text-right text-secondary">{share(p.usage[metric], total)}</span>
        </div>)}
      </div>
      {metric === "costUsd" && data.totals.reportedUsd != null && data.totals.estimatedUsd != null
        ? <div><DailyChart data={data} metric={metric} price="reportedUsd" />
          <DailyChart data={data} metric={metric} price="estimatedUsd" /></div>
        : <DailyChart data={data} metric={metric} />}
    </div>
    {metric === "costUsd" && data.totals.hasEstimatedCost && <p className="text-secondary">
      {t("usageBasis", { basis: data.totals.estimateBases.join(" · ") || t("usageUnknown") })}
    </p>}
    <Totals usage={data.totals} metric={metric} />
    <section className="space-y-2 border-t border-hairline pt-4">
      <div className="flex items-center justify-between">
        <h3 className="text-section">{t("usageDetails")}</h3>
        <SegmentedControl size="sm" aria-label={t("usageDetails")} value={detail} onValueChange={setDetail}
          options={[{ value: "model", label: t("usageModel") }, { value: "day", label: t("usageDay") }]} />
      </div>
      <table className="w-full text-right">
        <thead className="text-secondary"><tr><th className="w-4 text-left">#</th>
          <th className="text-left">{t(detail === "model" ? "usageModel" : "usageDay")}</th>
          <th className="w-[18%] [overflow-wrap:normal]">{t("usageCost")}</th>
          <th className="w-[15%] pl-1.5 whitespace-nowrap">{t("usageShare")}</th>
          <th className="w-[18%] pl-1.5 whitespace-nowrap">token</th>
        </tr></thead>
        <tbody>{rows.map((row, i) => <tr key={row.key} className="border-t border-hairline">
          <td className="pr-1.5 text-left whitespace-nowrap text-secondary">{i + 1}</td>
          <th scope="row" className="py-2 pr-1 text-left font-medium">
            <span className="flex items-center gap-1.5">
              {row.driver && <ProviderGlyph driver={row.driver} className="size-4 shrink-0" />}
              <span title={row.provider}>{row.label}</span>
            </span>
            {!!total && row.usage[metric] !== null && <span className="mt-1 block h-1 rounded-full bg-sage" style={{ width: share(row.usage[metric], total) }} />}
          </th>
          <td className="[overflow-wrap:normal]">{display(row.usage, "costUsd")}</td>
          <td className="pl-1.5 whitespace-nowrap text-secondary">{share(row.usage[metric], total)}</td>
          <td className="pl-1.5 whitespace-nowrap">{display(row.usage, "totalTokens")}</td>
        </tr>)}</tbody>
      </table>
    </section>
  </div>;
}
