import { threadsContract } from "@workloom/contracts";
import { project, row } from "@/stories/workbench/story-data";
import type { SourceRound } from "./message-sources";

export function sourceRound(projectName = project.name): SourceRound {
  const prompt = row.title;
  const detail = threadsContract.readThreadSegment["~orpc"].outputSchema!.parse({
    threadId: row.id, view: "input", attempts: [], tasks: [], supplements: [], resultAccess: "available",
    run: { id: "run-1", status: "succeeded" },
    first: { inputId: "input-1", task: prompt, attachments: [], acceptedSeq: 1, deliverySeq: 2, delivery: "delivered", sourceKind: "user" },
    inputs: [{ inputId: "input-1", prompt }],
    turns: [{ attemptId: "attempt-1", gap: null, messages: [
      { providerTurnId: "turn-1", messageId: "u1", role: "user", text: prompt },
      { providerTurnId: "turn-1", messageId: "a1", role: "assistant", text: "复核编号：North-718。只核对凭证差异，不修改原始记录。" },
    ] }],
  });
  if (!("view" in detail) || detail.view !== "input") throw new Error("Expected an input round");
  return { project: projectName, title: row.title, key: detail.first.inputId, messages: detail.turns.flatMap(turn => turn.messages) };
}
