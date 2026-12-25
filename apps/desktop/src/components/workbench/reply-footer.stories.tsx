import type { Meta, StoryObj } from "@storybook/react-vite";
import { ReplyFooterCandidate } from "@/features/thread/reply-footer-context";
import { historyAttempts } from "@/stories/workbench/story-data";
import { storyTransport } from "@/stories/workbench/story-transport";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { firstPrompt, longReply, nextPrompt, partialReply, shortReply, type FooterScene } from "@/stories/workbench/reply-footer-fixtures";

function ReplyFooterStory({ candidate = true }: { candidate?: boolean }) {
  return <ReplyFooterCandidate.Provider value={candidate}>
    <StoryWorkspace path="/?threadId=refund" />
  </ReplyFooterCandidate.Provider>;
}

const meta = {
  title: "Workbench/Reply footer",
  component: ReplyFooterStory,
  parameters: { layout: "fullscreen", scene: "approval" satisfies FooterScene },
  beforeEach: ({ id, parameters }) => {
    const scene = parameters.scene as FooterScene;
    return storyTransport(id, scene === "approval" ? "approval" : scene === "running" ? "conversation" : scene === "failed" ? "failure" : "sidebar", {
      replyFooter: scene,
      history: true,
      projectInput: true,
      workspaceCatalog: true,
      settledReview: scene === "complete",
      queuedRun: scene === "queued",
      attempts: [scene === "queued" ? historyAttempts.slice(0, 1) : historyAttempts],
      replyText: longReply,
      exchange: { prompt: firstPrompt, followUp: nextPrompt, answer: scene === "complete" ? shortReply : partialReply },
      plan: [{ step: "核对入账凭证", status: "completed" }, { step: "检查导出索引", status: "inProgress" }],
    });
  },
} satisfies Meta<typeof ReplyFooterStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Candidate: Story = {};
export const Baseline: Story = { args: { candidate: false } };
export const Finished: Story = { parameters: { scene: "complete" } };
export const Failed: Story = { parameters: { scene: "failed" } };
export const Cancelled: Story = { parameters: { scene: "cancelled" } };
export const Queued: Story = { parameters: { scene: "queued" } };
export const Running: Story = { parameters: { scene: "running" } };
export const ReadError: Story = { parameters: { scene: "read-error" } };
