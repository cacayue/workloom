import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { ReplyBatch3Review } from "./reply-batch3-review";

const meta: Meta<typeof ReplyBatch3Review> = {
  title: "Workbench/Reply Batch 3",
  component: ReplyBatch3Review,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 默认总览：紧凑同名成员行、历史/当前双轮变更、5/5 默认折叠清单与审批入口 */
export const DefaultOverview: Story = {
  args: { initialScenario: "overview" },
};

/** 切换同名成员：分别打开本人报告，按 [sourceThreadId, path] 隔离标签 */
export const SwitchSameNameMembers: Story = {
  args: { initialScenario: "same-name-members" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "查看复核报告" }));
    await canvas.findByText("代码复核 · 移动端导出 · report.html");

    const memberB = canvasElement.querySelector<HTMLButtonElement>(
      '[data-member-row="child-verify-b"]',
    );
    if (memberB) {
      await userEvent.click(memberB);
    }
    const paneB = canvasElement.querySelector<HTMLElement>(
      '[data-member-pane="child-verify-b"]',
    );
    if (paneB) {
      await userEvent.click(await within(paneB).findByRole("button", { name: "查看复核报告" }));
    }
    await canvas.findByText("代码复核 · 历史补丁 · report.html");
  },
};

/** 新消息不抢焦点：主输入框保持焦点，模拟成员新消息仅增未读徽标、不自动开栏 */
export const NewMessageNoFocusSteal: Story = {
  args: { initialScenario: "no-focus-steal" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const controls = await canvas.findByRole("button", { name: "演示控制" });
    await userEvent.click(controls);
    const composer = await canvas.findByLabelText("消息草稿");
    await userEvent.click(composer);
    await userEvent.click(await canvas.findByRole("button", { name: "模拟成员新消息" }));
    await userEvent.click(controls);
    await canvas.findByText("新消息 1");
  },
};

/** 关闭标签不停止：打开运行中成员后关闭标签，成员行仍显示运行中并继续计时 */
export const CloseTabKeepsRunning: Story = {
  args: { initialScenario: "close-keeps-running" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const memberA = canvasElement.querySelector<HTMLButtonElement>(
      '[data-member-row="child-verify-a"]',
    );
    if (memberA) {
      await userEvent.click(memberA);
    }
    await userEvent.click(
      await canvas.findByRole("button", { name: "关闭标签 代码复核 · 移动端导出" }),
    );
    const rowA = canvasElement.querySelector<HTMLElement>('[data-member-row="child-verify-a"]');
    if (rowA) {
      await within(rowA).findByText("运行中");
    }
  },
};

/** 历史轮改名/图片/报告与切轮返回：读回原补丁、原句、草稿与收件人 */
export const HistoricalArtifactsAndSwitchBack: Story = {
  args: { initialScenario: "history-roundtrip" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inspector = await canvas.findByLabelText("右侧检查器");
    await within(inspector).findByText(/rename from docs\/guides\/refund-csv-legacy\.md/);
    await userEvent.click(await within(inspector).findByRole("button", { name: "切到当前轮" }));
    const tableR2 = inspector.querySelector<HTMLElement>("table");
    if (tableR2) {
      await within(tableR2).findByText(/statement_timeout=30s/);
    }
    await userEvent.click(await within(inspector).findByRole("button", { name: "切到历史轮" }));
    const tableR1 = inspector.querySelector<HTMLElement>("table");
    if (tableR1) {
      await within(tableR1).findByText(/created_at 与 id 联合排序/);
    }
  },
};

/** 差异异常与截断：200/239 截断提示、读取失败与重试恢复 */
export const DiffExceptionsAndTruncated: Story = {
  args: { initialScenario: "diff-exceptions" },
};

/** 审批与完成清单：保留主审批入口与 5/5 默认折叠清单 */
export const ApprovalAndCollapsedChecklist: Story = {
  args: { initialScenario: "overview" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "允许本次" }));
    await canvas.findByText("已允许");
    await canvas.findByText(/已完成 5\/5 项任务/);
  },
};
