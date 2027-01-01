import type { Meta, StoryObj } from "@storybook/react-vite";
import { projectsContract, threadsContract } from "@workloom/contracts";
import { at, binding, historyAttempts, project, slot } from "@/stories/workbench/story-data";
import { insightFixtures } from "@/stories/workbench/conversation-insight-fixtures";
import { FeedbackWorkspace, type Scenario } from "./unified-feedback.candidate";

const [main] = projectsContract.list["~orpc"].outputSchema!.parse([project]);
const resume = threadsContract.resumeThread["~orpc"];
const command = resume.inputSchema!.parse({
  params: { threadId: "refund" },
  body: {
    commandId: { epoch: "180c0ad6-0658-4063-9cc9-50b4be41728a", id: "75508186-be6e-416c-9461-b75897a998ca" },
    expectedTarget: { kind: "original_run", sourceRunId: "run-1", binding: { projectId: project.id, worktreeId: slot.id },
      queueState: "paused", pendingInputIds: ["input-2"], throughSeq: 2, pauseReason: "user_stop" },
  },
});

function fixture(scene: Scenario) {
  const target = command.body.expectedTarget;
  if (target?.kind !== "original_run") throw new Error("Missing original run");
  const snapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
    ...insightFixtures("empty", "refund").snapshot,
    attempts: scene === "login" ? [{ ...historyAttempts[0], native: { kind: "unobserved" },
      dispatch: { kind: "notSent", at, error: { code: "Runtime:ModelUnavailable", params: { reason: "unauthenticated" }, message: "Codex" } } }] : [],
    history: [scene === "read" ? { binding, status: "unavailable", reason: "read_failed", message: "History" } :
      { binding, status: "available", value: {
        threadId: "refund", providerThreadId: binding.providerThreadId, capturedAt: at, title: null, latestTurn: null,
        messages: [], toolCalls: [], pendingRequests: [],
        gaps: scene === "gap" ? [{ attemptId: "attempt-1", providerTurnId: "turn-1", reason: "record_missing" }] : [],
        conflicts: scene === "conflict" ? [{ attemptId: "attempt-1", nativeId: "turn-1", messageId: "m1", source: "import", reason: "version_mismatch" }] : [],
      } }],
  });
  const receipt = resume.outputSchema!.parse({ kind: "original_run", inputId: "input-3", sourceRunId: "run-1" });
  return {
    snapshot, main: main!, slot, sourceRunId: target.sourceRunId, legacy: scene === "legacy",
    check: async () => {
      await new Promise(resolve => setTimeout(resolve, 550));
      return scene === "accepted" ? receipt : null;
    },
    continueOriginal: scene === "resume" ? async () => {
      await new Promise(resolve => setTimeout(resolve, 550));
      return receipt;
    } : undefined,
  };
}

const meta = {
  title: "Design-Only/Unified Feedback",
  parameters: { layout: "fullscreen" },
  render: ({ scene }) => <FeedbackWorkspace key={scene} scene={scene} source={fixture(scene)} />,
} satisfies Meta<{ scene: Scenario }>;
export default meta;
type Story = StoryObj<{ scene: Scenario }>;
function review(scene: Scenario, ...variants: Scenario[]): Story {
  return { args: { scene }, argTypes: { scene: { control: "select", options: [scene, ...variants] } } };
}
export const Instance = review("login", "catalog");
export const FirstSend = review("directory", "worktree", "unknown");
export const History = review("read", "empty", "input", "gap", "conflict", "revoked");
export const Recovery = review("resume", "accepted", "legacy", "changed");
export const Diagnostics = review("clipboardDenied", "clipboardAvailable");
