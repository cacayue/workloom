import type { ProviderSessionEvent, ProviderTurnRef } from "@workloom/provider-core";
import { makeInsightSource, tokenCount } from "../insight-source.ts";
import type { InitializeResponse, PromptResponse, SessionUpdate } from "./protocol/compat.ts";

type WindowUpdate = Extract<SessionUpdate, { sessionUpdate: "usage_update" }>;
export function makeAcpInsights(hello: InitializeResponse | undefined, generation: string, publish: (event: ProviderSessionEvent) => void) {
  if (hello?.protocolVersion !== 1 || hello.agentInfo?.version !== "1.6.4") return;
  const sample = makeInsightSource("acp", "1.6.4 acp/1", generation);
  return {
    window(thread: string, model: string | null, { used, size }: WindowUpdate, at?: string) {
      if (!tokenCount(used) || !tokenCount(size) || !size) return;
      publish(sample(thread, model, {
        kind: "window", scope: "session", basis: "acp_usage_update", precision: "reported", unit: "token",
        used, capacity: size,
      }, at));
    },
    // One result per real RPC. The client settles duplicate responses against the same pending call.
    prompt(ref: ProviderTurnRef, model: string, response: PromptResponse) {
      const usage = response.usage;
      const counts = usage && tokenCount(usage.inputTokens) && tokenCount(usage.outputTokens) ? {
        input: usage.inputTokens, output: usage.outputTokens,
        cacheRead: tokenCount(usage.cachedReadTokens) ? usage.cachedReadTokens : null,
        cacheWrite: tokenCount(usage.cachedWriteTokens) ? usage.cachedWriteTokens : null,
        cacheReadIncludedInInput: false,
      } : null;
      const complete = counts !== null && !response.error && response.stopReason === "end_turn";
      publish(sample(ref.providerThreadId, model, {
        kind: "usage", scope: "attempt", basis: "acp_prompt_response", precision: "reported", unit: "token",
        runId: ref.runId, attemptId: ref.attemptId, coverage: complete ? "complete" : "partial",
        reason: complete ? null : "incomplete", counts,
      }));
    },
  };
}
