import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { errorEnvelopeSchema } from "@workloom/contracts";
import { boardFixture } from "./working-board-fixtures";
import { useEffect, useState } from "react";
import { userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StoryDelegationParent } from "@/stories/workbench/story-delegation-parent";
import { STORY_AGENTS, STORY_FILES, STORY_PROJECTS, STORY_PROVIDERS } from "./execution-presets-fixtures";
import { FloatingJobs } from "./floating-jobs";
import { BackgroundJobs } from "./background-jobs";
import { jobListSchema as jobList } from "@workloom/contracts";

type Scene = "ready" | "empty" | "loading" | "error" | "long" | "unknown" | "deleted" | "offline";

function Transport({ scene = "ready", floating = false }: { floating?: boolean; scene?: Scene }) {
  const [fixture] = useState(() => floating ? boardFixture(false, "long") : null);
  const [view, setView] = useState<Awaited<ReturnType<NonNullable<typeof fixture>["read"]>> | "loading">("loading");
  useEffect(() => { if (fixture) void fixture.read(0).then(setView); }, [fixture]);
  const owner = fixture?.parentThreadId ?? "settings";
  const Surface = floating ? FloatingJobs : BackgroundJobs;
  const [client] = useState(() => new QueryClient());
  const [offline, setOffline] = useState(scene === "offline");
  const [failed, setFailed] = useState(scene === "error");
  const [jobs, setJobs] = useState(() => jobList.parse(scene === "empty" ? [] : [
    { id: "story", name: "Storybook", runId: "review", threadId: owner, tree: floating ? "orders" : "settings", status: "ready", preview: "localhost:6117", log: floating ? "18:16  GET /orders/export HTTP/1.1 200\n".repeat(100) : "18:15  Storybook ready\n18:16  settings-notifications · 200" },
    { id: "build", name: scene === "long" ? "桌面端构建 · 多工作树并行开发中的订单管理页面与通知偏好兼容性验证" : "桌面端构建", runId: "review", threadId: owner, tree: floating ? "orders" : "settings", status: "running", preview: null, log: "18:17  pnpm build\n18:18  正在打包桌面资源…" },
    { id: "api", reason: "端口 4300 被占用", name: "预览 API", runId: "review", threadId: owner, tree: floating ? "orders" : "settings", status: scene === "unknown" ? "unknown" : "failed", preview: null, log: scene === "unknown" ? "连接已断开" : "18:16  端口 4300 已被占用。\n请释放端口后重试。" },
    ...(floating ? [{ id: "assets", name: "静态资源检查", runId: "review", threadId: owner, tree: "orders", status: "completed", preview: null, log: "18:15  资源检查完成" }] : []),
    { id: "vite", name: "Vite 开发服务", runId: "review", threadId: "orders", tree: "feature/order-export", status: "running", preview: null, log: "18:12  Vite ready on localhost:5173" },
  ]));
  return <QueryClientProvider client={client}><TooltipProvider>
    <Surface title={floating ? "订单导出 · 文件命名" : "设置页 · 设计评审"}
      {...(fixture && { ...fixture.participants(view), conversations: fixture.conversations, results: fixture.results, board: { parentThreadId: owner, view, retry: () => void fixture.read(1).then(setView),
        readSource: (source: Parameters<typeof fixture.readSource>[0]) => fixture.readSource(source, 0) } })} fullViewport showHeader project={STORY_PROJECTS[0]} providers={STORY_PROVIDERS}
      threadId={owner} jobs={failed ? "error" : scene === "loading" ? "loading" : jobs} refresh={() => setFailed(false)}
      deleted={scene === "deleted"}
      snapshots={scene === "deleted" ? [] : [{ id: "review", runId: "review", name: "评审快照 · 18:15", createdAt: "2026-12-29T10:15:00Z", url: "" }]}
      snapshot={floating ? <article>订单导出 · 上海店_2026-12-16.csv</article> : <article><h3>通知偏好</h3><p>任务完成时通知我</p></article>}
      live={floating ? <article>订单导出 · 纽约店_2026-12-15.csv</article> : <article><h3>通知偏好</h3><p>任务完成或失败时通知我</p></article>}
      execute={async (threadId, id, action) => {
        if (!jobs.some(job => job.threadId === threadId && job.id === id)) throw new Error("任务不属于当前对话");
        await new Promise(resolve => window.setTimeout(resolve, 500));
        if (offline) {
          setOffline(false);
          throw errorEnvelopeSchema.parse({ error: { message: "Connection lost" } });
        }
        setJobs(previous => jobList.parse(previous.map(job => job.threadId !== threadId || job.id !== id ? job : {
          ...job, status: action === "stop" ? "stopped" : job.preview ? "ready" : "running",
          log: action === "stop" ? job.log + "\n已停止进程树" : "新实例已启动",
        })));
      }}
      renderConversation={(content, dock, onInspect) => <StoryDelegationParent
        project={STORY_PROJECTS[0]} providers={STORY_PROVIDERS} model={STORY_AGENTS[0]!.selection}
        tasks={[]} events={[]} results={{}} cancellingIds={new Set()} requests={[]} agents={STORY_AGENTS}
        fileState={{ status: "ready", items: STORY_FILES }} content={<>
          <div className="ml-auto w-fit max-w-full rounded-xl bg-elevated px-4 py-2">{floating ? "按门店当地日期命名导出文件，启动预览并保留这一版。" : "启动设置页预览，并保留这一版供评审。"}</div>
          <p>{floating ? "订单导出 · 文件名预览" : "设置页 · 通知偏好"}</p>{content(owner, "review")}
        </>} dock={dock} onInspect={onInspect} />}
    />
  </TooltipProvider></QueryClientProvider>;
}

const meta = { title: "Design-Only/BackgroundJobs", component: Transport, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Transport>;
export default meta;
type Story = StoryObj<typeof meta>;
const open: Story["play"] = async ({ canvasElement }) => {
  await userEvent.click(await within(canvasElement).findByText(/^(查看任务|View tasks)$/));
};
export const Default: Story = {};
export const Tasks: Story = { play: open };
export const Loading: Story = { args: { scene: "loading" }, play: open };
export const Empty: Story = { args: { scene: "empty" }, play: open };
export const Retry: Story = { args: { scene: "error" }, play: open };
export const LongName: Story = { args: { scene: "long" }, play: open };
export const Unknown: Story = { args: { scene: "unknown" }, play: open };
export const Deleted: Story = { args: { scene: "deleted" } };
export const Interrupted: Story = { args: { scene: "offline" }, play: open };

export const Floating: Story = { args: { floating: true } };
