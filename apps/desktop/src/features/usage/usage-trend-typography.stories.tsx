import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { isolatedUsage, summary } from "./usage-fixtures";
import { DailyChart } from "./usage-metrics";
import { color } from "./usage-values";

const widths = { "320px": 267, "400px": 342, "1180px": 534 };
const samples = { 隔离样本: null, "模拟 7 天": "7d", "模拟 30 天": "30d", "模拟 90 天": "90d" } as const;
const now = Date.parse("2026-12-27T02:00:00Z");

// Freeze the former 500 × 186 viewport and its greedy tick selection for comparison.
function fixedTrend(dates: string[]) {
  const first = Date.parse(dates[0] ?? "");
  const span = Date.parse(dates.at(-1) ?? "") - first;
  const x = (date: string) => 82 + (span ? (Date.parse(date) - first) / span : 0.5) * 392;
  const labels: string[] = [];
  for (const date of dates) {
    const last = labels.at(-1);
    if (!last || x(date) - x(last) >= 58) labels.push(date);
  }
  return { width: 500, height: 186, left: 82, labels };
}

function Comparison() {
  const [size, setSize] = useState<keyof typeof widths>("320px");
  const [scene, setScene] = useState<keyof typeof samples>("隔离样本");
  const [metric, setMetric] = useState<"totalTokens" | "costUsd">("totalTokens");
  const range = samples[scene];
  const data = range ? summary("default", { range, scope: "global", instanceId: "" }, now) : isolatedUsage(metric === "costUsd");
  const versions = [{ label: "优化前", layout: fixedTrend(data.byDay.map(day => day.date)) }, { label: "优化后" }];
  return <main className="min-h-screen bg-canvas px-2 py-6 text-primary sm:px-4">
    <header className="mx-auto mb-5 flex max-w-[920px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">用量趋势</h1>
      <SegmentedControl aria-label="数据" size="sm" value={scene} onValueChange={setScene}
        options={(Object.keys(samples) as (keyof typeof samples)[]).map(value => ({ value, label: value }))} />
      <SegmentedControl aria-label="指标" size="sm" value={metric} onValueChange={setMetric}
        options={[{ label: "token", value: "totalTokens" }, { label: "费用", value: "costUsd" }]} />
      <SegmentedControl aria-label="窗口宽度" size="sm" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as (keyof typeof widths)[]).map(value => ({ value, label: value }))} />
    </header>
    <div className="flex flex-wrap items-start justify-center gap-5">
      {versions.map(({ label, ...chart }) =>
        <section key={label} aria-label={label} className="min-w-0 max-w-full">
          <h2 className="mb-2 text-ui">{label}</h2>
          <div className="overflow-x-auto">
            <div style={{ width: widths[size] + 32 }} className="rounded-xl bg-surface p-4 text-xs tabular-nums">
              <DailyChart data={data} metric={metric} {...chart} />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-meta text-secondary">
                {data.byProvider.map((p, i) => p.usage[metric] !== null && <span key={p.instanceId} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ backgroundColor: color(i) }} />{p.displayName}
                </span>)}
              </div>
            </div>
          </div>
        </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Usage Trend Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
