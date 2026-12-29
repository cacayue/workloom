import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { ReplyBatch4Review } from "./reply-batch4-review";

const meta: Meta<typeof ReplyBatch4Review> = {
  title: "Workbench/Reply Batch 4",
  component: ReplyBatch4Review,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 同轮混排：普通清单、结构化方案 v1、去重成果卡与执行进度 1/5 */
export const MixedTurnOverview: Story = {
  args: { initialScenario: "mixed-turn" },
};

/** 请求修改：提交修改意见后生成 v2 并绑定有效确认请求，v1 自动转为只读 */
export const RequestRevisionCreatesReadOnlyV1: Story = {
  args: { initialScenario: "mixed-turn" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "请求修改" }));
    const note = await canvas.findByLabelText(/修改意见/);
    await userEvent.type(note, "补充旧版导出开关与财务抽样核对");
    await userEvent.click(await canvas.findByRole("button", { name: "生成 v2" }));
    await canvas.findByText(/v2 · 当前/);
    const v1Tab = await canvas.findByRole("tab", { name: /v1（只读）/ });
    await userEvent.click(v1Tab);
    await canvas.findByText(/正在查看旧版 v1/);
  },
};

/** 确认当前有效版本：转为只读回执，不自动执行，保留草稿与收件人 */
export const ConfirmProposalNoAutoExecute: Story = {
  args: { initialScenario: "revision-and-confirm" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "允许本次" }));
    await canvas.findByText("已允许");
    await canvas.findByText(/尚未开始执行/);
  },
};

/** 刷新读回：已确认方案只读不可重提，旧版 v1 仍只读 */
export const RefreshReadbackNotResubmittable: Story = {
  args: { initialScenario: "refreshed-confirmed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "演示控制" }));
    await userEvent.click(await canvas.findByRole("button", { name: "模拟刷新读回" }));
    await canvas.findByText(/已确认回执仍只读、不可重提/);
    await userEvent.click(await canvas.findByRole("button", { name: "演示控制" }));
  },
};

/** 同名异源去重与返回：主线程、移动端导出（重复引用合并）、历史补丁三个 report.html 各自独立打开并返回 */
export const DedupeAndSwitchSameNameReports: Story = {
  args: { initialScenario: "artifacts-dedupe" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const memberAOpen = canvasElement.querySelector<HTMLButtonElement>(
      '[data-artifact-open="report:child-verify-a:report.html:rev-a1"]',
    );
    if (memberAOpen) {
      await userEvent.click(memberAOpen);
    }
    const inspector = await canvas.findByLabelText("右侧成果检查器");
    await within(inspector).findByText("代码复核 · 移动端导出 · report.html");

    const memberBOpen = canvasElement.querySelector<HTMLButtonElement>(
      '[data-artifact-open="report:child-verify-b:report.html:rev-b1"]',
    );
    if (memberBOpen) {
      await userEvent.click(memberBOpen);
    }
    await within(inspector).findByText("代码复核 · 历史补丁 · report.html");
    await userEvent.click(await within(inspector).findByRole("button", { name: "返回来源" }));
  },
};

/** 安全与异常：静态 HTML sandbox="" 禁脚本，无权限与已失效图片说明原因，普通 PR 链接不冒充创建成功 */
export const SecurityInvalidAuthAndPlainPrLink: Story = {
  args: { initialScenario: "artifacts-security-and-errors" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mainHtmlOpen = canvasElement.querySelector<HTMLButtonElement>(
      '[data-artifact-open="html:refund:report.html:rev-2"]',
    );
    if (mainHtmlOpen) {
      await userEvent.click(mainHtmlOpen);
    }
    const inspector = await canvas.findByLabelText("右侧成果检查器");
    await within(inspector).findByText("主线程 · report.html");
  },
};

/** 完成态与版本回看：5/5 清单默认折叠，切到旧版 v1 只读回看 */
export const ViewOldVersionReadOnlyAndCollapsedDone: Story = {
  args: { initialScenario: "execution-done-collapsed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const v1Tab = await canvas.findByRole("tab", { name: /v1（只读）/ });
    await userEvent.click(v1Tab);
    await canvas.findByText(/正在查看旧版 v1/);
    await canvas.findByText(/已完成 5\/5 项任务/);
  },
};
