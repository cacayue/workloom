import type { Meta, StoryObj } from "@storybook/react-vite";
import { conversationInsightsPageSchema } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { InsightDetailRow, InsightDetailScope } from "@/features/thread/insight-detail-popover";
import { sessionHistory } from "@/features/thread/session-insight-series";
import { SessionInsightTrend } from "@/features/thread/session-insight-trend";
import { provider } from "./story-data";

function history(readings: number[], capacity = 258400, precision: "reported" | "estimated" = "reported") {
  const end = new Date(2026, 11, 27, 7, 39, 33).getTime();
  const entries = readings.map((used, index) => ({
    seq: index + 1,
    sample: {
      kind: "window", scope: "session", unit: "token", precision,
      basis: precision === "estimated" ? "codex_compaction_estimate" : "codex_active",
      provider: "codex", model: "GPT-6.3-Astra", version: provider.version, generation: "observation",
      at: new Date(end - (readings.length - index - 1) * 60000).toISOString(), sourceSeq: index + 1, used, capacity,
    },
  })).reverse();
  return sessionHistory([conversationInsightsPageSchema.parse({
    entries, latestWindow: entries[0], latestAttempt: null, nextBefore: null, gaps: [],
  })]);
}

const scenes = {
  历史观测: history([21657]),
  模拟趋势: history([5160, 9870, 13400, 16610, 17632, 21657]),
  模拟大数值: history([984201], 1048576, "estimated"),
};

function Trend({ series }: { series: ReturnType<typeof history> }) {
  const { t } = useTranslation("workbench");
  return <InsightDetailScope>
    <SessionInsightTrend {...series} renderSelection={(selection, label) => {
      const detail = {
        title: t("reviewSelectedObservation"),
        content: <><p>{label}</p><p className="text-meta text-secondary">{t("reviewSessionNoRun")}</p></>,
      };
      return <div className="space-y-4">
        {["优化前", "优化后"].map(version => <section key={version} aria-label={version} className="relative">
          <h4 className="text-meta text-secondary sm:absolute sm:top-2 sm:right-full sm:mr-5 sm:whitespace-nowrap">{version}</h4>
          <InsightDetailRow id="observation" detail={detail}>
            {version === "优化前" ?
              <span data-session-selection="" className="block text-meta text-secondary [overflow-wrap:anywhere]">{label}</span>
              : selection}
          </InsightDetailRow>
        </section>)}
      </div>;
    }} />
  </InsightDetailScope>;
}

function Comparison() {
  const [width, setWidth] = useState(323);
  const [scene, setScene] = useState<keyof typeof scenes>("历史观测");
  return <main className="min-h-screen bg-surface px-4 py-7 text-primary">
    <header className="mx-auto mb-8 flex max-w-[640px] flex-wrap items-center justify-between gap-2">
      <h1 className="text-heading">上下文窗口</h1>
      <div className="flex">{(Object.keys(scenes) as (keyof typeof scenes)[]).map(key =>
        <Button key={key} aria-pressed={scene === key} variant={scene === key ? "secondary" : "ghost"}
          onClick={() => setScene(key)}>{key}</Button>)}</div>
      <div className="flex">{[280, 323, 367].map(size =>
        <Button key={size} aria-pressed={width === size} variant={width === size ? "secondary" : "ghost"}
          onClick={() => setWidth(size)}>{size}px</Button>)}</div>
    </header>
    <div style={{ width }} className="mx-auto max-w-full">
      <h2 className="sr-only">{scene}</h2>
      <Trend key={scene} series={scenes[scene]} />
    </div>
  </main>;
}

export default { title: "Design-Only/Observation Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
