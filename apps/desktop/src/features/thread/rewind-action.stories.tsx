import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { RewindAction, type RewindBlockerInfo } from "./rewind-action";

function Review({ scene }: { scene: "executed" | "unsent" | "missing" | "draft" | "conflict" | "pending" | "failure" | "blockedRetry" }) {
  const prompt = "整理项目文档，修复目录中的失效链接。";
  const [draft, setDraft] = useState(scene === "draft" ? "保留我正在编辑的内容" : "");
  const [savedDraft, setSavedDraft] = useState<string>();
  const [result, setResult] = useState<string>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const blocker: RewindBlockerInfo | undefined = scene === "blockedRetry"
    ? { kind: "retry", reason: "有回合处于待重试状态，请先处理该重试后再撤销。", locateLabel: "定位原处理入口", onLocate: () => setResult("已定位到原重试入口") }
    : undefined;
  return <main className="mx-auto max-w-2xl space-y-6 p-4 text-sm text-primary">
    {result ? <output>{result}</output> : <>
      <div className="ml-auto w-fit rounded-lg bg-hover p-3">{prompt}</div>
      <div className="flex justify-end">
        <RewindAction prompt={prompt} pending={pending} hasDraft={/\S/.test(draft)} blocker={blocker}
          {...failed && { error: "请求未发出，请重试。" }}
          target={scene === "unsent" || scene === "draft" || scene === "blockedRetry" ? { kind: "unsent" } : {
            kind: "executed", count: 3, files: scene === "missing" ? [] : ["README.md", "docs/handbook/workflows/issue-driven-development.md"],
            ...scene === "conflict" && { conflict: "README.md 有后续编辑，无法安全恢复文件。" },
          }} onConfirm={files => {
            if (scene === "pending") return setPending(true);
            if (scene === "failure" && !failed) return setFailed(true);
            if (/\S/.test(draft)) {
              setSavedDraft(prompt);
              setResult("已撤销，原消息已存入草稿");
              return;
            }
            setResult(files ? "已撤销对话并恢复文件" : "已撤销，文件未更改");
            setDraft(prompt);
          }} />
      </div>
    </>}
    {savedDraft && <output className="block text-xs text-secondary">草稿副本：{savedDraft}</output>}
    <textarea className="w-full rounded-lg border border-strong bg-surface p-3" aria-label="消息" placeholder="输入开发指令或问题"
      value={draft} onChange={event => setDraft(event.target.value)} />
  </main>;
}

export default { title: "Design-Only/ConversationRewind", component: Review } satisfies Meta<typeof Review>;
type Story = StoryObj<typeof Review>;
export const Executed: Story = { args: { scene: "executed" } };
export const Cancelled: Story = { args: { scene: "unsent" } };
export const NoSnapshot: Story = { args: { scene: "missing" } };
export const Draft: Story = { args: { scene: "draft" } };
export const Conflict: Story = { args: { scene: "conflict" } };
export const Pending: Story = { args: { scene: "pending" } };
export const Retry: Story = { args: { scene: "failure" } };
export const BlockedRetry: Story = { args: { scene: "blockedRetry" } };
