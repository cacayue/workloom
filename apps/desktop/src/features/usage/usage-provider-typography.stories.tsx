import type { Meta, StoryObj } from "@storybook/react-vite";
import { usageSummaryResponseSchema } from "@workloom/contracts";
import { useState } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { isolatedUsage, summary } from "./usage-fixtures";
import { UsageMetrics } from "./usage-metrics";
import "./usage-provider-typography.story.css";

// The dialog switches to two columns at 768px. Preserve subpixel widths: rounding can hide truncation.
const widths = { "320px": 266.8, "400px": 342, "768px": 260.75, "1180px": 356 };
const scenes = ["隔离费用", "隔离用量", "模拟多项", "模拟长名", "模拟混合"] as const;
type Scene = typeof scenes[number];

function sample(scene: Scene) {
  if (scene === "隔离费用" || scene === "隔离用量") return isolatedUsage(scene === "隔离费用");
  const data = summary(scene === "模拟长名" ? "long" : "default",
    { range: "90d", scope: "global", instanceId: "" }, Date.parse("2026-12-27T02:00:00Z"));
  if (scene !== "模拟混合") return data;
  const [codex, pi] = data.byProvider;
  const reportedUsd = codex!.usage.costUsd;
  const estimatedUsd = pi!.usage.costUsd;
  return usageSummaryResponseSchema.parse({
    ...data, totals: { ...data.totals, costUsd: null, reportedUsd, estimatedUsd },
    byProvider: [
      { ...codex, usage: { ...codex!.usage, reportedUsd, estimatedUsd: null, hasEstimatedCost: false, estimateBases: [] } },
      { ...pi, usage: { ...pi!.usage, reportedUsd: null, estimatedUsd } },
    ],
  });
}

function Comparison() {
  const [size, setSize] = useState<keyof typeof widths>("320px");
  const [scene, setScene] = useState<Scene>("隔离费用");
  const metric = scene === "隔离用量" ? "totalTokens" : "costUsd";
  const data = sample(scene);
  return <main className="min-h-screen bg-canvas px-2 py-6 text-primary sm:px-4">
    <header className="mx-auto mb-5 flex max-w-[880px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">提供方用量</h1>
      <SegmentedControl aria-label="数据" size="sm" value={scene} onValueChange={setScene} className="max-sm:[&_[role=radio]]:px-1"
        options={scenes.map(value => ({ value, label: value }))} />
      <SegmentedControl aria-label="窗口宽度" size="sm" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as (keyof typeof widths)[]).map(value => ({ value, label: value }))} />
    </header>
    <div className="flex flex-wrap items-start justify-center gap-5">
      {["优化前", "优化后"].map(version => <section key={version} aria-label={version} className="min-w-0 max-w-full">
        <h2 className="mb-2 text-ui">{version}</h2>
        <div className="overflow-x-auto">
          <div data-provider-proof={version} style={{ width: widths[size] + 32 }}
            className="rounded-xl bg-surface p-4 text-xs [overflow-wrap:anywhere]">
            <UsageMetrics data={data} metric={metric} />
          </div>
        </div>
      </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Usage Provider Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
