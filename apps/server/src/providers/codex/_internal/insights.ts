import type { ProviderTurnRef } from "@workloom/provider-core";
import { makeInsightSource, tokenCount } from "../../insight-source.ts";
import type { SessionEvents } from "./session-events.ts";

type Counters = { inputTokens: number; outputTokens: number; cachedInputTokens: number; totalTokens: number; reasoningOutputTokens: number };
type Snapshot = { total?: unknown; last: { totalTokens?: unknown; reasoningOutputTokens?: unknown; inputTokens: number; outputTokens: number; cachedInputTokens: number }; modelContextWindow?: unknown };
export function counters(value: unknown): Counters | undefined {
  if (!value || typeof value !== "object") return;
  const raw = value as Record<string, unknown>;
  const { inputTokens, outputTokens, cachedInputTokens, totalTokens, reasoningOutputTokens } = raw;
  if (tokenCount(inputTokens) && tokenCount(outputTokens) && tokenCount(cachedInputTokens) &&
      tokenCount(totalTokens) && tokenCount(reasoningOutputTokens) && cachedInputTokens <= inputTokens && reasoningOutputTokens <= outputTokens)
    return { inputTokens, outputTokens, cachedInputTokens, totalTokens, reasoningOutputTokens };
}
const same = (a: Counters, b: Counters) =>
  a.inputTokens === b.inputTokens && a.outputTokens === b.outputTokens &&
  a.cachedInputTokens === b.cachedInputTokens && a.totalTokens === b.totalTokens &&
  a.reasoningOutputTokens === b.reasoningOutputTokens;
const reset = (a: Counters, b: Counters) =>
  b.inputTokens < a.inputTokens || b.outputTokens < a.outputTokens ||
  b.cachedInputTokens < a.cachedInputTokens || b.totalTokens < a.totalTokens ||
  b.reasoningOutputTokens < a.reasoningOutputTokens;

export function makeCodexInsights(version: string | null, generation: string, publish: SessionEvents["publish"]) {
  if (version !== "0.180.0") return;
  const sample = makeInsightSource("codex", version, generation);
  let binding: string | undefined;
  let model: string | null = null;
  let fresh = false;
  let previous: Counters | undefined;
  let compaction: { turn: string; item: string; completed: boolean; sampled: boolean } | undefined;
  let counterUncertain = false;
  let uncertainPreviousTurn = false;
  let active: { turn: string; start: Counters | undefined; end: Counters } | undefined;
  return {
    bind(thread: string, actualModel: string, newlyCreated: boolean) {
      if (binding !== thread) {
        previous = undefined;
        active = undefined;
        compaction = undefined;
        fresh = newlyCreated;
        counterUncertain = false;
        uncertainPreviousTurn = false;
      }
      binding = thread;
      model = actualModel;
    },
    setModel(next: string | null) { model = next; },
    compact(thread: string, turn: string, item: string, started: boolean, at: string) {
      if (thread !== binding || ![turn, item].every(id => /^[A-Za-z0-9_-]{1,100}$/u.test(id))) return;
      const current = compaction?.turn === turn && compaction.item === item ? compaction : undefined;
      if (current && (started || current.completed)) return;
      compaction = { turn, item, completed: !started, sampled: current?.sampled ?? false };
      return publish(sample(thread, model, {
        kind: "compaction", scope: "session", basis: "codex_item", eventKey: JSON.stringify([turn, item]),
        phase: started ? "started" : "completed",
      }, at));
    },
    tokens(thread: string, turn: string, owned: boolean, usage: Snapshot, at: string) {
      const total = counters(usage.total);
      const last = counters(usage.last);
      const { modelContextWindow } = usage;
      if (thread !== binding || !total || !last) return;
      const compacted = compaction?.turn === turn && !compaction.completed && last.inputTokens === 0 && last.outputTokens === 0 && last.totalTokens > 0
        ? compaction : undefined;
      if (compacted?.sampled) return;
      const prior = previous;
      if (!compacted && prior && same(prior, total)) return; // replay of a previous turn
      if (!owned && !compacted) return;
      const restarted = !!prior && reset(prior, total);
      if (restarted) {
        // The source does not distinguish an old notification from a counter reset.
        // Neither can serve as the next turn's baseline in this generation.
        counterUncertain = true;
        return;
      }
      if (!compacted) {
        if (active?.turn === turn) active.end = total;
        else active = { turn, start: prior, end: total };
        previous = total;
      } else compacted.sampled = true;
      // On a resumed process, the first notification alone may be an old replay.
      if ((!compacted && !prior && !fresh) || !tokenCount(modelContextWindow) || !modelContextWindow) return;
      return publish(sample(thread, model, {
        kind: "window", scope: "session", basis: compacted ? "codex_compaction_estimate" : "codex_active",
        precision: compacted ? "estimated" : "reported", unit: "token",
        used: last.totalTokens, capacity: modelContextWindow,
      }, at));
    },
    finish(ref: ProviderTurnRef, completed: boolean, at: string) {
      if (ref.providerThreadId !== binding) return;
      const current = active?.turn === ref.providerTurnId ? active : undefined;
      active = undefined;
      const difference = current?.start && !counterUncertain ? {
        input: current.end.inputTokens - current.start.inputTokens,
        output: current.end.outputTokens - current.start.outputTokens,
        cacheRead: current.end.cachedInputTokens - current.start.cachedInputTokens,
        cacheWrite: null, cacheReadIncludedInInput: true,
      } : null;
      const counts = difference && difference.cacheRead <= difference.input ? difference : null;
      const reason = counterUncertain || !!(difference && !counts) ? "counter_reset" : !current ? "incomplete" : !counts ? "baseline_missing"
        : !completed || uncertainPreviousTurn ? "incomplete" : null;
      // After a loss without a new counter, a later delta may include deferred accounting.
      uncertainPreviousTurn = !current && !completed;
      return publish(sample(ref.providerThreadId, model, {
        kind: "usage", scope: "attempt", runId: ref.runId, attemptId: ref.attemptId,
        basis: "codex_total_delta", precision: "reported", unit: "token",
        coverage: reason ? "partial" : "complete", reason, counts,
      }, at));
    },
  };
}
