import { groupUsageEntries, aggregateAttemptUsages, attemptUsageSchema, type UsageAggregate, usageSummaryResponseSchema } from "@workloom/contracts";
import type { UsageFilter } from "./usage-panel";

export type State = "unpriced" | "default" | "empty" | "unknown" | "warning" | "loading" | "error" | "long";
export const accounts = [
  { instanceId: "codex", driver: "codex", displayName: "Codex" },
  { instanceId: "pi", driver: "pi", displayName: "Pi Coding Agent" },
];
export function summary(state: State, filter: UsageFilter, now: number) {
  const long = state === "long" ? " · " + "research-workspace-".repeat(9) : "";
  const date = (hours: number) => new Date(now + hours * 3600000).toISOString();
  const checkedAt = date(0);
  const providers = state === "empty" ? [] : accounts.filter(p => !filter.instanceId || p.instanceId === filter.instanceId)
    .map(p => ({ ...p, displayName: p.displayName + long }));
  const days = { "24h": 1, "7d": 7, "30d": 30, "90d": 90, all: 90 }[filter.range];
  const entries = Array.from({ length: days }, (_, i) => days - i - 1).flatMap(day =>
    providers.flatMap(provider => {
      const codex = provider.driver === "codex";
      const models = codex ? ["gpt-5.4", "gpt-5.4-mini", "gpt-5.3-codex"] : ["claude-sonnet-4-6", "gemini-3-pro"];
      return models.flatMap((model, index) => {
        if (filter.scope === "thread" && (!codex || index > 0)) return [];
        const n = Math.round((3 + Math.cos(day * (codex ? 1.7 : 2.4)) + Math.sin(day + index)) * (codex ? 195 : 130) / (index + 1));
        const createdAt = date(-day * 24);
        return [{ attemptId: day + "-" + model, provider, model: model + long, createdAt, threadId: "thread-" + model,
          usage: state === "unknown" ? null : attemptUsageSchema.parse({
            status: "known", inputTokens: 18240 * n, outputTokens: 3600 * n, cachedReadTokens: 11000 * n, cacheIncludedInInput: true,
            ...(state === "unpriced" ? { costSource: "unknown", costUsd: null } :
              { costSource: "estimated", estimateBasis: "USD 2 / 1M input · USD 8 / 1M output", costUsd: 0.06528 * n }), updatedAt: createdAt,
          }) }];
      });
    }));
  const byProvider = (rows: typeof entries) => [...groupUsageEntries(rows, row => row.provider)].map(([provider, group]) =>
    ({ ...provider, usage: aggregateAttemptUsages(group) }));
  return usageSummaryResponseSchema.parse({
    totals: aggregateAttemptUsages(entries), byProvider: byProvider(entries),
    byDay: [...groupUsageEntries(entries, row => row.createdAt.slice(0, 10))].map(([day, group]) =>
      ({ date: day, totals: aggregateAttemptUsages(group), byProvider: byProvider(group) })),
    byModel: [...groupUsageEntries(entries, row => row.model)].map(([model, group]) =>
      ({ model, ...group[0]!.provider, usage: aggregateAttemptUsages(group) })).sort((a,b) => (b.usage.totalTokens ?? 0) - (a.usage.totalTokens ?? 0)),
    byRun: entries.slice(-50).reverse().map(row => ({ runId: row.attemptId, threadId: row.threadId, instanceId: row.provider.instanceId,
      model: row.model, createdAt: row.createdAt, usage: aggregateAttemptUsages([row]) })),
    providerLimits: providers.map(p => ({ ...p, status: "ready", auth: { status: "authenticated" },
      usageLimits: state === "warning" && p.driver === "pi" ? { checkedAt, windows: [], unavailable: { reason: "probeFailed" } } :
        { checkedAt, windows: [
          { id: "primary", kind: "session", label: "5-hour", usedPercent: state === "warning" ? 96 : 33, resetsAt: date(3.5) },
          { id: "secondary", kind: "weekly", label: "Weekly", usedPercent: p.driver === "pi" ? 48 : 62, resetsAt: date(159) },
        ] } })),
  });
}

// Readings from the isolated 7-day window. Dec 24 has no observation; the child is priced separately.
function reading(totalTokens: number | null, attemptCount = 1, knownTokensCount = 1, knownCostCount = 0, costUsd: number | null = null) {
  return {
    totalTokens, attemptCount, knownTokensCount, unknownTokensCount: attemptCount - knownTokensCount,
    inputTokens: totalTokens === null ? null : totalTokens * 4 / 5, cachedReadTokens: totalTokens === null ? null : 0, outputTokens: totalTokens === null ? null : totalTokens / 5,
    costUsd, reportedUsd: null, estimatedUsd: costUsd, knownCostCount, unknownCostCount: attemptCount - knownCostCount, hasUnknownTokens: knownTokensCount < attemptCount,
    hasUnknownCost: knownCostCount < attemptCount, hasEstimatedCost: costUsd !== null,
    estimateBases: costUsd === null ? [] : ["E fixture 0.002 USD/token"],
  };
}

export function isolatedUsage(cost: boolean, childTokens: number | null = 30) {
  const provider = (driver: string, displayName: string, usage: UsageAggregate) => ({ instanceId: driver, driver, displayName, usage });
  const pi = provider("pi", "Pi", reading(100));
  const codex = (usage: UsageAggregate) => provider("codex", "Codex", usage);
  const known = childTokens === null ? 0 : 1;
  const child = provider("antigravity", "Antigravity", reading(null, 1, known, known));
  const priced = provider("antigravity", "Antigravity", reading(childTokens, 1, known, known, childTokens === null ? null : childTokens * 0.002));
  return usageSummaryResponseSchema.parse({
    totals: cost ? priced.usage : reading(480, 8, 3 + known, known), byProvider: cost ? [priced] : [child, codex(reading(380, 6, 2)), pi],
    byDay: cost ? [{ date: "2026-12-25", byProvider: [priced], totals: priced.usage }] : [
      { date: "2026-12-23", byProvider: [pi, codex(reading(150, 5))], totals: reading(250, 6, 2) },
      { date: "2026-12-25", byProvider: [child, codex(reading(230))], totals: reading(230, 2, 1 + known, known) },
    ],
    byModel: cost ? [{ ...priced, model: "unknown" }] : [
      { ...codex(reading(230)), model: "parent-X" },
      { ...codex(reading(150, 5)), model: "unknown" },
      { ...pi, model: "mixed" },
      { ...child, model: "unknown" },
    ],
    byRun: [], providerLimits: [],
  });
}

export function isolatedCoverage({ single = false, childTokens = 30, long = false }: {
  single?: boolean; childTokens?: number | null; long?: boolean;
} = {}) {
  const attempt = {
    attemptId: long ? "attempt-76c30c99-77b1-4559-9b45-bb32c5dac4af" : "E",
    instanceId: "antigravity",
    runId: "run-E", threadId: "uncertain-sub", inputId: "in-run-E", projectId: "Q", requestedModel: "requested-X",
    actualModel: long ? "example-labs-extended-context-2026-12" : null,
    dispatchedAt: "2026-12-25T16:11:26.538Z", outcome: "completed",
    issues: [...(long ? [] : ["model_unknown"]), ...(single ? [] : ["parent_scope_unknown"])],
    usage: isolatedUsage(true, childTokens).totals,
    sessionCosts: [
      { amount: 0.4, currency: "USD", at: "2026-12-25T16:53:42.438Z" },
      { amount: 7.6, currency: "EUR", at: "2026-12-25T16:53:42.439Z" },
      { amount: 0.55, currency: "USD", at: "2026-12-25T16:53:42.439Z" },
    ],
  };
  return usageSummaryResponseSchema.parse({
    ...isolatedUsage(single, childTokens), attempts: [attempt],
    coverage: single ? ["deleted_sources_excluded"] : ["deleted_sources_excluded", "legacy_summary_only", "parent_scope_unknown"],
  });
}

export const isolatedProviders = [
  { instanceId: "codex", displayName: "Codex" },
  { instanceId: "pi", displayName: "Pi" },
  { instanceId: "antigravity", displayName: "Antigravity" },
];

export function isolatedReadings(filter: UsageFilter, noData = false) {
  const { instanceId, range, scope } = filter;
  const now = Date.parse("2026-12-27T02:00:00Z");
  const thread = scope === "thread";
  const empty = noData || range === "24h" || (thread && instanceId && instanceId !== "codex");
  const all = isolatedCoverage({ single: instanceId === "antigravity" });
  const providerLimits = isolatedProviders.filter(p => !instanceId || p.instanceId === instanceId).map(p => ({
    ...p, driver: p.instanceId, status: "ready", auth: { status: "authenticated" },
    ...(p.instanceId === "codex" && { usageLimits: { checkedAt: new Date(now).toISOString(), windows: [], unavailable: { reason: "probeFailed" } } }),
  }));
  const coverage = ["deleted_sources_excluded"];
  if (empty) return usageSummaryResponseSchema.parse({ ...summary("empty", filter, now), coverage, providerLimits });
  if (!thread && (!instanceId || instanceId === "antigravity")) return usageSummaryResponseSchema.parse({ ...all, providerLimits });

  // In the isolated history, C · uncertain contains only the parent-X execution.
  const selected = (id: string) => id === (thread ? "codex" : instanceId);
  const byModel = all.byModel.filter(m => thread ? m.model === "parent-X" : selected(m.instanceId));
  const totals = thread ? byModel[0]!.usage : all.byProvider.find(p => selected(p.instanceId))!.usage;
  const byDay = all.byDay.flatMap(day => {
    if (thread && day.date !== "2026-12-25") return [];
    const byProvider = day.byProvider.filter(p => selected(p.instanceId));
    return byProvider.length ? [{ ...day, byProvider, totals: byProvider[0]!.usage }] : [];
  });
  if (!thread && instanceId === "codex") coverage.push("legacy_summary_only");
  return usageSummaryResponseSchema.parse({
    coverage, providerLimits, totals, byModel, byDay, byRun: [],
    byProvider: all.byProvider.filter(p => selected(p.instanceId)).map(p => ({ ...p, usage: totals })),
  });
}
