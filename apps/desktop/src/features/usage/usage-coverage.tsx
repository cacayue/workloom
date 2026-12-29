import type { UsageSummaryResponse } from "@workloom/contracts";
import type { PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { cn } from "@/lib/cn";
import { color, itemizedCost, type Metric, share, unknownValue, useUsageDisplay } from "./usage-values";

type Props = { data: UsageSummaryResponse; metric: Metric };
type Attempt = NonNullable<UsageSummaryResponse["attempts"]>[number];

export function UsageHeadline({ data, metric, showUnit }: Props & { showUnit?: boolean }) {
  const { t } = useTranslation("workbench");
  const total = data.totals[metric];
  const missing = metric === "totalTokens" ? data.totals.unknownTokensCount : data.totals.unknownCostCount;
  // Reported and estimated amounts can both be present without a combined total.
  const itemized = itemizedCost(data.totals, metric);
  const unmetered = total === null && !itemized && missing === data.totals.attemptCount;
  const display = useUsageDisplay();
  return <>
    <div className={unmetered ? "hidden" : itemized || (showUnit && total === null) ? "text-heading" : "text-3xl font-semibold tracking-tight"}>
      {showUnit && metric === "costUsd" && !itemized && <span className="text-ui tracking-normal text-secondary">{t("usageTotalCost")} </span>}
      {display(data.totals, metric)}
      {showUnit && metric === "totalTokens" && <span className="text-ui tracking-normal text-secondary">&nbsp;token</span>}
    </div>
    <div className={cn("flex flex-wrap items-center gap-2", unmetered ? "text-heading" : "text-secondary")}>
      {t("usageCount", { count: data.totals.attemptCount })}
      {metric === "costUsd" && data.totals.hasEstimatedCost &&
        <span className="rounded-md bg-subtle px-2 py-1" title={t("usageBasis", { basis: data.totals.estimateBases.join(" · ") || t("usageUnknown") })}>{t("usageEstimate")}</span>}
      {missing > 0 && <span className="text-meta text-amber">{t("usageMissing", { n: missing })}</span>}
    </div>
  </>;
}

export function UsageProviders({ data, metric }: Props) {
  const { t } = useTranslation("workbench");
  const total = data.totals[metric];
  const display = useUsageDisplay();
  return <>
    {data.byProvider.map((p, i) => <div key={p.instanceId} className="grid grid-cols-[auto_auto_minmax(5.25rem,1fr)_auto] items-center gap-x-2">
      <span className="row-span-2 size-2 shrink-0 rounded-full" style={{ backgroundColor: color(i) }} />
      <ProviderGlyph driver={p.driver} className="row-span-2 size-4 shrink-0" />
      <div className="row-span-2 min-w-0">
        <div className="line-clamp-2 font-mono font-medium" title={p.displayName}>{p.displayName}</div>
        <span className="text-meta text-secondary">{t("usageCount", { count: p.usage.attemptCount })}</span>
      </div>
      <strong className={cn(p.usage[metric] === null && !itemizedCost(p.usage, metric) && unknownValue,
        "text-right font-mono leading-4 break-keep [overflow-wrap:normal]")}>
        {display(p.usage, metric)}
      </strong>
      <span className="text-right font-mono text-secondary">{share(p.usage[metric], total)}</span>
    </div>)}
  </>;
}

function UsageExclusions({ data, hasChildren = false }: Pick<Props, "data"> & { hasChildren?: boolean }) {
  const { t } = useTranslation("workbench");
  const deleted = data.coverage?.includes("deleted_sources_excluded");
  const legacy = data.coverage?.includes("legacy_summary_only");
  const parent = !hasChildren && data.coverage?.includes("parent_scope_unknown");
  if (!deleted && !legacy && !parent) return null;
  return <div className="space-y-1 text-secondary">
    {legacy && <p className="text-amber">{t("usageLegacy")}</p>}
    {deleted && <p>{t("usageDeleted")}</p>}
    {parent && <p className="text-amber">{t("usageParentScope")}</p>}
  </div>;
}

export function EmptyUsage({ data }: Pick<Props, "data">) {
  const { t } = useTranslation("workbench");
  return <div className="space-y-3">
    <UsageExclusions data={data} />
    <p>{t("usageEmpty")}</p>
  </div>;
}

function SeparateChildren({ rows, metric }: { rows: readonly Attempt[]; metric: Metric }) {
  const { t } = useTranslation("workbench");
  const display = useUsageDisplay();
  return <section>
    <h3 className="text-section">{t("usageSeparateChildren")}</h3>
    <p className="mt-1 text-amber">{t(metric === "totalTokens" ? "usageSeparateTokens" : "usageSeparateCosts")}</p>
    <ul className="mt-2 space-y-2">
      {rows.map(row => <li key={row.attemptId} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2">
        <span className="font-mono font-medium">{row.instanceId}</span>
        <strong className="text-right font-mono leading-4 break-keep [overflow-wrap:normal]">
          {display(row.usage, metric)}
          {metric === "totalTokens" && <span className="font-sans font-normal"> token</span>}
        </strong>
        <span className="col-span-full text-secondary">
          {row.actualModel ?? t("usageUnknownModel")} · {t("usageAttemptId", { id: row.attemptId })}
        </span>
      </li>)}
    </ul>
  </section>;
}

function SessionCosts({ attempts }: { attempts: readonly Attempt[] }) {
  const { t } = useTranslation("workbench");
  const rows = attempts.filter(row => row.sessionCosts?.length);
  if (!rows.length) return null;
  return <details>
    <summary className="cursor-pointer rounded-sm py-1 font-medium">{t("usageSessionCosts")}</summary>
    {rows.map(row => <div key={row.attemptId} className="mt-2">
      <p className="font-medium">{row.instanceId} · {t("usageAttemptId", { id: row.attemptId })}</p>
      <ul className="mt-1 space-y-1 font-mono">
        {row.sessionCosts?.map((cost, i) => <li key={i} className="flex flex-wrap justify-between gap-x-2">
          <time dateTime={cost.at} className="text-secondary">{cost.at}</time>
          <span className="ml-auto font-medium whitespace-nowrap">{cost.currency} {cost.amount}</span>
        </li>)}
      </ul>
    </div>)}
  </details>;
}

export function UsageOverview({ data, metric, children }: PropsWithChildren<Props>) {
  const attempts = data.attempts ?? [];
  const separate = attempts.filter(row => row.issues.includes("parent_scope_unknown"));
  const hasSeparate = separate.length > 0;
  return <>
    <div className="space-y-3">
      <UsageHeadline data={data} metric={metric} showUnit={hasSeparate} />
      <UsageExclusions data={data} hasChildren={hasSeparate} />
      <UsageProviders data={data} metric={metric} />
    </div>
    <div className="min-w-0 space-y-4">
      {hasSeparate && <SeparateChildren rows={separate} metric={metric} />}
      {metric === "costUsd" && <SessionCosts attempts={attempts} />}
      {children}
    </div>
  </>;
}
