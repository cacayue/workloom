import type { AttemptUsage } from "@workloom/contracts";
import type { ToolCallUpdate, PromptResponse } from "../acp/protocol/compat.ts";
export function outlivesPrompt(tool: ToolCallUpdate) {
  if (tool.title === "Run schedule" || tool.title === "Running schedule")
    return true;
  const data = tool.rawInput;
  return (
    tool.kind === "execute" &&
    !(
      data &&
      typeof data === "object" &&
      "IsDaemon" in data &&
      data.IsDaemon === true
    )
  );
}
// Gemini reports cache reads outside input; Workloom includes them in input.
export function projectUsage(
  sample: PromptResponse["usage"],
): AttemptUsage | undefined {
  return sample
    ? {
        status: "partial",
        inputTokens: sample.inputTokens + (sample.cachedReadTokens ?? 0),
        cachedReadTokens: sample.cachedReadTokens ?? null,
        outputTokens: sample.outputTokens,
        cacheIncludedInInput: true,
        costUsd: null,
        costSource: "unknown",
        updatedAt: new Date().toISOString(),
      }
    : undefined;
}
