import type { ProviderTurnRef, ProviderUsageObservation, UsageCounters } from "@workloom/provider-core";
import { tokenCount } from "../../insight-source.ts";

export type Counters = { inputTokens: number; outputTokens: number; cachedInputTokens: number; totalTokens: number; reasoningOutputTokens: number };
export type Snapshot = { total?: unknown; last: { totalTokens?: unknown; reasoningOutputTokens?: unknown; inputTokens: number; outputTokens: number; cachedInputTokens: number }; modelContextWindow?: unknown };

export function counters(value: unknown): Counters | undefined {
  if (!value || typeof value !== "object") return;
  const raw = value as Record<string, unknown>;
  const { inputTokens, outputTokens, cachedInputTokens, totalTokens, reasoningOutputTokens } = raw;
  if (tokenCount(inputTokens) && tokenCount(outputTokens) && tokenCount(cachedInputTokens) &&
      tokenCount(totalTokens) && tokenCount(reasoningOutputTokens) && cachedInputTokens <= inputTokens && reasoningOutputTokens <= outputTokens)
    return { inputTokens, outputTokens, cachedInputTokens, totalTokens, reasoningOutputTokens };
}

export const reset = (a: Counters, b: Counters) =>
  b.inputTokens < a.inputTokens || b.outputTokens < a.outputTokens ||
  b.cachedInputTokens < a.cachedInputTokens || b.totalTokens < a.totalTokens ||
  b.reasoningOutputTokens < a.reasoningOutputTokens;

function counts(raw: Snapshot["last"]): UsageCounters {
  return {
    input: raw.inputTokens, output: raw.outputTokens, cached: raw.cachedInputTokens, cacheWrite: null,
    total: tokenCount(raw.totalTokens) ? raw.totalTokens : null,
    reasoning: tokenCount(raw.reasoningOutputTokens) ? raw.reasoningOutputTokens : null,
  };
}

// One native session per adapter. Unobserved turns break the baseline chain.
export function makeCodexUsage() {
  let baseline: { thread: string; end: Counters } | undefined;
  const snapshots = new Set<string>();
  let current: { attempt: string; last?: Counters; uncertain: boolean; model: string | null } | undefined;
  function active(ref: ProviderTurnRef) {
    if (current?.attempt !== ref.attemptId) current = { attempt: ref.attemptId, uncertain: false, model: null };
    return current;
  }
  return {
    reroute(ref: ProviderTurnRef, model: string) {
      active(ref).model = model;
    },
    observe(ref: ProviderTurnRef, raw: Snapshot): ProviderUsageObservation | undefined {
      const turn = active(ref);
      const total = counters(raw.total);
      const start = baseline?.thread === ref.providerThreadId ? baseline.end : undefined;
      const last = counts(raw.last);
      const value = total ? counts(total) : null;
      // The protocol supplies a cumulative snapshot, not a unique delta id.
      const key = value ?? last;
      const eventId = [value ? "total" : "last", key.input, key.output, key.cached, key.reasoning, key.total].join(":");
      if (snapshots.has(eventId)) return;
      snapshots.add(eventId);
      const prior = turn.last ?? start;
      if (total && prior && reset(prior, total)) turn.uncertain = true;
      if (total) turn.last = total;
      return {
        source: "codex_token_usage", eventId, actualModel: turn.model,
        kind: value ? "thread_cumulative" : "last", scope: value ? "thread" : "response",
        counters: value, last, baseline: start ? counts(start) : null,
        reason: turn.uncertain ? "counter_reset" : !value ? "incomplete" : !start ? "baseline_missing" : null,
      };
    },
    finish(ref: ProviderTurnRef) {
      const turn = active(ref);
      baseline = turn.last && !turn.uncertain ? { thread: ref.providerThreadId, end: turn.last } : undefined;
      current = undefined;
      snapshots.clear();
    },
  };
}
