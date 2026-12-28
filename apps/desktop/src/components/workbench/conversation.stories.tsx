import { at, project, slot, storyOption, storyQuestion, storyReply, storyRunError, providersByState, historyAttempts } from "@/stories/workbench/story-data";
import { i18n } from "@/i18n/start";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within, waitForElementToBeRemoved } from "storybook/test";
import { openProjectDraft } from "@/stories/workbench/story-sidebar-actions";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";

const meta = {
  title: "Features/Conversation", component: StoryWorkspace, parameters: { layout: "fullscreen", fixture: { workspaceCatalog: true } },
  beforeEach: ({ parameters, id }) => storyTransport(id, parameters.scene as Scene ?? "draft", parameters.fixture),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
const conversation = { path: "/?threadId=refund" };

export const Empty: Story = { play: async ({ canvas }) => { await canvas.findByRole("heading", { name: i18n.t("draftHeading") }); } };
export const ReadyToSend: Story = { play: async ({ canvas }) => {
  await userEvent.type(await canvas.findByRole("textbox", { name: i18n.t("composer") }), "核对退款凭证");
  await canvas.findByLabelText(i18n.t("send"), { selector: "button:enabled" });
  await canvas.findByText("核对退款凭证", { selector: "#message-input p" });
} };
export const ModelAndReasoning: Story = { play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: name => name.startsWith(i18n.t("modelPicker")) }));
  await within(document.body).findByRole("textbox", { name: i18n.t("searchModels") });
} };
export const PermissionPicker: Story = { play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("policyThis") + " · " + i18n.t("policyAutoShort") }));
  await within(document.body).findByRole("menu", { name: i18n.t("policyTitle") });
} };
export const StreamingTimeline: Story = { args: conversation, parameters: { scene: "conversation", fixture: { history: true, providers: providersByState, attempts: [historyAttempts.slice(0, 1), historyAttempts] } }, play: async ({ canvas }) => {
  await canvas.findByText(storyReply);
  const text = "两份入账凭证的退款金额一致。";
  window.workbenchFixture!.pushEvent("refund", { type: "live.message", threadId: "refund", runId: "run-2", attemptId: "attempt-2",
    message: { providerTurnId: "turn-2", messageId: "reply", role: "assistant", text } });
  await canvas.findByText(text);
} };
export const RestartContinuation: Story = { args: conversation, parameters: {
  scene: "conversation", fixture: { restartContinuation: true, attempts: [[
    { ...historyAttempts[0], dispatch: { kind: "possiblyDelivered", loss: { at, reason: "hostRestart" } } }, historyAttempts[1],
  ]] },
}, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("hostRestartAutoResumed") }));
  await canvas.findByRole("button", { name: i18n.t("restartSourceRun") });
} };
export const Approval: Story = { args: conversation, parameters: { scene: "approval" }, play: async ({ canvas }) => {
  await canvas.findByRole("group", { name: `${i18n.t("decisionSourceMain")} ${i18n.t("approvalRequest")}` });
  await canvas.findByRole("button", { name: i18n.t("approveOnce") });
} };
export const StopDuringApproval: Story = { args: conversation, parameters: { scene: "approval" }, play: async ({ canvas }) => {
  await canvas.findByRole("group", { name: `${i18n.t("decisionSourceMain")} ${i18n.t("approvalRequest")}` });
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("stopRun") }));
  await canvas.findByRole("button", { name: i18n.t("stopping") });
} };
export const RequiredInput: Story = { args: conversation, parameters: { scene: "question" }, play: async ({ canvas }) => {
  await canvas.findByRole("group", { name: `${i18n.t("decisionSourceMain")} ${i18n.t("answerRequest")}` });
  await canvas.findByRole("button", { name: storyOption });
} };
export const Responded: Story = { args: conversation, parameters: { scene: "approval" }, play: async ({ canvas }) => {
  await canvas.findByRole("group", { name: `${i18n.t("decisionSourceMain")} ${i18n.t("approvalRequest")}` });
  const button = await canvas.findByRole("button", { name: i18n.t("approveOnce") });
  const removed = waitForElementToBeRemoved(button);
  await userEvent.click(button); await removed;
} };
export const FailedRetry: Story = { args: conversation, parameters: { scene: "failure" }, play: async ({ canvas }) => { await canvas.findByText(storyRunError); } };
export const ProjectPicker: Story = { parameters: { scene: "sidebar" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("switchProject") + " · " + i18n.t("chooseProject") }));
  await within(document.body).findByRole("menuitemradio", { name: "66Cafe" });
} };
export const WorktreePicker: Story = { parameters: { fixture: { workspace: {
  projects: [{ ...project, repositoryIdentity: project.workspaceRoot + "/.git" }],
  slots: [slot], rows: [], mainBranch: "main",
} } }, play: async ({ canvas }) => {
  await openProjectDraft(project.name);
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("workingDirectory") + " · main" }));
  await within(document.body).findByRole("button", { name: name => name.includes(slot.checkoutPath) });
} };
export const AnswerSubmitted: Story = { args: conversation, parameters: { scene: "question" }, play: async ({ canvas }) => {
  await canvas.findByRole("group", { name: `${i18n.t("decisionSourceMain")} ${i18n.t("answerRequest")}` });
  await userEvent.click(await canvas.findByRole("button", { name: storyOption }));
  await userEvent.type(canvas.getByRole("textbox", { name: storyQuestion }), "以结算凭证为准");
  const button = canvas.getByRole("button", { name: i18n.t("submitAnswers") });
  const removed = waitForElementToBeRemoved(button);
  await userEvent.click(button); await removed;
} };

export const RetryLaunch: Story = { parameters: { fixture: { fault: { path: "/api/threads/launch", kind: "http500" } } },
  play: async ({ canvas }) => {
    const prompt = "Review the refund";
    const input = await canvas.findByRole("textbox", { name: i18n.t("composer") });
    await userEvent.type(input, prompt + "{Enter}");
    await userEvent.click(await canvas.findByText(i18n.t("inputRecovery")));
    await userEvent.click(await canvas.findByRole("button", { name: i18n.t("inputReplay") }));
    await canvas.findByRole("heading", { name: prompt });
    await canvas.findByRole("button", { name: i18n.t("stopRun") });
  } };

export const QueuedThenFailed: Story = { args: conversation, parameters: { scene: "sidebar", fixture: { sendOutcomes: ["queuedInput", "failedRun"] } },
  play: async ({ canvas }) => {
    const input = await canvas.findByRole("textbox", { name: i18n.t("composer") });
    await userEvent.type(input, "First message{Enter}");
    await canvas.findByText((_, element) => element === input && input.textContent === "" && input.isContentEditable);
    await userEvent.type(input, "Second message{Enter}");
    await canvas.findByText("Second message", { selector: "p" });
    await canvas.findByText(storyRunError);
  } };

export const ReplayUnconfirmedSteer: Story = { args: conversation, parameters: {
  scene: "conversation", fixture: { fault: { path: "/api/threads/refund/send", kind: "outcomeUnknown" } },
}, play: async ({ canvas }) => {
  const input = await canvas.findByRole("textbox", { name: i18n.t("composer") });
  await userEvent.type(input, "核对同一张凭证{Enter}");
  await userEvent.click(await canvas.findByText(i18n.t("inputRecovery")));
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("inputReplay") }));
  await canvas.findByText((_, element) => element === input && input.textContent === "" && input.isContentEditable);
} };

export const MissingThread: Story = { args: { path: "/?threadId=missing" },
  play: async ({ canvas }) => { await canvas.findByText(i18n.t("inspectUnavailable")); } };

export const ProjectsUnavailable: Story = { parameters: { fixture: { fault: { path: "/api/projects", kind: "http500" } } },
  play: async ({ canvas }) => { await within(await canvas.findByRole("main")).findByText(i18n.t("projectsReadFailed")); } };

export const EditWhileQueued: Story = { args: conversation, parameters: { scene: "sidebar", fixture: { queuedRun: true } },
  play: async ({ canvas }) => {
    await within(await canvas.findByRole("article")).findByText(i18n.t("phasePreparing"));
    await userEvent.type(canvas.getByRole("textbox", { name: i18n.t("composer") }), "Next draft");
    window.workbenchFixture!.pushEvent("refund", { type: "live.terminal", threadId: "refund", runId: "run-2", attemptId: "attempt-2" });
    await canvas.findByText(storyRunError);
    await canvas.findByText("Already accepted", { selector: "p" });
    await canvas.findByText("Next draft", { selector: "#message-input p" });
  } };

export const ReclaimAfterDisconnect: Story = { args: conversation, parameters: { scene: "sidebar", fixture: {
  pendingClaim: true, fault: { path: "/api/threads/launch", kind: "http500" },
} }, play: async ({ canvas }) => {
  await canvas.findByRole("button", { name: i18n.t("stopRun") }, { timeout: 8000 });
} };


export const LiveTaskProgress: Story = {
  args: conversation,
  parameters: { scene: "conversation", fixture: {
    history: true, providers: providersByState, attempts: [historyAttempts],
    plan: [
      { step: "核对退款上限", status: "completed" },
      { step: "检查导出凭证", status: "inProgress" },
    ],
  } },
};

export const StatusRunning: Story = { args: conversation, parameters: { scene: "conversation", fixture: { liveClock: true } } };
export const StatusPlan: Story = { args: conversation, parameters: { scene: "conversation", fixture: {
  liveClock: true, attempts: [historyAttempts],
  plan: [
    { step: "核对退款上限", status: "completed" },
    { step: "检查导出凭证", status: "inProgress" },
  ],
} } };
export const StatusPreparing: Story = { args: conversation, parameters: { scene: "sidebar", fixture: { queuedRun: true, liveClock: true } } };
export const StatusApproval: Story = { args: conversation, parameters: { scene: "approval", fixture: { liveClock: true } } };
