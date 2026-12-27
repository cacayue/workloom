import type { Meta, StoryObj } from "@storybook/react-vite";
import { aggregateAttemptUsages, attemptUsageSchema, usageSummaryResponseSchema } from "@workloom/contracts";
import { useState } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UsageMetrics } from "./usage-metrics";
import "./usage-typography.story.css";

const date = "2026-12-26";
const provider = { instanceId: "codex", driver: "codex", displayName: "Codex" };
const samples = { 历史记录: [null, null, null], 模拟零值: [0], 模拟缺项: [1, null, 2], 模拟混合费用: [1, 2] };
type Scene = keyof typeof samples;

function summary(scene: Scene) {
  const mixed = scene === "模拟混合费用";
  const zero = scene === "模拟零值";
  const entries = samples[scene].map((n, index) => ({
    attemptId: String(index),
    usage: n === null ? null : attemptUsageSchema.parse({
      status: "known", updatedAt: date + "T22:46:04Z", inputTokens: 12840 * n, cachedReadTokens: 6100 * n,
      cacheIncludedInInput: true, outputTokens: 320 * n,
      costSource: mixed && index === 1 ? "estimated" : zero || mixed ? "reported" : "unknown",
      costUsd: mixed ? (index === 1 ? 0.37 : 1.24) : zero ? 0 : null,
    }),
  }));
  const totals = {
    ...aggregateAttemptUsages(entries), costUsd: zero ? 0 : null,
    reportedUsd: mixed ? 1.24 : zero ? 0 : null, estimatedUsd: mixed ? 0.37 : null,
  };
  const byProvider = [{ ...provider, usage: totals }];
  return usageSummaryResponseSchema.parse({
    totals, byProvider, byDay: [{ date, totals, byProvider }], byRun: [], providerLimits: [],
    byModel: [{ ...provider, model: scene === "历史记录" ? "unknown" : "gpt-5.4-mini", usage: totals }],
  });
}

const widths = { "320px": 267, "400px": 342, "1180px": 910 };

function Comparison() {
  const [scene, setScene] = useState<Scene>("历史记录");
  const [size, setSize] = useState<keyof typeof widths>("400px");
  const [metric, setMetric] = useState<"totalTokens" | "costUsd">("totalTokens");
  const data = summary(scene);
  return <main className="min-h-screen bg-canvas px-2 py-6 text-primary sm:px-4">
    <header className="mx-auto mb-5 flex max-w-[910px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">用量</h1>
      <SegmentedControl size="sm" aria-label="数据" value={scene}
        options={(Object.keys(samples) as Scene[]).map(value => ({ value, label: value }))}
        onValueChange={value => { setScene(value); setMetric(value === "模拟混合费用" ? "costUsd" : "totalTokens"); }} />
      <SegmentedControl size="sm" aria-label="指标" value={metric} onValueChange={setMetric}
        options={[{ label: "token", value: "totalTokens" }, { label: "费用", value: "costUsd" }]} />
      <SegmentedControl size="sm" aria-label="窗口宽度" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as (keyof typeof widths)[]).map(value => ({ value, label: value }))} />
    </header>
    <div className="flex flex-wrap items-start justify-center gap-5">
      {["优化前", "优化后"].map(version => <section key={version} aria-label={version} className="max-w-full min-w-0">
        <h2 className="mb-2 text-ui">{version}</h2>
        <div className="overflow-x-auto">
          <div data-usage-proof={version} style={{ width: widths[size] + 32 }}
            className="rounded-xl bg-surface p-4 text-xs [overflow-wrap:anywhere]">
            <UsageMetrics data={data} metric={metric} />
          </div>
        </div>
      </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Usage Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
