import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UsageDetailTable } from "./usage-detail-table";
import { isolatedUsage, summary } from "./usage-fixtures";
import { type DetailTableProps, type Metric, useUsageRows } from "./usage-values";

// Freeze the five-column layout; both tables receive the same ordered readings.
function PreviousTable(props: DetailTableProps) {
  const { t } = useTranslation("workbench");
  const { detail } = props;
  const rows = useUsageRows(props);
  return <table className="w-full text-right">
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
        {row.percentage !== "—" && <span className="mt-1 block h-1 rounded-full bg-sage" style={{ width: row.percentage }} />}
      </th>
      <td className="[overflow-wrap:normal]">{row.costUsd}</td>
      <td className="pl-1.5 whitespace-nowrap text-secondary">{row.percentage}</td>
      <td className="pl-1.5 whitespace-nowrap">{row.totalTokens}</td>
    </tr>)}</tbody>
  </table>;
}

const widths = { "320px": 266.8, "400px": 342, "1180px": 910 };
const scenes = ["隔离用量", "隔离费用", "模拟多项", "模拟长名"] as const;
type Scene = typeof scenes[number];

function sample(scene: Scene) {
  if (scene === "隔离用量" || scene === "隔离费用") return isolatedUsage(scene === "隔离费用");
  return summary(scene === "模拟长名" ? "long" : "default",
    { range: "90d", scope: "global", instanceId: "" }, Date.parse("2026-12-27T02:00:00Z"));
}

function Comparison() {
  const { t } = useTranslation("workbench");
  const [size, setSize] = useState<keyof typeof widths>("320px");
  const [scene, setScene] = useState<Scene>("隔离用量");
  const [metric, setMetric] = useState<Metric>("totalTokens");
  const [detail, setDetail] = useState<DetailTableProps["detail"]>("model");
  const data = sample(scene);
  return <main className="min-h-screen bg-canvas px-2 py-6 text-primary sm:px-4">
    <header className="mx-auto mb-5 flex max-w-[880px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">用量明细</h1>
      <SegmentedControl aria-label="数据" size="sm" value={scene} options={scenes.map(value => ({ value, label: value }))}
        onValueChange={value => { setScene(value); setMetric(value === "隔离用量" ? "totalTokens" : "costUsd"); }} />
      <SegmentedControl aria-label="指标" size="sm" value={metric} onValueChange={setMetric}
        options={[{ label: t("usageCost"), value: "costUsd" }, { label: "token", value: "totalTokens" }]} />
      <SegmentedControl aria-label="窗口宽度" size="sm" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as (keyof typeof widths)[]).map(value => ({ value, label: value }))} />
    </header>
    <div className="flex flex-wrap items-start justify-center gap-5">
      {(["优化前", "优化后"] as const).map(version => {
        const Table = version === "优化前" ? PreviousTable : UsageDetailTable;
        return <section key={version} aria-label={version} className="min-w-0 max-w-full">
          <h2 className="mb-2 text-ui">{version}</h2>
          <div className="overflow-x-auto">
            <div style={{ width: widths[size] + 32 }} className="space-y-2 rounded-xl bg-surface p-4 text-xs tabular-nums [overflow-wrap:anywhere]">
              <div className="flex items-center justify-between">
                <h3 className="text-section">{t("usageDetails")}</h3>
                <SegmentedControl size="sm" aria-label={t("usageDetails")} value={detail} onValueChange={setDetail}
                  options={[{ value: "model", label: t("usageModel") }, { value: "day", label: t("usageDay") }]} />
              </div>
              <Table data={data} metric={metric} detail={detail} />
            </div>
          </div>
        </section>;
      })}
    </div>
  </main>;
}

export default { title: "Design-Only/Usage Detail Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
