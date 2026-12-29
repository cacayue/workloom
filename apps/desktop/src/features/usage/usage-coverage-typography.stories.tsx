import type { Meta, StoryObj } from "@storybook/react-vite";
import { usageSummaryResponseSchema, type UsageSummaryResponse } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { EmptyUsage, UsageHeadline, UsageOverview, UsageProviders } from "./usage-coverage";
import { isolatedCoverage, summary } from "./usage-fixtures";
import { DailyChart } from "./usage-metrics";
import { type Metric, useUsageDisplay } from "./usage-values";

const widths = { "320px": 266.8, "400px": 342, "768px": 671.9, "1180px": 910 };
const scenes = ["全部提供方", "Antigravity", "长标识", "零值", "未计量", "无额外说明", "空数据"] as const;
type Scene = typeof scenes[number];

function sample(scene: Scene) {
  if (scene === "空数据" || scene === "无额外说明") {
    const data = summary(scene === "空数据" ? "empty" : "default",
      { range: "7d", scope: "global", instanceId: "" }, Date.parse("2026-12-27T02:00:00Z"));
    return scene === "空数据" ? usageSummaryResponseSchema.parse({ ...data, coverage: ["deleted_sources_excluded"] }) : data;
  }
  // Same attempt: the all-provider query isolates it, the provider-only query includes it.
  const single = scene === "Antigravity";
  const childTokens = scene === "零值" ? 0 : scene === "未计量" ? null : 30;
  return isolatedCoverage({ single, childTokens, long: scene === "长标识" });
}

type Props = { data: UsageSummaryResponse; metric: Metric; wide: boolean };

function Grid({ data, metric, wide, previous }: Props & { previous: boolean }) {
  const trend = <DailyChart data={data} metric={metric} />;
  return <div className={wide ? "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-5" : "grid grid-cols-1 gap-5"}>
    {previous ? <>
      <div className="space-y-3">
        <UsageHeadline data={data} metric={metric} />
        <UsageProviders data={data} metric={metric} />
      </div>
      {trend}
    </> : <UsageOverview data={data} metric={metric}>{trend}</UsageOverview>}
  </div>;
}

// The former layout interleaved session charges and child amounts above the aggregate.
function Previous({ data, metric, wide }: Props) {
  const { t } = useTranslation("workbench");
  const display = useUsageDisplay();
  const sessionCosts = metric === "costUsd" && data.attempts?.flatMap(row =>
    row.sessionCosts?.map(cost => ({ ...cost, attemptId: row.attemptId, instanceId: row.instanceId })) ?? []);
  const separate = data.attempts?.filter(row => row.issues.includes("parent_scope_unknown"));
  return <>
    {data.coverage?.includes("deleted_sources_excluded") && <p className="mb-3 text-secondary">{t("usageDeleted")}</p>}
    {data.coverage?.includes("legacy_summary_only") && <p className="mb-3 text-amber">{t("usageLegacy")}</p>}
    {data.coverage?.includes("parent_scope_unknown") && <p className="mb-3 text-amber">{t("usageParentScope")}</p>}
    <div className="space-y-5 tabular-nums">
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
      {data.totals.attemptCount ? <Grid previous data={data} metric={metric} wide={wide} /> : <p>{t("usageEmpty")}</p>}
    </div>
  </>;
}

function Comparison() {
  const { t } = useTranslation("workbench");
  const [size, setSize] = useState<keyof typeof widths>("320px");
  const [scene, setScene] = useState<Scene>("全部提供方");
  const [metric, setMetric] = useState<Metric>("totalTokens");
  const data = sample(scene);
  const wide = size === "1180px" || size === "768px";
  return <main className="min-h-screen bg-canvas px-2 py-5 text-primary sm:px-4">
    <header className="mx-auto mb-4 flex max-w-[840px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">用量统计说明</h1>
      <div className="w-36"><Select size="sm" aria-label="数据" value={scene} onValueChange={setScene}
        options={scenes.map(value => ({ value, label: value }))} /></div>
      <SegmentedControl size="sm" aria-label="指标" value={metric} onValueChange={setMetric}
        options={[{ label: "token", value: "totalTokens" }, { label: t("usageCost"), value: "costUsd" }]} />
      <SegmentedControl size="sm" aria-label="窗口宽度" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as (keyof typeof widths)[]).map(value => ({ value, label: value }))} />
    </header>
    <div className="flex flex-wrap items-start justify-center gap-4">
      {["优化前", "优化后"].map(version => <section key={version} aria-label={version} className="min-w-0 max-w-full">
        <h2 className="mb-2 text-ui">{version}</h2>
        <div className="overflow-x-auto">
          <div style={{ width: widths[size] + 32 }} className="rounded-xl bg-surface p-4 text-xs tabular-nums [overflow-wrap:anywhere]">
            {version === "优化前" ? <Previous data={data} metric={metric} wide={wide} />
              : data.totals.attemptCount ? <Grid previous={false} data={data} metric={metric} wide={wide} />
                : <EmptyUsage data={data} />}
          </div>
        </div>
      </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Usage Coverage Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
