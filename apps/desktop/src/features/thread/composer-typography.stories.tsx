import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TiptapComposer } from "./tiptap-composer";
import "./composer-typography.story.css";

const draft = "请核对 Workloom 的导出记录。\n保留 Cover_v2.png 和 24 张原图，确认总大小为 128 MB 后再归档。";
const widths = [324, 480, 760];

function Comparison() {
  const [width, setWidth] = useState(324);
  const [revision, reset] = useState(0);
  return <TooltipProvider>
    <main className="min-h-screen bg-canvas px-4 py-8 text-primary">
      <header className="mx-auto mb-8 flex max-w-[1100px] flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading">对话输入框</h1>
        <div className="flex flex-wrap gap-1">
          {widths.map(size => <Button key={size} aria-pressed={width === size}
            variant={width === size ? "secondary" : "ghost"} onClick={() => setWidth(size)}>{size}px</Button>)}
          <Button variant="ghost" onClick={() => reset(n => n + 1)}>恢复示例</Button>
        </div>
      </header>
      <div key={revision} className="mx-auto flex max-w-[1560px] flex-wrap justify-center gap-10">
        {["优化前", "优化后"].map(label =>
          <section key={label} aria-label={label} style={{ width }} className="max-w-full min-w-0" data-composer-type={label}>
            <h2 className="mb-5 text-ui font-medium">{label}</h2>
            {["", draft].map((text, index) =>
              <div key={index} className="mb-7">
                <h3 className="mb-2 text-meta text-secondary">{index ? "多行草稿" : "空白提示"}</h3>
                <TiptapComposer inputId={label + index} initialText={text} projectName="Typography"
                  fileState={{ status: "empty" }} primaryAction={<Button size="iconSm" disabled aria-label="仅预览">↑</Button>} />
              </div>)}
          </section>)}
      </div>
    </main>
  </TooltipProvider>;
}

export default { title: "Design-Only/Composer Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
