import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { ReplyBatch1Review } from "./reply-batch1-review";

const meta: Meta<typeof ReplyBatch1Review> = {
  title: "Workbench/Reply Batch 1",
  component: ReplyBatch1Review,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 执行中 1/5：正文选区稳定 + 耗时下 11 步分组与第 5 步失败定位 + 末尾单一进度 */
export const RunningAndSelection: Story = {
  args: { initialScenario: "running" },
};

/** 等待确认 1/5：进度保留，原请求区仅有一份可操作审批 */
export const WaitingApproval: Story = {
  args: { initialScenario: "waiting" },
};

/** 5/5 全部完成但运行仍在收尾：清单折叠一次，计时继续，不提前显示整轮成功 */
export const CompletedFinalizing: Story = {
  args: { initialScenario: "finalizing" },
};

/** 5/5 完成后默认折叠，可手动重开；重复终态与迟到更新不再次收起 */
export const CompletedCollapsed: Story = {
  args: { initialScenario: "completed" },
};

/** 运行成功但计划仅报到 3/5：如实显示最后记录数 */
export const PartialSuccess: Story = {
  args: { initialScenario: "partial-success" },
};

/** 已停止 2/5：无运行动效，未完成步骤不补勾，异常与定位入口常显 */
export const Stopped: Story = {
  args: { initialScenario: "stopped" },
};

/** 执行失败 2/5：常显原因与第 5 步定位入口 */
export const Failed: Story = {
  args: { initialScenario: "failed" },
};

/** 重试隔离：原 attempt-1 保留 2/5 折叠摘要，新 attempt-2 独立 0/3 计数 */
export const RetryIsolation: Story = {
  args: { initialScenario: "retry-isolation" },
};

/** 无结构化计划：仅展示真实活动或运行结果，不造任务分母 */
export const NoPlan: Story = {
  args: { initialScenario: "no-plan" },
};

/** 迟到更新：触发第 5 步迟到失败后，第 11 步最新动作不被覆盖 */
export const LateUpdate: Story = {
  args: { initialScenario: "late-update" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const controls = await canvas.findByRole("button", { name: "演示控制" });
    await userEvent.click(controls);
    await userEvent.click(await canvas.findByRole("button", { name: "迟到第5步失败" }));
    await userEvent.click(controls);
    await canvas.findByText(/1 处失败 · 定位第 5 步/);
  },
};

/** 计划修订 v2：删除旧步骤后分母为 4，不把已删除步骤累加 */
export const PlanRevision: Story = {
  args: { initialScenario: "plan-revision" },
};
