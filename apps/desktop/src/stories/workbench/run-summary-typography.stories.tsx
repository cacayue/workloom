import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConversationInsightRun } from "@/features/thread/conversation-insight-run";
import { runDetailsPageSchema } from "@workloom/contracts";
import { projectRunReview } from "@/features/thread/run-review-model";
import { useConversationInsights } from "@/features/thread/use-conversation-insights";
import { insightFixtures } from "./conversation-insight-fixtures";
import "./run-summary-typography.story.css";

const fixture = insightFixtures("retry", "run-summary");
const projection = projectRunReview(fixture.snapshot);
const round = projection.rounds[0]!;
const execution = round.executions[0]!;
const samples = {
  历史会话: {
    question: "混排第四批验收：请直接逐字输出以下 Markdown，不要调用工具、读写文件或联网。保持中英文间没有空格，保留段落与反引号，不要包代码块。",
    reply: "已导出24张PNG图片，原始文件仍保存在Workloom项目中。Windows和macOS可以同时打开同一份设计稿，请检查全部128个图层是否同步完成。",
  },
  模拟短问答: { question: "最新的导出文件在哪里？", reply: "在项目的 exports 文件夹里，文件名是 Cover_v2.png。" },
  模拟失败: { question: "重新核对订单导出的日期边界，确认跨月订单没有重复计入。", reply: "" },
};

const owner = { threadId: fixture.snapshot.thread.id, projectId: fixture.snapshot.thread.projectId };
const readRun: typeof fixture.readRun = async query => runDetailsPageSchema.parse({
  mode: "replace", throughSeq: 100, cursor: query.id, hasMore: false, gaps: ["measurement_disabled"],
  firstToken: [], timings: [], clickToVisible: [],
  entries: [{ key: "continuity:12", fact: { run_id: query.id, marker_kind: "context_handoff", session_reused: 0 } }],
});

function Comparison() {
  const [width, setWidth] = useState(323);
  const [scene, setScene] = useState<keyof typeof samples>("历史会话");
  const reader = useConversationInsights(owner, fixture.read, String(fixture.snapshot.throughSeq), false);
  const { question, reply } = samples[scene];
  const start = new Date(2026, 11, 27, 7, 39, 26, 590);
  const run = scene === "模拟失败" ? execution.run : {
    ...execution.run, status: "succeeded" as const, result: {}, createdAt: start.toISOString(),
    startedAt: start.toISOString(), finishedAt: new Date(start.getTime() + 6960).toISOString(),
  };
  const current = { ...execution, run, reply, pending: [], activity: [], attempts: [] };
  return <main className="min-h-screen bg-canvas px-4 py-7 text-primary">
    <header className="mx-auto mb-8 flex max-w-[840px] flex-wrap items-center justify-between gap-2">
      <h1 className="text-heading">本次运行</h1>
      <div className="flex">{(Object.keys(samples) as (keyof typeof samples)[]).map(key =>
        <Button key={key} aria-pressed={scene === key} variant={scene === key ? "secondary" : "ghost"}
          onClick={() => { setScene(key); }}>{key}</Button>)}</div>
      <div className="flex">{[280, 323, 460].map(size =>
        <Button key={size} aria-pressed={width === size} variant={width === size ? "secondary" : "ghost"}
          onClick={() => setWidth(size)}>{size}px</Button>)}</div>
    </header>
    <div className="flex flex-wrap justify-center gap-10">
      {["优化前", "优化后"].map(label => <section key={label} aria-label={label} style={{ width }} className="min-w-0 max-w-full">
        <h2 className="mb-5 text-meta text-secondary">{label}</h2>
        <div data-run-summary={label}>
          <ConversationInsightRun key={scene} execution={current} title={question} model="GPT-6.3-Astra"
            reader={reader} owner={owner} disconnected={false} read={fixture.read} readRun={readRun}
            visible onRequest={() => false} />
        </div>
      </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Run Summary Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
