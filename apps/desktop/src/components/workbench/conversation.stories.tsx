import { at, storyOption, storyQuestion, storyReply, storyRunError, providersByState, historyAttempts } from "@/stories/workbench/story-data";
import { i18n } from "@/i18n/start";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within, waitForElementToBeRemoved } from "storybook/test";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";

const meta = {
  title: "Features/Conversation", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ parameters, id }) => storyTransport(id, parameters.scene as Scene ?? "draft", parameters.fixture),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Empty: Story = { play: async ({ canvas }) => { await canvas.findByRole("heading", { name: i18n.t("draftHeading") }); } };
export const ReadyToSend: Story = { play: async ({ canvas }) => {
  await userEvent.type(await canvas.findByRole("textbox", { name: i18n.t("message") }), "核对退款凭证");
} };
export const ModelAndReasoning: Story = { play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("modelPicker") }));
  await within(document.body).findByRole("textbox", { name: i18n.t("searchModels") });
} };
export const PermissionPicker: Story = { play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("selectedPermission", { mode: i18n.t("runtimeAuto") }) }));
  await within(document.body).findByText(i18n.t("runPermissions"));
} };
export const StreamingTimeline: Story = { parameters: { scene: "conversation", fixture: { history: true, providers: providersByState, attempts: [historyAttempts.slice(0, 1), historyAttempts] } }, play: async ({ canvas }) => {
  await canvas.findByText(storyReply);
  const text = "两份入账凭证的退款金额一致。";
  window.workbenchFixture!.pushEvent("refund", { type: "live.message", threadId: "refund", runId: "run-2", attemptId: "attempt-2",
    message: { providerTurnId: "turn-2", messageId: "reply", role: "assistant", text } });
  await canvas.findByText(text);
} };
export const RestartContinuation: Story = { args: { path: "/?threadId=refund" }, parameters: {
  scene: "conversation", fixture: { restartContinuation: true, attempts: [[
    { ...historyAttempts[0], dispatch: { kind: "possiblyDelivered", loss: { at, reason: "hostRestart" } } }, historyAttempts[1],
  ]] },
} };
export const Approval: Story = { parameters: { scene: "approval" }, play: async ({ canvas }) => { await canvas.findByText(i18n.t("approvalRequest")); } };
export const RequiredInput: Story = { parameters: { scene: "question" }, play: async ({ canvas }) => { await canvas.findByText(i18n.t("answerAll")); } };
export const Responded: Story = { parameters: { scene: "approval" }, play: async ({ canvas }) => {
  const button = await canvas.findByRole("button", { name: i18n.t("approveOnce") });
  const removed = waitForElementToBeRemoved(button);
  await userEvent.click(button); await removed;
} };
export const FailedRetry: Story = { parameters: { scene: "failure" }, play: async ({ canvas }) => { await canvas.findByText(storyRunError); } };
export const ProjectPicker: Story = { parameters: { scene: "sidebar" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("switchProject") }));
  await within(document.body).findByRole("menuitemradio", { name: "66Cafe" });
} };
export const WorktreePicker: Story = { parameters: { scene: "sidebar" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("switchWorktree") }));
  await within(document.body).findByRole("menuitemradio", { name: /wt-1/ });
} };
export const AnswerSubmitted: Story = { parameters: { scene: "question" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: storyOption }));
  await userEvent.type(canvas.getByRole("textbox", { name: storyQuestion }), "以结算凭证为准");
  const button = canvas.getByRole("button", { name: i18n.t("submitAnswers") });
  const removed = waitForElementToBeRemoved(button);
  await userEvent.click(button); await removed;
} };

export const RetryLaunch: Story = { parameters: { fixture: { fault: { path: "/api/threads/launch", kind: "http500" } } },
  play: async ({ canvas }) => { await canvas.findByRole("textbox", { name: i18n.t("message") }); } };
