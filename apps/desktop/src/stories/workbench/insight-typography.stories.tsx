import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConversationInsightOverview } from "@/features/thread/conversation-insight-overview";
import { InsightDetailScope } from "@/features/thread/insight-detail-popover";
import { projectRunReview } from "@/features/thread/run-review-model";
import { useConversationInsights } from "@/features/thread/use-conversation-insights";
import { insightFixtures } from "./conversation-insight-fixtures";
import "./insight-typography.story.css";

const fixture = insightFixtures("retry", "insight-type");
const projection = projectRunReview(fixture.snapshot);
const round = projection.rounds[0]!;
const execution = round.executions[0]!;
const samples = {
  历史会话: {
    question: "混排第四批验收：请直接逐字输出以下 Markdown，不要调用工具、读写文件或联网。保持中英文间没有空格，保留段落与反引号，不要包代码块。",
    reply: "已导出24张PNG图片，原始文件仍保存在Workloom项目中。Windows和macOS可以同时打开同一份设计稿，请检查全部128个图层是否同步完成。",
  },
  模拟短问答: { question: "最新的导出文件在哪里？", reply: "在项目的 exports 文件夹里，文件名是 Cover_v2.png。" },
  模拟重试: { question: "重新核对订单导出的日期边界，确认跨月订单没有重复计入。", reply: "已核对 12 月 31 日至 1 月 1 日的订单，未发现重复记录。" },
};

function Comparison() {
  const [width, setWidth] = useState(323);
  const [scene, setScene] = useState<keyof typeof samples>("历史会话");
  const [detail, setDetail] = useState(false);
  const reader = useConversationInsights({ threadId: fixture.snapshot.thread.id, projectId: fixture.snapshot.thread.projectId },
    fixture.read, String(fixture.snapshot.throughSeq), false);
  const { question, reply } = samples[scene];
  const run = { ...execution.run, status: "succeeded" as const, result: {},
    startedAt: "2026-12-27T07:39:26.590", finishedAt: "2026-12-27T07:39:33.550" };
  const current = { ...execution, run, reply, pending: [] };
  const executions = scene === "模拟重试" ? [execution, current] : [current];
  const progress = { ...projection, rounds: [{ ...round, question, executions }] };
  return <main className="min-h-screen bg-canvas px-4 py-7 text-primary">
    <header className="mx-auto mb-8 flex max-w-[840px] flex-wrap items-center justify-between gap-2">
      <h1 className="text-heading">对话洞察</h1>
      <div className="flex">{(Object.keys(samples) as (keyof typeof samples)[]).map(key =>
        <Button key={key} aria-pressed={scene === key} variant={scene === key ? "secondary" : "ghost"}
          onClick={() => { setScene(key); setDetail(false); }}>{key}</Button>)}</div>
      <div className="flex">{[280, 323, 460].map(size =>
        <Button key={size} aria-pressed={width === size} variant={width === size ? "secondary" : "ghost"}
          onClick={() => setWidth(size)}>{size}px</Button>)}</div>
    </header>
    <div className="flex flex-wrap justify-center gap-10">
      {["优化前", "优化后"].map(label => <section key={label} aria-label={label} style={{ width }} className="min-w-0 max-w-full">
        <h2 className="mb-5 text-meta text-secondary">{label}</h2>
        <div data-insight-type={label}>
          <InsightDetailScope>
            <ConversationInsightOverview reader={reader} projection={progress} progress={progress}
              disconnected={false} choose={() => setDetail(!detail)} />
          </InsightDetailScope>
        </div>
      </section>)}
    </div>
    {detail && <section className="mx-auto mt-6 max-w-[680px]">
      <h2 className="mb-2 text-section">完整回复样例</h2><p>{reply}</p>
    </section>}
  </main>;
}

export default { title: "Design-Only/Insight Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
