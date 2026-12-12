import { expect, it } from "vitest";
import { aggregateAttemptUsages, attemptUsageSchema, usageContract, usageSummaryResponseSchema } from "../usage.ts";

const usage = attemptUsageSchema.parse({
  inputTokens: 20, outputTokens: 4, cachedReadTokens: 10, cacheIncludedInInput: true,
  status: "partial", costUsd: null, costSource: "unknown", updatedAt: "2026-12-12T00:00:00Z",
});

it.each([[true, 24], [false, 34], ["unknown", null]] as const)("counts cached reads once for %s", (cacheIncludedInInput, totalTokens) => {
  expect(aggregateAttemptUsages([{ attemptId: "a", usage: { ...usage, cacheIncludedInInput } }]))
    .toMatchObject({ totalTokens, hasUnknownTokens: totalTokens === null, costUsd: null, hasUnknownCost: true });
});

it("replaces repeated readings and retains estimate provenance", () => {
  expect(aggregateAttemptUsages([{ attemptId: "a", usage }, { attemptId: "a", usage: {
    ...usage, inputTokens: 40, costSource: "estimated", costUsd: 0.42, estimateBasis: "catalog",
  } }, { attemptId: "b" }])).toMatchObject({ attemptCount: 2, totalTokens: 44,
    hasEstimatedCost: true, costUsd: 0.42, estimateBases: ["catalog"], unknownTokensCount: 1, unknownCostCount: 1 });
});

it("never fills missing counters with zero", () => {
  expect(aggregateAttemptUsages([{ attemptId: "a" }, { attemptId: "b", usage: {
    ...usage, cachedReadTokens: null, cacheIncludedInInput: false,
  } }])).toMatchObject({ totalTokens: null, cachedReadTokens: null, costUsd: null, unknownTokensCount: 2 });
});

it("validates usage windows, model dimensions and UTC days", () => {
  const input = usageContract.summary["~orpc"].inputSchema!;
  for (const range of ["24h", "7d", "30d", "90d", "all"]) {
    const query = { range, instanceId: "studio" };
    expect(input.parse({ query })).toEqual({ query });
  }
  expect(input.safeParse({ query: { range: "1d" } }).success).toBe(false);
  const totals = aggregateAttemptUsages([{ attemptId: "a", usage }]);
  const result = { totals, byProvider: [], byRun: [], providerLimits: [],
    byModel: [{ instanceId: "studio", driver: "codex", model: "test", usage: totals }],
    byDay: [{ date: "2026-12-12", totals, byProvider: [] }] };
  expect(usageSummaryResponseSchema.parse(result)).toEqual(result);
  expect(usageSummaryResponseSchema.safeParse({ ...result, byDay: [{ ...result.byDay[0], date: "2026-13-12" }] }).success).toBe(false);
});
