import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { ReplyBatch2Review } from "./reply-batch2-review";

const meta: Meta<typeof ReplyBatch2Review> = {
  title: "Workbench/Reply Batch 2",
  component: ReplyBatch2Review,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 等待双待办：主线程与成员来源明确，草稿与收件人预填保持 */
export const WaitingDualDecisions: Story = {
  args: { initialScenario: "waiting-dual" },
};

/** 允许主请求、拒绝成员请求：各自一次提交，回执不可重提，草稿与收件人不变 */
export const ApproveMainDeclineMember: Story = {
  args: { initialScenario: "waiting-dual" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mainCard = canvasElement.querySelector<HTMLElement>(
      '[data-decision-card="req-b2-main-1"]',
    );
    const memberCard = canvasElement.querySelector<HTMLElement>(
      '[data-decision-card="req-b2-member-1"]',
    );
    if (mainCard) {
      await userEvent.click(await within(mainCard).findByRole("button", { name: "允许本次" }));
    }
    if (memberCard) {
      await userEvent.click(await within(memberCard).findByRole("button", { name: "拒绝" }));
    }
    await userEvent.click(await canvas.findByRole("button", { name: "演示控制" }));
    await canvas.findByText(/累计提交 2 次/);
    await userEvent.click(await canvas.findByRole("button", { name: "演示控制" }));
    await canvas.findByText("已允许");
    await canvas.findByText("已拒绝");
  },
};

/** 等待时断线：待办锁定只读，停止动效，草稿与收件人保留，可点击重连读回 */
export const WaitingDisconnectReconnect: Story = {
  args: { initialScenario: "waiting-disconnect" },
};

/** 断线期间远端状态已变：重连读回真实快照，成员待办转为已处理不复活 */
export const ReconnectStateChanged: Story = {
  args: { initialScenario: "reconnect-changed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const controls = await canvas.findByRole("button", { name: "演示控制" });
    await userEvent.click(controls);
    await userEvent.click(await canvas.findByRole("button", { name: "重连读回快照" }));
    await userEvent.click(controls);
    await canvas.findByText("已处理");
  },
};

/** 失败定位：点击异常入口直接展开耗时并聚焦第 5 步原始调用 */
export const FailureLocate: Story = {
  args: { initialScenario: "failure-locate" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "定位第 5 步失败" }));
    const step5 = canvasElement.querySelector<HTMLElement>('details[data-step-number="5"]');
    if (step5) {
      await within(step5).findByText(/退出码 1/);
    }
  },
};

/** 已停止 2/5：动效结束，未完成步骤不补勾，待办随停止失效为只读回执 */
export const Stopped: Story = {
  args: { initialScenario: "stopped" },
};

/** 刷新后回执只读：不可重复提交，完成清单默认折叠一次，草稿与收件人不变 */
export const ReceiptsAfterRefresh: Story = {
  args: { initialScenario: "receipts-after-refresh" },
};

/** 延迟提交 900ms：提交期间锁定防重复点击，完成后简化为只读回执 */
export const SubmitOnceDelayed: Story = {
  args: { initialScenario: "submit-once-delayed" },
};

/** 完成态默认折叠：5/5 完成后仅保留一份折叠进度与只读回执 */
export const CompletedCollapsed: Story = {
  args: { initialScenario: "completed-collapsed" },
};
