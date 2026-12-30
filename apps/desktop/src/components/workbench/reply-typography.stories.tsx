import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ThreadToolCall } from "@workloom/contracts";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CollapsibleUserBubble } from "@/features/thread/assistant-turn-footer";
import { MessageMarkdown, renderMessage } from "@/features/thread/message-markdown";
import { readingFontFamily } from "@/features/thread/reading-fonts";
import { ToolTimeline } from "@/features/thread/turn-run-details";
import "./paper-scale.css";
import "./reply-typography.story.css";

const calls: ThreadToolCall[] = [
  { providerTurnId: "draft", toolCallId: "read", name: "read", actionKind: "read", status: "completed", target: "draft-store.ts" },
  { providerTurnId: "draft", toolCallId: "check", name: "command", actionKind: "command", status: "completed",
    title: "检查草稿的保存与恢复路径", detail: { command: "rg -n 'saveDraft|restoreDraft' src", output: "draft-store.ts:38: saveDraft\ndraft-store.ts:64: restoreDraft" } },
];

const answer = `**草稿还在。** 切换工作区后，编辑器会读取新工作区的草稿。回到原来的会话，就能继续编辑上次没有发送的内容。

## 为什么切回来还是空白？

草稿按工作区和会话分别保存。即使两个项目都叫 Workloom，只要打开的目录不同，编辑器就会把它们当作两个独立的工作区。新建同名会话也不会自动带回原来的内容。

### 先确认工作区

打开侧栏，核对项目名称下方的路径。例如，\`~/Projects/Workloom\` 和 \`~/Projects/Workloom-dev\` 对应两份不同的草稿。

### 再找到原会话

1. 在原项目中搜索会话标题，打开最后一次编辑的会话。
2. 检查输入框里的文字和附件。如果仍为空白，先保留当前窗口，再查看保存记录。

## 下次如何避免找错？

- **临时切换项目**：保留原会话，回来时从最近列表打开。
- **同时使用多个工作树**：给项目起不同的显示名称，例如「主目录」和「排版实验」。

排查时可以在日志中搜索 \`restoreDraft\`，对照 \`workspaceId\` 和 \`threadId\`。只需要记录标识符，不必复制草稿正文。`;

const samples = [
  { name: "原版", caption: "15 / 24 · 最大 675px", gap: "space-y-3", prose: "" },
  { name: "V1 舒适", caption: "15 / 24 · 最大 42 字宽", gap: "space-y-4", prose: "reply-prose comfortable" },
  { name: "V2 均衡", caption: "15 / 24 · 最大 46 字宽", gap: "space-y-3", prose: "reply-prose" },
] as const;

function ReadingSample({ sample }: { sample: typeof samples[number] }) {
  return <section className="paper-scale mx-auto w-full min-w-0 max-w-[760px]" aria-label={sample.name}>
    <h1 className="mb-5 text-ui text-secondary">{sample.name} · {sample.caption}</h1>
    <div style={{ fontFamily: readingFontFamily }} className="space-y-5 text-[13.5px]/[22px] [overflow-wrap:anywhere]">
      <CollapsibleUserBubble>切换工作区后草稿不见了，怎么找回来？</CollapsibleUserBubble>
      <article className={sample.gap}>
        <ToolTimeline calls={calls} />
        <div className={sample.prose}>
          <MessageMarkdown text={answer} threadId="draft" files={[]} />
        </div>
      </article>
    </div>
  </section>;
}

const modes = ["三版对照", "V1 / V2", ...samples.map(sample => sample.name)] as const;

function Comparison() {
  const [mode, setMode] = useState<typeof modes[number]>(() => window.innerWidth < 960 ? "V2 均衡" : "三版对照");
  const visible = samples.filter(sample => mode === "三版对照" ||
    (mode === "V1 / V2" ? sample.name !== "原版" : sample.name === mode));
  const columns = visible.length === 3 ? "min-[1140px]:grid-cols-3" : visible.length === 2 ? "min-[960px]:grid-cols-2" : "";
  return <main className="min-h-screen bg-canvas text-primary">
    <fieldset className="sticky top-0 z-10 flex min-w-0 flex-wrap justify-center gap-1 bg-canvas py-3" aria-label="对照方式">
      {modes.map(value => <Button key={value} size="sm" variant={value === mode ? "secondary" : "ghost"}
        aria-pressed={value === mode} onClick={() => { setMode(value); window.scrollTo(0, 0); }}>{value}</Button>)}
    </fieldset>
    <div className={`mx-auto grid max-w-[2392px] gap-8 px-4 pt-3 pb-12 sm:px-6 ${columns}`}>
      {visible.map(sample => <ReadingSample key={sample.name} sample={sample} />)}
    </div>
  </main>;
}

export default { title: "Design-Only/Reply Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const Compare: StoryObj<typeof Comparison> = { name: "回答排版 · 原版 / V1 舒适 / V2 均衡" };

const baseline = [
  "**优先使用你手动指定的基线。** 没有指定时，按以下顺序查找，找到可用项就停止。",
  "## 如何确定比较基线？",
  "```text\n项目默认基线 → 仓库默认分支 → 当前分支\n```",
  "### 示例",
  "| 当前设置 | 采用基线 |\n| --- | --- |\n| 手动指定 release，项目默认 dev | release |\n| 未手动指定，项目默认 dev | dev |",
  "查看 `src/git/baseline.ts:90`，确认分支选择顺序。",
  "```ts\nconst base = manual ?? project ?? remote ?? current;\n```",
  answer,
].join("\n\n");

function ReadingReview() {
  const [compare, setCompare] = useState(false);
  const [streaming, setStreaming] = useState(false);
  return <main className="min-h-screen bg-canvas px-4 pb-12 text-primary">
    <div className="sticky top-0 z-10 flex justify-center gap-2 bg-canvas py-3">
      <Button aria-pressed={compare} onClick={() => setCompare(!compare)}>{compare ? "只看阅读版" : "对照原版"}</Button>
      <Button aria-pressed={streaming} onClick={() => setStreaming(!streaming)}>{streaming ? "显示完成态" : "显示生成态"}</Button>
    </div>
    <div className={compare ? "grid gap-8 lg:grid-cols-2" : ""}>
      {(compare ? [false, true] : [true]).map(reading =>
        <section key={String(reading)} className="mx-auto w-full min-w-0 max-w-[760px]">
          <h1 className="mb-4 text-ui text-secondary">{reading ? "阅读版 · 16 / 28" : "原版 · 15px"}</h1>
          <article style={{ fontFamily: readingFontFamily }} className={reading ? "[overflow-wrap:anywhere]" : "reply-prose [overflow-wrap:anywhere]"}>
            {reading ? renderMessage({
              instance: "reading", messageId: "baseline", threadId: "reading", role: "assistant",
              text: baseline, streaming, complete: !streaming, stage: "answer", revision: 1,
            }, ["src/git/baseline.ts"]) : (
              <MessageMarkdown text={baseline} threadId="reading" files={["src/git/baseline.ts"]} streaming={streaming} />
            )}
          </article>
        </section>)}
    </div>
  </main>;
}

export const ReadingV1: StoryObj = { name: "对话正文阅读版 v1", render: () => <ReadingReview /> };
