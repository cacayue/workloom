import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WorkbenchTopBar } from "./workbench-top-bar";
import "./topbar-typography.story.css";

const samples = [
  { project: null, title: "混排第四批验收：请直接逐字输出以下 Markdown，不要调用工具、读写文件或联网。保持中英文间没有空格，保留段落与反引号，不要包代码块。" },
  { project: "Typography", title: "排版验收" },
  { project: "华东门店运营中心", title: "核对十二月门店结算单：退款与优惠券分摊" },
];
const noop = () => {};

function Preview({ sample }: { sample: typeof samples[number] }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const { t } = useTranslation("workbench");
  return <div inert>
    <WorkbenchTopBar threadTitle threadKey="title-preview" title={sample.title}
      projectName={sample.project ?? t("noProject")} projectId={sample.project}
      sidebarOpen={false} toggleSidebar={noop} toggleSurface={noop}
      onLifecycleTarget={setTarget} onFocusTarget={noop} />
    {target && createPortal(<Button size="xs">{t("settle")}</Button>, target)}
  </div>;
}

function Comparison() {
  const [width, setWidth] = useState(400);
  return <TooltipProvider>
    <main className="min-h-screen bg-canvas px-3 py-7 text-primary">
      <div className="mx-auto mb-8 flex max-w-[840px] flex-wrap items-center justify-between gap-2">
        <h1 className="text-heading">会话标题栏</h1>
        <div className="flex gap-1">{[400, 550, 900].map(value =>
          <Button key={value} aria-pressed={value === width} variant={value === width ? "secondary" : "ghost"}
            onClick={() => setWidth(value)}>{value}px</Button>)}</div>
      </div>
      {samples.map((sample, index) => <section key={sample.title} className="mx-auto mb-9" style={{ maxWidth: width === 400 ? 752 : width - 44 }}>
        <h2 className="mb-3 text-ui font-medium">{["历史会话 · 长标题", "项目会话 · 短标题", "模拟 · 长项目名与长标题"][index]}</h2>
        <div className="flex flex-wrap justify-between gap-4">
          {["优化前", "优化后"].map(label => <div key={label} className="min-w-0 max-w-full" style={{ width: width - 44 }} data-title-bar={label}>
            <h3 className="mb-1.5 text-meta text-secondary">{label}</h3>
            <Preview sample={sample} />
          </div>)}
        </div>
      </section>)}
    </main>
  </TooltipProvider>;
}

export default { title: "Design-Only/Topbar Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
