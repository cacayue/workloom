import type { Meta, StoryObj } from "@storybook/react-vite";
import { aggregateAttemptUsages, attemptUsageSchema, type UsageAggregate, type UsageSummaryResponse, usageSummaryResponseSchema } from "@workloom/contracts";
import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { UsageOverview } from "./usage-coverage";
import { UsageDetailTable } from "./usage-detail-table";
import { accounts, isolatedProviders, isolatedReadings, summary } from "./usage-fixtures";
import { DailyChart } from "./usage-metrics";
import { type UsageFilter, UsagePanelBody, UsageReadings, type UsageView } from "./usage-panel-body";
import { color, format, type Metric, share, unknownValue } from "./usage-values";
import "./usage-refresh-typography.story.css";

const widths = { "320px": 300.8, "360px": 338.4, "375px": 352.5, "400px": 376, "630px": 592.2, "768px": 721.9, "1180px": 960 };
type Size = keyof typeof widths;
const scenes = ["隔离实测", "计量为零", "全未计量", "缺少缓存", "混合费用", "大数与长名", "刷新失败", "首次失败", "加载中", "空数据"] as const;
type Scene = typeof scenes[number];
const date = "2026-12-25";
const now = Date.parse("2026-12-27T02:00:00Z");

function readings(scene: Scene, filter: UsageFilter, updated: boolean) {
  if (scene === "隔离实测" || scene === "首次失败" || scene === "空数据") return isolatedReadings(filter, scene === "空数据");
  if (scene === "大数与长名") return summary("long", filter, now);
  if (scene === "全未计量") return summary("unknown", filter, now);
  if (scene === "刷新失败") return updated || filter.instanceId ? isolatedReadings(filter) : isolatedReadings({ ...filter, instanceId: "codex" });
  if (filter.range === "24h") return summary("empty", filter, now);
  const zero = scene === "计量为零";
  const mixed = scene === "混合费用";
  const entries = (mixed ? [1, 2] : [zero ? 0 : 1]).map(n => ({
    attemptId: String(n), usage: attemptUsageSchema.parse({
      status: "known", updatedAt: date + "T09:00:00Z", cacheIncludedInInput: true,
      inputTokens: 150 * n, outputTokens: 50 * n, cachedReadTokens: scene === "缺少缓存" ? null : 60 * n,
      costUsd: zero ? 0 : n === 2 ? 0.37 : 1.24, costSource: n === 2 ? "estimated" : "reported",
    }),
  }));
  const totals = {
    ...aggregateAttemptUsages(entries), costUsd: mixed ? null : zero ? 0 : 1.24,
    reportedUsd: zero ? 0 : 1.24, estimatedUsd: mixed ? 0.37 : null,
  };
  const provider = accounts[0]!;
  const byProvider = [{ ...provider, usage: totals }];
  return usageSummaryResponseSchema.parse({
    totals, byProvider, byDay: [{ date, totals, byProvider }], byModel: [{ ...byProvider[0], model: "gpt-5.4" }],
    byRun: [], providerLimits: [],
  });
}

// Preserve the original totals and the legend that used to follow the four values.
function PreviousTotals({ usage, metric }: { usage: UsageAggregate; metric: Metric }) {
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

function PreviousMetrics({ data, metric }: { data: UsageSummaryResponse; metric: Metric }) {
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
    <PreviousTotals usage={data.totals} metric={metric} />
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

function Pair({ size, scene }: { size: Size; scene: Scene }) {
  const { t } = useTranslation("workbench");
  const history = scene === "隔离实测" || scene === "首次失败" || scene === "刷新失败" || scene === "空数据";
  const [filter, setFilter] = useState<UsageFilter>({ range: "7d", instanceId: "", scope: scene === "隔离实测" ? "thread" : "global" });
  const [view, setView] = useState<UsageView>(scene === "混合费用" ? "costUsd" : "totalTokens");
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(scene === "刷新失败" || scene === "首次失败");
  const [refreshing, setRefreshing] = useState(false);
  const pair = useRef<HTMLDivElement>(null);
  const loading = scene === "加载中";
  const data = loading || (failed && scene === "首次失败") ? undefined : readings(scene, filter, !failed);
  const providers = history ? isolatedProviders : scene === "全未计量" || scene === "大数与长名" ? accounts : accounts.slice(0, 1);
  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => { setFailed(false); setRefreshing(false); }, 480);
    return () => clearTimeout(timer);
  }, [refreshing]);

  // Compare the same scroll position. Both panes can still scroll back up to the summary.
  useLayoutEffect(() => {
    const panes = Array.from(pair.current?.querySelectorAll<HTMLElement>(".overflow-y-auto") ?? []);
    const first = panes[0];
    const total = first?.querySelector("section:has(dl)");
    if (!first || !total) return;
    // Font loading and chart measurements can move the section after the first paint.
    const observer = new ResizeObserver(() => {
      const offset = first.scrollTop + total.getBoundingClientRect().top - first.getBoundingClientRect().top - 16;
      // An animating selection indicator can temporarily inflate scrollHeight.
      const top = Math.min(offset, ...panes.map(body => {
        const style = getComputedStyle(body);
        const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
        return (body.firstElementChild?.clientHeight ?? 0) + padding - body.clientHeight;
      }));
      for (const body of panes) body.scrollTop = top;
    });
    for (const body of panes) if (body.firstElementChild) observer.observe(body.firstElementChild);
    return () => observer.disconnect();
  }, [size, view, filter, open, failed]);

  if (!open) return <Button onClick={() => setOpen(true)}>{t("usageTitle")}</Button>;
  const wide = size === "1180px" || size === "768px";
  return <div ref={pair} className="flex flex-wrap items-start justify-center gap-4">
    {["优化前", "优化后"].map(version =>
      <section key={version} aria-label={version} className="min-w-0 max-w-full">
        <h2 className="mb-2 text-ui">{version}</h2>
        <div className="overflow-x-auto">
          <div data-refresh-proof={wide ? "wide" : "compact"} style={{ width: widths[size], height: 550.4 }}
            className="flex flex-col overflow-hidden rounded-xl border border-strong bg-surface">
            <UsagePanelBody providers={providers} filter={filter} hasThread={history} view={view} onViewChange={setView}
              onFilter={value => { setFilter(value); setFailed(false); }} refresh={() => setRefreshing(true)} refreshing={refreshing || loading}
              close={<Button size="iconSm" aria-label={t("usageClose")} onClick={() => setOpen(false)}><X /></Button>}
              error={failed ? t(data ? "usageRefreshFail" : "usageFail") : undefined}>
              {version === "优化前" && view !== "limits" && data?.totals.attemptCount
                ? <PreviousMetrics data={data} metric={view} />
                : <UsageReadings data={data} view={view} failed={failed} />}
            </UsagePanelBody>
          </div>
        </div>
      </section>)}
  </div>;
}

function Comparison() {
  const [size, setSize] = useState<Size>("320px");
  const [scene, setScene] = useState<Scene>("隔离实测");
  return <main className="min-h-screen bg-canvas px-2 py-5 text-primary sm:px-4">
    <header className="mx-auto mb-4 flex max-w-[800px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">用量总计</h1>
      <div className="w-32"><Select size="sm" aria-label="状态" value={scene} onValueChange={setScene}
        options={scenes.map(value => ({ value, label: value }))} /></div>
      <div className="max-w-full overflow-x-auto"><SegmentedControl size="sm" aria-label="窗口宽度" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as Size[]).map(value => ({ value, label: value }))} /></div>
    </header>
    <p className="mx-auto mb-3 max-w-[800px] text-ui text-secondary">
      {scene === "隔离实测" ? "切换「全部会话」查看部分计量，或切到「费用」核对占比的含义。" : "模拟数据 · 两侧同步切换，便于对照。"}
    </p>
    <Pair key={scene} size={size} scene={scene} />
  </main>;
}

export default { title: "Design-Only/Usage Totals Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
