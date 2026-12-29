import type { Meta, StoryObj } from "@storybook/react-vite";
import { historyAttempts } from "@/stories/workbench/story-data";
import { storyTransport } from "@/stories/workbench/story-transport";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { firstPrompt, nextPrompt, partialReply, type FooterScene } from "@/stories/workbench/reply-footer-fixtures";
const reply = [
  "**这笔订单还可以退 50 元。** 实付 100 元，已退 20 元，另有 30 元正在处理。",
  "## 在途退款怎么算？",
  "先预留这 30 元，避免两笔申请重复使用同一笔余额。渠道超时不代表退款失败，先按原流水号查询。",
  "| 渠道结果 | 可退余额 | 下一步 |\n|---|---|---|\n| 处理中 | 50 元 | 保留预留金额 |\n| 成功 | 50 元 | 转为已退款 |\n| 明确失败 | 80 元 | 释放预留金额 |",
].join("\n\n");

const meta = {
  title: "Workbench/Answer focus",
  component: StoryWorkspace,
  args: { path: "/?threadId=refund" },
  parameters: { layout: "fullscreen", scene: "complete" },
  beforeEach: ({ id, parameters }) => {
    const scene = parameters.scene as FooterScene;
    return storyTransport(id, scene === "running" ? "conversation" : scene === "failed" ? "failure" : "sidebar", {
      replyFooter: scene, recoveredCalls: parameters.recoveredCalls === true, history: true, projectInput: true, workspaceCatalog: true,
      settledReview: scene === "complete", liveClock: scene === "running", awaitingReply: scene === "running", attempts: [historyAttempts],
      replyText: reply,
      exchange: { prompt: firstPrompt, followUp: nextPrompt, answer: scene === "failed" ? partialReply :
        "**凭证与规则一致。** 已核对导出索引，处理中和已退款金额分列记录，没有重复扣减。" },
      plan: [{ step: "核对入账凭证", status: "completed" }, { step: "检查导出索引", status: "inProgress" }],
    });
  },
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Completed: Story = { name: "回答与耗时" };
export const Recovered: Story = { name: "调用失败后完成", parameters: { recoveredCalls: true } };
export const Running: Story = { name: "实时计时", parameters: { scene: "running" } };
export const Failed: Story = { name: "中断与恢复", parameters: { scene: "failed" } };
