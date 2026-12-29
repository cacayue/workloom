import type { UsageAggregate } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { color, format, type Metric, share, unknownValue, useUsageDisplay } from "./usage-values";

function CostTotals({ usage }: { usage: UsageAggregate }) {
  const { t } = useTranslation("workbench");
  const display = useUsageDisplay();
  const { reportedUsd, estimatedUsd, costUsd, knownCostCount, unknownCostCount } = usage;
  const costs = reportedUsd !== undefined
    ? [[t("usageReported"), reportedUsd], [t("usageEstimated"), estimatedUsd ?? null]] as const
    : [[t("usageCost"), costUsd], [t("usageAverage"), costUsd !== null && knownCostCount ? costUsd / knownCostCount : null]] as const;
  const stats = [...costs, [t("usageKnown"), knownCostCount], [t("usageUnknownCount"), unknownCostCount]] as const;
  return <dl aria-label={t("usageCost")} className="flex flex-wrap gap-y-2">
    {stats.map(([label, value], index) => {
      const amount = index < 2;
      return <div key={label} className={cn("flex w-1/2 gap-x-1.5 gap-y-0.5 pr-1 @min-[40rem]:w-1/4",
        amount ? "flex-col justify-between" : "items-baseline @min-[40rem]:flex-col @min-[40rem]:justify-between")}>
        <dt className="text-balance text-secondary">{label}</dt>
        <dd className={cn("shrink-0", value === null ? unknownValue : amount ? "text-base font-semibold" : "text-sm font-medium")}>
          {index === 0 && reportedUsd === undefined ? display(usage, "costUsd")
            : value === null ? t("usageUnknown") : format(value, amount ? "costUsd" : "totalTokens")}
        </dd>
      </div>;
    })}
  </dl>;
}

export function UsageTotals({ usage, metric }: { usage: UsageAggregate; metric: Metric }) {
  const { t } = useTranslation("workbench");
  const display = useUsageDisplay();
  const { totalTokens, cachedReadTokens, outputTokens, hasUnknownTokens } = usage;
  // A partial total and its individual counters need not cover the same attempts.
  const uncached = totalTokens !== null && cachedReadTokens !== null && outputTokens !== null &&
    !hasUnknownTokens && totalTokens >= cachedReadTokens + outputTokens ? totalTokens - cachedReadTokens - outputTokens : null;
  const showShares = totalTokens !== null && totalTokens > 0 && uncached !== null;
  const parts = [
    [t("usageInput"), uncached], [t("usageCached"), cachedReadTokens], [t("usageOutput"), outputTokens],
  ] as const;

  return <section className="@container space-y-3 border-t border-hairline pt-4">
    {metric === "costUsd" && <CostTotals usage={usage} />}
    {(metric === "totalTokens" || showShares) && <div className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="text-section">{t("usageProcessed")}</h3>
        <strong className={cn("font-semibold", metric === "costUsd" ? "text-sm" : "text-base", totalTokens === null && unknownValue)}>
          {display(usage, "totalTokens")}
        </strong>
        {hasUnknownTokens && totalTokens !== null &&
          <span className="text-amber">{t("usageMissing", { n: usage.unknownTokensCount })}</span>}
      </div>
      {showShares && <div aria-hidden="true" className="flex h-1.5 overflow-hidden rounded-full">
        {parts.map(([label, value], i) => <span key={label} style={{ flexGrow: value ?? undefined, backgroundColor: color(i) }} />)}
      </div>}
      {parts.some(([, value]) => value !== null) && <dl className="flex flex-col gap-y-1.5 @min-[40rem]:flex-row @min-[40rem]:gap-x-6">
        {parts.map(([label, value], i) => <div key={label} className="flex items-baseline justify-between gap-2 @min-[40rem]:flex-1 @min-[40rem]:justify-start @min-[40rem]:gap-3">
          <dt className="flex items-center gap-2 text-ui text-secondary">
            {showShares && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color(i) }} />}
            {label}
          </dt>
          <dd className="flex shrink-0 items-baseline text-right">
            <span className={value === null ? unknownValue : "text-sm font-medium"}>
              {value === null ? t("usageUnknown") : format(value, "totalTokens")}
            </span>
            {showShares && <span className="w-16 text-secondary @min-[40rem]:w-auto @min-[40rem]:pl-2">{share(value, totalTokens)}</span>}
          </dd>
        </div>)}
      </dl>}
    </div>}
  </section>;
}
