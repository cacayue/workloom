import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within, waitForElementToBeRemoved } from "storybook/test";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";

const meta = {
  title: "Features/Conversation", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ parameters, globals }) => storyTransport(parameters.scene as Scene ?? "draft", globals.theme),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Empty: Story = { play: async ({ canvas }) => { await canvas.findByRole("heading", { name: "有什么可以帮忙？" }); } };
export const ReadyToSend: Story = { play: async ({ canvas }) => {
  await userEvent.type(await canvas.findByRole("textbox", { name: "消息" }), "核对退款凭证");
} };
export const ModelAndReasoning: Story = { play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: "选择 Provider 与模型" }));
  await within(document.body).findByRole("textbox", { name: "搜索模型" });
} };
export const PermissionPicker: Story = { play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: /权限 ·/ }));
  await within(document.body).findByText("执行权限");
} };
export const StreamingTimeline: Story = { parameters: { scene: "conversation" }, play: async ({ canvas }) => {
  await canvas.findByText("已定位退款上限，正在比对入账凭证…");
} };
export const Approval: Story = { parameters: { scene: "approval" }, play: async ({ canvas }) => { await canvas.findByText("操作审批"); } };
export const RequiredInput: Story = { parameters: { scene: "question" }, play: async ({ canvas }) => { await canvas.findByText("请回答全部问题后提交"); } };
export const Responded: Story = { parameters: { scene: "approval" }, play: async ({ canvas }) => {
  const button = await canvas.findByRole("button", { name: "允许本次" });
  const removed = waitForElementToBeRemoved(button);
  await userEvent.click(button); await removed;
} };
export const FailedRetry: Story = { parameters: { scene: "failure" }, play: async ({ canvas }) => { await canvas.findByText(/读取凭证时连接中断/); } };
export const ProjectPicker: Story = { parameters: { scene: "sidebar" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: "切换项目" }));
  await within(document.body).findByRole("menuitemradio", { name: "66Cafe" });
} };
export const WorktreePicker: Story = { parameters: { scene: "sidebar" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: "切换 Worktree" }));
  await within(document.body).findByRole("menuitemradio", { name: /wt-1/ });
} };
export const AnswerSubmitted: Story = { parameters: { scene: "question" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: /实付金额/ }));
  await userEvent.type(canvas.getByRole("textbox", { name: "请填写复核备注" }), "以结算凭证为准");
  const button = canvas.getByRole("button", { name: "提交回答" });
  const removed = waitForElementToBeRemoved(button);
  await userEvent.click(button); await removed;
} };
