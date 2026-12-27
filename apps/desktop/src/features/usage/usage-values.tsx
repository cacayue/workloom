import type { UsageAggregate, UsageSummaryResponse } from "@workloom/contracts";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

export type Metric = "costUsd" | "totalTokens";
export type DetailTableProps = { data: UsageSummaryResponse; metric: Metric; detail: "model" | "day" };

const colors = ["var(--accent-sage)", "var(--accent-stale)", "var(--accent-amber)", "var(--accent-blue)", "var(--accent-signal)"];
export const color = (index: number) => colors[index % colors.length];
export const unknownValue = "text-[13px]/[20px] font-normal text-secondary";

const number = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
export function format(value: number, metric: Metric) {
  if (metric === "totalTokens") return number.format(value);
  return "US$" + (value > 0 && value < 0.01 ? value.toPrecision(2) : value.toFixed(2));
}
export function share(value: number | null, total: number | null) {
  return total && value !== null ? (value / total * 100).toFixed(1) + "%" : "—";
}

export function itemizedCost(usage: UsageAggregate, metric: Metric) {
  return metric === "costUsd" && usage.reportedUsd !== undefined &&
    (usage.reportedUsd !== null || usage.estimatedUsd != null);
}

export function useLimitCountdown() {
  const { i18n } = useTranslation("workbench");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return (date: string) => {
    const minutes = Math.ceil((Date.parse(date) - now) / 60000);
    if (!(minutes > 0)) return null;
    const unit = (value: number, name: string) => new Intl.NumberFormat(i18n.language, {
      style: "unit", unit: name, unitDisplay: "short",
    }).format(value);
    return minutes >= 1440 ? unit(Math.floor(minutes / 1440), "day") + " " + unit(Math.floor(minutes / 60) % 24, "hour")
      : unit(Math.floor(minutes / 60), "hour") + " " + unit(minutes % 60, "minute");
  };
}

export function useUsageDisplay() {
  const { t } = useTranslation("workbench");
  return function display(usage: UsageAggregate, key: Metric) {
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
  };
}

export function useUsageRows({ data, metric, detail }: DetailTableProps) {
  const { t } = useTranslation("workbench");
  const display = useUsageDisplay();
  const rows = (detail === "model" ? data.byModel.map(m => ({
    key: m.instanceId + ":" + m.model, label: m.model === "unknown" ? t("usageUnknown") : m.model === "mixed" ? t("usageMixedModels") : m.model, driver: m.driver, usage: m.usage,
    provider: data.byProvider.find(p => p.instanceId === m.instanceId)?.displayName,
  })) : data.byDay.map(day => ({ key: day.date, label: day.date, driver: undefined, provider: undefined, usage: day.totals })))
    .sort((a, b) => (b.usage[metric] ?? -1) - (a.usage[metric] ?? -1));
  return rows.map(({ usage, ...row }) => ({
    ...row,
    costUsd: display(usage, "costUsd"),
    totalTokens: display(usage, "totalTokens"),
    costKind: itemizedCost(usage, "costUsd") ? "itemized" : usage.costUsd === null ? "unknown" : "amount",
    percentage: share(usage[metric], data.totals[metric]),
  }));
}
