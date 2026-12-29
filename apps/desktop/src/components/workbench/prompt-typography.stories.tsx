import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CollapsibleUserBubble } from "@/features/thread/assistant-turn-footer";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { readingFontFamily } from "@/features/thread/reading-fonts";
import "./paper-scale.css";
import "./prompt-typography.story.css";

const recorded = `混排第四批验收：请直接逐字输出以下 Markdown，不要调用工具、读写文件或联网。保持中英文间没有空格，保留段落与反引号，不要包代码块。

已导出24张PNG图片，原始文件仍保存在Workloom项目中。Windows和macOS可以同时打开同一份设计稿，请检查全部128个图层是否同步完成。

## 如何在Workloom中确认版本

**核对文件名**，打开 \`Cover_v2.png\` 并检查版本。

混排核对结束。`;

const samples = {
  历史输入: recorded,
  模拟长段: "请整理本周的项目记录，先按更新时间核对文件名和版本号，再列出尚未确认的修改。保留最初的目录结构，不要移动或删除任何原始文件。请把需要我确认的项目放在开头，说明每项操作会影响哪些文档，以及应该怎样恢复。最后检查所有图片是否可以打开，把缺失的文件和对应路径单独列出来。",
  短句: "切换工作区后草稿不见了，怎么找回来？",
};

function Prompt({ text, candidate }: { text: string; candidate: boolean }) {
  return <article className="text-[13.5px]/[22px] [overflow-wrap:anywhere]"
    style={{ fontFamily: readingFontFamily }} data-prompt-preview={candidate ? "candidate" : "current"}>
    <CollapsibleUserBubble source={text}>
      <div className="space-y-2"><MessageMarkdown text={text} files={[]} threadId="prompt-preview" /></div>
    </CollapsibleUserBubble>
  </article>;
}

function Comparison() {
  const [width, setWidth] = useState(294);
  const [sample, setSample] = useState<keyof typeof samples>("历史输入");
  return <main className="paper-scale min-h-screen bg-canvas px-4 py-7 text-primary">
    <header className="mx-auto mb-8 flex max-w-[960px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">长输入折叠</h1>
      <div className="flex">{(Object.keys(samples) as (keyof typeof samples)[]).map(name =>
        <Button key={name} aria-pressed={sample === name} variant={sample === name ? "secondary" : "ghost"}
          onClick={() => setSample(name)}>{name}</Button>)}</div>
      <div className="flex">{[294, 420, 760].map(n =>
        <Button key={n} aria-pressed={width === n} variant={width === n ? "secondary" : "ghost"}
          onClick={() => setWidth(n)}>{n}px</Button>)}</div>
    </header>
    <div key={sample} className="flex flex-wrap justify-center gap-10">
      {["优化前", "优化后"].map(label => <section key={label} style={{ width }} className="min-w-0 max-w-full">
        <h2 className="mb-4 text-ui text-secondary">{label}</h2>
        <Prompt candidate={label === "优化后"} text={samples[sample]} />
      </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Prompt Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
