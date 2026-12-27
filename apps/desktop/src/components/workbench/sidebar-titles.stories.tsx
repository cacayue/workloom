import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { row } from "@/stories/workbench/story-data";
import { SidebarThreadItem } from "./sidebar-thread-item";
import "./sidebar-titles.story.css";

const groups = [
  { name: "Typography", titles: ["排版验收"] },
  { name: "无项目", titles: [
    "混排第四批验收：请直接逐字输出以下 Markdown，不要调用工具、读写文件或联网。保持中英文间没有空格，保留段落与反引号，不要包代码块。",
    "排版验收：仅直接输出一篇约 300 字的中文短文，主题是如何整理旅行照片，不调用工具、不读取或写入文件。开头一段摘要，接着两个 Markdown 二级标题（##",
  ] },
  { name: "模拟 · 相似标题", titles: [
    "核对十二月门店结算单：退款与优惠券分摊",
    "核对十二月门店结算单：跨月订单入账时间",
    "补充发票备注",
  ] },
];

function Comparison() {
  const [width, setWidth] = useState(228);
  const [now] = useState(Date.now);
  const [selected, select] = useState("");
  const [notice, setNotice] = useState("");
  return <main className="min-h-screen bg-canvas px-4 py-7 text-primary">
    <header className="mx-auto mb-7 flex max-w-[720px] flex-wrap items-center justify-between gap-2">
      <h1 className="text-heading">侧栏会话标题</h1>
      <div className="flex gap-1">{[228, 280, 340].map(size =>
        <Button key={size} variant={size === width ? "secondary" : "ghost"} aria-pressed={size === width}
          onClick={() => setWidth(size)}>{size}px</Button>)}</div>
    </header>
    <div className="flex flex-wrap justify-center gap-9">
      {["优化前", "优化后"].map(label => <section key={label} aria-label={label} style={{ width }} className="max-w-full">
        <h2 className="mb-3 px-3 text-ui text-secondary">{label}</h2>
        <div data-title-sample={label} className="rounded-xl bg-subtle leading-[18px] py-4 pl-4 pr-[9px]">
          {groups.map(({ name, titles }, group) => <div key={name} className="mb-4 last:mb-0">
            <h3 className="mb-1 flex items-center justify-between px-2 text-[13px] font-semibold">{name}
              <span className="text-micro font-normal text-muted">{titles.length}</span></h3>
            {titles.map((title, i) => {
              const id = group + "-" + i;
              const thread = { ...row, id, title, projectId: group === 1 ? null : row.projectId,
                worktreeId: null, updatedAt: new Date(now - (group === 0 ? 2 : i + 1) * 3600000).toISOString() };
              return <SidebarThreadItem key={id} row={{ thread, state: "idle", branch: null, path: null, model: null, completed: true }}
                projectLabel={name} project={undefined} active={selected === id} pinned={false} quickActions
                onOpen={() => { select(id); setNotice(title); }}
                onAction={() => setNotice("仅预览排版，不更改会话。")} />;
            })}
          </div>)}
        </div>
      </section>)}
    </div>
    <output className="block mx-auto mt-5 max-w-[560px] text-ui text-secondary">{notice}</output>
  </main>;
}

export default { title: "Design-Only/Sidebar Titles", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
