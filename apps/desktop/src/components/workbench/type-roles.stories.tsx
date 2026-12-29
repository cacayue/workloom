import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SettingsSection, SettingsSwitchRow } from "@/components/ui/settings-primitives";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { readingFontFamily } from "@/features/thread/reading-fonts";
import { ToolTimeline } from "@/features/thread/turn-run-details";
import { row } from "@/stories/workbench/story-data";
import { CompactThreadRow, DraftCard } from "./sidebar-items";
import "./type-roles.story.css";

const modes = ["前后对照", "当前", "候选"] as const;
const titles = ["核对部分退款的入账规则", "检查退款凭证", "整理月末对账清单"];
const draft = { id: "refund-draft", reservedThreadId: "next", binding: row, phase: "promoting",
  isolateInWorktree: false, isolateBaseBranch: null, prompt: "整理退款规则变更说明" } as const;

function Comparison() {
  const [mode, setMode] = useState<typeof modes[number]>("前后对照");
  const [long, setLong] = useState(false);
  const [selected, select] = useState(0);
  const [collapse, setCollapse] = useState(true);
  const [resume, setResume] = useState(false);
  const [now] = useState(Date.now);
  const project = long ? "66Cafe · 华东门店运营中心" : "66Cafe";
  const title = (text: string) => long ? text + "（跨月订单、优惠券分摊和原路退回）" : text;
  return <main className="min-h-screen bg-canvas px-4 pb-10 text-primary">
    <header className="sticky top-0 z-10 mx-auto flex max-w-[1280px] flex-wrap justify-between gap-2 bg-canvas py-4">
      <fieldset className="flex gap-1" aria-label="查看方式">
        {modes.map(value => <Button key={value} variant={mode === value ? "secondary" : "ghost"}
          aria-pressed={mode === value} onClick={() => setMode(value)}>{value}</Button>)}
      </fieldset>
      <Button variant="outline" aria-pressed={long} onClick={() => setLong(!long)}>{long ? "恢复短文案" : "查看长文案"}</Button>
    </header>
    <div className={`mx-auto grid max-w-[1280px] gap-x-12 gap-y-7 ${mode === "前后对照" ? "min-[960px]:grid-cols-2" : ""}`}>
      {(["当前", "候选"] as const).map(label => mode !== "前后对照" && mode !== label ? null :
        <section key={label} aria-label={label} data-type-sample={label}
          className="mx-auto grid w-full min-w-0 max-w-[760px] content-start items-start gap-y-7 min-[960px]:row-span-4 min-[960px]:grid-rows-subgrid">
          <h1 className="text-heading">{label}</h1>
          <aside className="w-full max-w-[304px] min-w-0 space-y-3">
            <DraftCard draft={draft} title={title(draft.prompt)} project={project} projectId={row.projectId}
              active={selected === -1} onOpen={() => select(-1)} onDiscard={() => select(0)} />
            <div className="space-y-0.5">
              <h3 className="px-2 pb-0.5 text-meta font-medium text-muted">已归档</h3>
              {titles.map((text, i) => <CompactThreadRow key={text} project={project} active={selected === i}
                thread={{ ...row, id: "refund-" + i, title: title(text), archivedAt: new Date(now - [480000, 7200000, 86400000][i]!).toISOString() }}
                onOpen={() => select(i)} />)}
            </div>
          </aside>
          <div className="settings-center min-w-0">
            <SettingsSection title="对话偏好">
              <SettingsSwitchRow title="折叠长回复" checked={collapse} onCheckedChange={setCollapse}
                description={long ? "自动折叠较长的回答，保留开头的摘要。需要查看完整步骤、代码或执行结果时，可以在当前会话中展开。" : "自动收起较长的回答，按需展开全文。"} />
              <SettingsSwitchRow title="重启后继续对话" checked={resume} onCheckedChange={setResume}
                description="重新打开 Workloom 时恢复之前的工作。" />
            </SettingsSection>
          </div>
          <article className="min-w-0 space-y-3 [overflow-wrap:anywhere]" style={{ fontFamily: readingFontFamily }}>
            <ToolTimeline calls={[{ name: "read", toolCallId: "read", providerTurnId: "refund", status: "completed",
              actionKind: "read", target: "refund-policy.md", detail: { output: "部分退款按商品实付金额计算，累计退款不超过订单实付金额。" } }]} />
            <div className="space-y-1.5">
              <p className="font-mono-code text-meta text-secondary">GPT-6.3-Astra</p>
              <div className="reply-prose">
                <MessageMarkdown threadId="refund" files={[]} text={long
                  ? "**退款上限按实付金额计算。** 如果订单跨月，先核对原订单的优惠分摊，再从实付金额中扣除已退款项。\n\n## 核对凭证\n\n比对订单号、退款流水和到账日期，避免同一笔退款在两个月重复入账。"
                  : "**退款上限按实付金额计算。** 多次部分退款的总额不能超过订单实付金额。"} />
              </div>
            </div>
          </article>
        </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Type Roles", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const Compare: StoryObj<typeof Comparison> = { name: "全局字号 · 角色对照" };
