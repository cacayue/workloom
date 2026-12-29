import type { ConversationInsightSample } from "@workloom/contracts";
import type { ProviderSessionEvent, ProviderTurnRef } from "@workloom/provider-core";
import { makeInsightSource, tokenCount } from "../insight-source.ts";
import type { Frame } from "./rpc.ts";

function statsObject(value: unknown): Frame | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Frame : undefined;
}

export function makePiInsights(version: string | undefined, generation: string, thread: string, model: string, publish: (event: ProviderSessionEvent) => void) {
  if (version !== "1.11.0") return;
  const sample = makeInsightSource("pi", version, generation);
  let compactionKey: string | undefined;
  const window = (used: number | null, capacity: number | null) => publish(sample(thread, model, {
    kind: "window", scope: "session", basis: "pi_context_estimate", precision: "estimated", unit: "token", used, capacity,
  }));
  const readWindow = (stats: Frame | undefined) => statsObject(stats?.contextUsage);
  return {
    get compactionKey() { return compactionKey; },
    compact(key: string) {
      if (key === compactionKey) return;
      compactionKey = key;
      publish(sample(thread, model, {
        kind: "compaction", scope: "session", eventKey: key, phase: "completed", basis: "pi_entry",
      }));
      window(null, null);
    },
    finish(ref: ProviderTurnRef, before: Frame, after: Frame | undefined, completed: boolean, compacted: boolean) {
      const keys = ["input", "output", "cacheRead", "cacheWrite"] as const;
      const a = statsObject(before.tokens);
      const b = statsObject(after?.tokens);
      let counts: Extract<ConversationInsightSample, { kind: "usage" }>["counts"] = null;
      let reason: Extract<ConversationInsightSample, { kind: "usage" }>["reason"] =
        compacted ? "compaction_in_interval" : completed ? null : "incomplete";
      if (!a || !keys.every(key => tokenCount(a[key]))) reason = "baseline_missing";
      else if (!b || !before.sessionId || before.sessionId !== after?.sessionId || !keys.every(key => tokenCount(b[key]))) reason = "incomplete";
      else {
        const diff = keys.map(key => Number(b[key]) - Number(a[key]));
        if (diff.some(n => n < 0)) reason = "counter_reset";
        else if (diff.some(n => n > 0)) {
          counts = {
            input: diff[0]!, output: diff[1]!, cacheRead: diff[2]!, cacheWrite: diff[3]!, cacheReadIncludedInInput: false,
          };
        } else reason ??= "incomplete"; // no billing receipt for an aborted or handled prompt
      }
      publish(sample(thread, model, {
        kind: "usage", scope: "attempt", basis: "pi_session_delta", precision: "reported", unit: "token",
        runId: ref.runId, attemptId: ref.attemptId, coverage: reason ? "partial" : "complete", reason, counts,
      }));
      if (!after || after.sessionId !== before.sessionId) return;
      const context = readWindow(after);
      const prior = readWindow(before);
      const capacity = context?.contextWindow;
      const used = context?.tokens;
      if (!tokenCount(capacity) || !capacity || (used !== null && !tokenCount(used))) return;
      if (!counts && used === prior?.tokens && capacity === prior?.contextWindow) return;
      window(used, capacity);
    },
  };
}
