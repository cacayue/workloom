import type { AttemptUsage } from "@workloom/contracts";
import type { UsageCounters } from "@workloom/provider-core";
import type { usageObservations } from "./schema.ts";

type Observation = typeof usageObservations.$inferSelect;
const fields = ["input", "output", "cached", "cacheWrite", "total", "reasoning"] as const;

function decreased(before: UsageCounters, after: UsageCounters) {
  return fields.some(k => before[k] != null && after[k] != null && after[k] < before[k]);
}

function sum(values: (number | null)[]) {
  let result = 0;
  for (const value of values) {
    if (value === null) return null;
    result += value;
  }
  return values.length ? result : null;
}

function measure(row: Observation, start: UsageCounters | null) {
  const delta = (key: typeof fields[number]) => {
    const end = row.counters?.[key];
    const before = start ? start[key] : 0;
    return end == null || before === null ? null : end - before;
  };
  const cached = delta("cached");
  const output = delta("output");
  // ACP excludes cache reads from native input. Pi reports both cache writes and reads separately.
  const input = row.source === "acp_prompt" ? sum([delta("input"), cached ?? 0])
    : row.source === "pi_session_stats" ? sum([delta("input"), delta("cacheWrite")]) : delta("input");
  const included = row.usage.cacheIncludedInInput;
  const extra = included === true || cached === 0 ? 0 : included === false ? cached : null;
  return { input, output, cached, total: delta("total") ?? sum([input, output, extra]) };
}

// Never combine different bases: an increment stream and a cumulative receipt can cover the same work.
function readings(rows: readonly Observation[], issues: Set<string>) {
  const first = rows[0];
  if (!first) return [];
  const { source, scope, kind } = first;
  if (rows.some(r => r.source !== source || r.kind !== kind || r.scope !== scope)) {
    issues.add("mixed_counters");
    return [];
  }
  const thread = kind === "thread_cumulative" || kind === "terminal_delta";
  const supported = thread ? scope === "thread" : scope === "attempt" || (kind === "increment" && scope === "response");
  if (!source || kind === "unknown" || !supported) {
    issues.add("scope_unknown");
    return [];
  }
  const start = thread ? first.baseline : null;
  if (thread && !start) issues.add("baseline_missing");
  if (issues.has("baseline_missing") || issues.has("session_changed") || issues.has("counter_reset")) return [];
  let prior = start;
  for (const row of rows) {
    if (!row.counters || !row.eventId) {
      issues.add("incomplete");
      return [];
    }
    if (start && row.baseline && fields.some(k => start[k] !== row.baseline?.[k])) {
      issues.add("baseline_changed");
      return [];
    }
    if (kind !== "increment" && prior && decreased(prior, row.counters)) {
      issues.add("counter_reset");
      return [];
    }
    prior = row.counters;
  }
  if (kind === "increment") return rows.map(row => measure(row, null));
  const last = rows.at(-1)!;
  // Pi can report identical session counters after a rejected request; that isn't a receipt for zero tokens.
  if (kind === "terminal_delta" && last.reason === "incomplete" && last.usage.status === "unknown") return [];
  return [measure(last, start)];
}

function prices(rows: readonly Observation[], baseline: UsageCounters | null) {
  let reportedUsd: number | null = null;
  let estimatedUsd: number | null = null;
  let hasUnknown = rows.length === 0;
  const bases = new Set<string>();
  for (const row of rows) {
    const { costSource, estimateBasis } = row.usage;
    let costUsd = row.usage.costUsd;
    if (row.scope === "thread") {
      // The compatibility projection can be just the last response, not the price for the interval.
      const start = baseline?.costUsd;
      const end = row.counters?.costUsd;
      costUsd = start != null && end != null && end >= start ? end - start : null;
    }
    if (costUsd === null || costSource === "unknown") hasUnknown = true;
    else if (costSource === "reported") reportedUsd = (reportedUsd ?? 0) + costUsd;
    else {
      estimatedUsd = (estimatedUsd ?? 0) + costUsd;
      if (estimateBasis) bases.add(estimateBasis);
    }
  }
  return { reportedUsd, estimatedUsd, estimateBases: [...bases], hasUnknown };
}

/** One Attempt, in commit order. The usage_delivery index deduplicates by generation, source and native event. */
export function calculateUsage(rows: readonly Observation[]) {
  const latest = rows.at(-1);
  if (!latest) throw new Error("Expected usage observations for one attempt");
  const issues = new Set<string>();
  const models = new Set<string>();
  for (const row of rows) {
    if (row.actualModel) models.add(row.actualModel);
    if (row.reason) issues.add(row.reason);
    if (row.session !== latest.session || row.turn !== latest.turn) issues.add("session_changed");
  }
  if (!models.size) issues.add("model_unknown");
  if (models.size > 1) issues.add("mixed_models");
  const actualModel = models.size === 1 ? [...models][0]! : null;
  const counters = rows.filter(row => row.kind !== "last" && row.kind !== "model" && row.kind !== "session_cost");
  const samples = readings(counters, issues);
  const totalTokens = sum(samples.map(s => s.total));
  if (totalTokens === null) issues.add("tokens_unknown");

  // Pi prices individual responses. The session receipt measures tokens but cannot prove a billing source.
  const responses = rows.filter(r => r.source === "pi_response" && r.kind === "last");
  const charges = samples.length ? counters.slice(-samples.length).filter(r => r.source !== "pi_session_stats") : [];
  // A later recovery above the baseline cannot repair an intervening price reset.
  const baseline = counters[0]?.baseline ?? null;
  let priorCost = baseline?.costUsd;
  const invalidInterval = counters.some(row => {
    if (row.scope !== "thread") return false;
    const end = row.counters?.costUsd;
    if (priorCost == null || end == null || end < priorCost ||
        (row.baseline && row.baseline.costUsd !== baseline?.costUsd) ||
        row.usage.costSource !== counters[0]?.usage.costSource) return true;
    priorCost = end;
    return false;
  });
  const billable = responses.length
    ? responses.filter(row => row.scope === "response" && row.eventId && !issues.has("session_changed"))
    : invalidInterval ? [] : charges;
  const costs = prices(billable, baseline);
  if (responses.length && billable.length !== responses.length) costs.hasUnknown = true;
  const { reportedUsd, estimatedUsd, estimateBases } = costs;
  const costUsd = costs.hasUnknown || (reportedUsd !== null && estimatedUsd !== null) ? null : reportedUsd ?? estimatedUsd;
  const cacheModes = new Set(counters.map(r => r.usage.cacheIncludedInInput));
  const usage: AttemptUsage = {
    status: !samples.length && reportedUsd === null && estimatedUsd === null ? "unknown"
      : issues.size || costs.hasUnknown ? "partial" : "known",
    inputTokens: sum(samples.map(s => s.input)),
    outputTokens: sum(samples.map(s => s.output)),
    cachedReadTokens: sum(samples.map(s => s.cached)),
    cacheIncludedInInput: cacheModes.size === 1 ? counters[0]!.usage.cacheIncludedInInput : "unknown",
    costUsd, costSource: costUsd === null ? "unknown" : reportedUsd !== null ? "reported" : "estimated",
    ...(estimateBases.length === 1 && { estimateBasis: estimateBases[0]! }),
    updatedAt: latest.at,
  };
  return { usage, totalTokens, costs, actualModel, issues: [...issues] };
}
