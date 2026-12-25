import type { UsageRange, UsageSummaryResponse } from "@workloom/contracts";
import { RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { UsageMetrics } from "./usage-metrics";

function AccountLimits({ data }: { data: UsageSummaryResponse }) {
  const { t, i18n } = useTranslation("workbench");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  function countdown(date: string) {
    const minutes = Math.ceil((Date.parse(date) - now) / 60000);
    if (!(minutes > 0)) return t("usageDue");
    const unit = (value: number, name: string) => new Intl.NumberFormat(i18n.language, {
      style: "unit", unit: name, unitDisplay: "short",
    }).format(value);
    return minutes >= 1440 ? unit(Math.floor(minutes / 1440), "day") + " " + unit(Math.floor(minutes / 60) % 24, "hour")
      : unit(Math.floor(minutes / 60), "hour") + " " + unit(minutes % 60, "minute");
  }
  return <div className="space-y-6">
    {data.providerLimits.map(({ instanceId, driver, displayName, usageLimits: limits }) =>
      <section key={instanceId} className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><ProviderGlyph driver={driver} className="size-5 shrink-0" />{displayName}</h3>
        {limits?.zeroSpendCap || limits?.unavailable || !limits?.windows.length
          ? <p className="rounded-lg border border-hairline p-4 text-secondary">{t(limits?.zeroSpendCap ? "usageCap" :
            limits?.unavailable?.reason === "unsupported" ? "usageUnsupported" :
            limits?.unavailable?.reason === "probeFailed" ? "usageProbe" : "usageUnavailable")}</p>
          : limits.windows.map(window => {
            const left = Math.max(0, Math.round(100 - window.usedPercent));
            return <div key={window.id} className="grid items-center gap-3 rounded-lg border border-hairline p-4 md:grid-cols-[180px_1fr]">
              <div><div className="text-secondary">{window.label}</div>
                <strong className={"text-2xl " + (left <= 20 ? "text-amber" : "")}>{left}%</strong> {t("usageLeft")}
                <span className="sr-only">{t("usageUsed", { amount: window.usedPercent })}</span>
              </div>
              <div className="relative flex h-7 items-center justify-end overflow-hidden rounded-md bg-subtle pr-1"
                style={{ backgroundImage: "repeating-linear-gradient(120deg,transparent 0 5px,var(--border-hairline) 5px 7px)" }}>
                <span className={"absolute inset-y-0 left-0 rounded-md " + (left <= 20 ? "bg-amber" : "bg-sage")} style={{ width: left + "%" }} />
                {window.resetsAt && <time dateTime={window.resetsAt} title={t("usageReset", { time: new Date(window.resetsAt).toLocaleString(i18n.language) })}
                  className="relative flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-meta"><RefreshCw className="size-3" />{countdown(window.resetsAt)}</time>}
              </div>
            </div>;
          })}
      </section>)}
  </div>;
}

export interface UsageFilter {
  range: UsageRange;
  instanceId: string;
  scope: "global" | "thread";
}
export function UsagePanel({ open, onOpenChange, data, providers, filter, onFilter, hasThread, failed, refresh, refreshing, initialView = "totalTokens" }: {
  open: boolean; onOpenChange: (open: boolean) => void; data: UsageSummaryResponse | undefined;
  providers: readonly { instanceId: string; displayName: string }[];
  filter: UsageFilter; onFilter: (filter: UsageFilter) => void; hasThread: boolean;
  failed: boolean; refresh: () => void; refreshing: boolean; initialView?: "costUsd" | "totalTokens" | "limits";
}) {
  const { t } = useTranslation("workbench");
  const [view, setView] = useState(initialView);
  return <Dialog open={open} onOpenChange={onOpenChange} title={t("usageTitle")} size="xl" chrome="settings">
    <header className="flex flex-wrap items-center gap-2 border-b border-hairline px-3 py-3 md:px-5">
      <span aria-hidden="true" className="mr-1 text-sm font-semibold">{t("usageTitle")}</span>
      <div className="w-32"><Select size="sm" aria-label={t("usageAll")} value={filter.instanceId}
        onValueChange={instanceId => onFilter({ ...filter, instanceId })}
        options={[{ value: "", label: t("usageAll") }, ...providers.map(p => ({ value: p.instanceId, label: p.displayName }))]} /></div>
      {hasThread && view !== "limits" && <div className="w-24"><Select size="sm" aria-label={t("usageGlobal")} value={filter.scope}
        onValueChange={scope => onFilter({ ...filter, scope })}
        options={[{ value: "global", label: t("usageGlobal") }, { value: "thread", label: t("usageThread") }]} /></div>}
      <div className="order-last flex flex-wrap items-center gap-2 md:order-none md:ml-auto">
        {view !== "limits" && <SegmentedControl size="sm" aria-label={t("usageRange")} value={filter.range}
          onValueChange={range => onFilter({ ...filter, range })} options={([ "24h", "7d", "30d", "90d" ] as const)
            .map(value => ({ value, label: value === "24h" ? t("usageHours") : t("usageDays", { n: parseInt(value, 10) }) }))} />}
        <SegmentedControl size="sm" aria-label={t("usageTitle")} value={view} onValueChange={setView}
          options={[{ value: "costUsd", label: t("usageCost") }, { value: "totalTokens", label: "token" }, { value: "limits", label: t("usageLimits") }]} />
      </div>
      <Button className="max-md:ml-auto" size="iconSm" aria-label={t("usageRefresh")} disabled={refreshing} onClick={refresh}>
        <RefreshCw className={refreshing ? "motion-safe:animate-spin" : ""} /></Button>
      <DialogClose render={<Button size="iconSm" aria-label={t("usageClose")}><X /></Button>} />
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto p-4 text-xs [overflow-wrap:anywhere] md:p-6">
      {failed && <div role="alert" className="mb-3 flex items-center justify-between text-danger">
        {t(data ? "usageRefreshFail" : "usageFail")}
        <Button variant="outline" disabled={refreshing} onClick={refresh}>{t("usageRetry")}</Button>
      </div>}
      {view !== "limits" && data?.coverage?.includes("deleted_sources_excluded") && <p className="mb-3 text-secondary">{t("usageDeleted")}</p>}
      {view !== "limits" && data?.coverage?.includes("legacy_summary_only") && <p className="mb-3 text-amber">{t("usageLegacy")}</p>}
      {view !== "limits" && data?.coverage?.includes("parent_scope_unknown") && <p className="mb-3 text-amber">{t("usageParentScope")}</p>}
      {data ? view === "limits" ? data.providerLimits.length ? <AccountLimits data={data} /> : <p>{t("usageUnavailable")}</p>
        : data.totals.attemptCount ? <UsageMetrics data={data} metric={view} /> : <p>{t("usageEmpty")}</p>
        : !failed && <DelayedFeedback><output>{t("usageLoading")}</output></DelayedFeedback>}
    </div>
  </Dialog>;
}
