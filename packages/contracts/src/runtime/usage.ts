import { oc } from "@orpc/contract";
import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { serverProviderUsageLimitsSchema } from "../provider/provider-usage-limits.ts";
import { serverProviderSchema } from "../provider/server-provider.ts";

const timestamp = z.iso.datetime({ offset: true });
const nonNegInt = z.number().int().nonnegative();
const nonNegNum = z.number().nonnegative();

export const attemptUsageSchema = z.object({
  status: z.enum(["known", "partial", "unknown"]),
  inputTokens: nonNegInt.nullable(),
  cachedReadTokens: nonNegInt.nullable(),
  outputTokens: nonNegInt.nullable(),
  cacheIncludedInInput: z.union([z.boolean(), z.literal("unknown")]),
  costUsd: nonNegNum.nullable(),
  costSource: z.enum(["reported", "estimated", "unknown"]),
  estimateBasis: z.string().min(1).exactOptional(),
  updatedAt: timestamp,
});

export type AttemptUsage = DeepReadonly<z.infer<typeof attemptUsageSchema>>;

export const usageAggregateSchema = z.object({
  runCount: nonNegInt.exactOptional(),
  failedAttemptCount: nonNegInt.exactOptional(),
  reportedUsd: nonNegNum.nullable().exactOptional(),
  estimatedUsd: nonNegNum.nullable().exactOptional(),
  attemptCount: nonNegInt,
  knownTokensCount: nonNegInt,
  unknownTokensCount: nonNegInt,
  knownCostCount: nonNegInt,
  unknownCostCount: nonNegInt,
  inputTokens: nonNegInt.nullable(),
  cachedReadTokens: nonNegInt.nullable(),
  outputTokens: nonNegInt.nullable(),
  totalTokens: nonNegInt.nullable(),
  costUsd: nonNegNum.nullable(),
  hasUnknownTokens: z.boolean(),
  hasUnknownCost: z.boolean(),
  hasEstimatedCost: z.boolean(),
  estimateBases: z.array(z.string()),
});

export type UsageAggregate = DeepReadonly<z.infer<typeof usageAggregateSchema>>;

export interface AttemptUsageEntry {
  readonly attemptId: string;
  readonly usage?: AttemptUsage | null | undefined;
}

export function groupUsageEntries<T extends AttemptUsageEntry, K>(entries: readonly T[], key: (entry: T) => K) {
  const groups = new Map<K, T[]>();
  for (const entry of entries) {
    const id = key(entry);
    const group = groups.get(id);
    if (group) group.push(entry);
    else groups.set(id, [entry]);
  }
  return groups;
}

/** Deduplicates by attemptId and aggregates tokens/cost without double-counting cached reads. */
export function aggregateAttemptUsages(entries: ReadonlyArray<AttemptUsageEntry>): UsageAggregate {
  const byAttempt = new Map<string, AttemptUsage | null>();
  for (const entry of entries) {
    byAttempt.set(entry.attemptId, entry.usage ?? null);
  }

  const usages = [...byAttempt.values()].filter((u): u is AttemptUsage => u != null && u.status !== "unknown");
  const totals: number[] = [];
  const costs: number[] = [];
  const bases = new Set<string>();
  let hasEstimatedCost = false;
  for (const usage of usages) {
    const { inputTokens, outputTokens, cachedReadTokens, cacheIncludedInInput, costUsd, costSource } = usage;
    if (inputTokens !== null && outputTokens !== null) {
      if (cacheIncludedInInput === true || cachedReadTokens === 0) totals.push(inputTokens + outputTokens);
      else if (cacheIncludedInInput === false && cachedReadTokens !== null) totals.push(inputTokens + outputTokens + cachedReadTokens);
    }
    if (costUsd !== null && costSource !== "unknown") {
      costs.push(costUsd);
      if (costSource === "estimated") {
        hasEstimatedCost = true;
        if (usage.estimateBasis) bases.add(usage.estimateBasis);
      }
    }
  }
  const sum = (values: (number | null)[]) => {
    const known = values.filter(value => value !== null);
    return known.length ? known.reduce((a, b) => a + b) : null;
  };
  const attemptCount = byAttempt.size;
  return {
    attemptCount, knownTokensCount: totals.length, unknownTokensCount: attemptCount - totals.length,
    knownCostCount: costs.length, unknownCostCount: attemptCount - costs.length,
    inputTokens: sum(usages.map(u => u.inputTokens)), cachedReadTokens: sum(usages.map(u => u.cachedReadTokens)),
    outputTokens: sum(usages.map(u => u.outputTokens)), totalTokens: sum(totals), costUsd: sum(costs),
    hasUnknownTokens: totals.length < attemptCount, hasUnknownCost: costs.length < attemptCount,
    hasEstimatedCost, estimateBases: [...bases],
  };
}

const runUsageItemSchema = z.object({
  runId: z.string(),
  threadId: z.string(),
  instanceId: z.string(),
  model: z.string(),
  createdAt: timestamp,
  usage: usageAggregateSchema,
});

const providerUsageItemSchema = z.object({
  instanceId: z.string(),
  driver: z.string(),
  displayName: z.string(),
  usage: usageAggregateSchema,
});

const providerLimitItemSchema = z.object({
  instanceId: z.string(),
  driver: z.string(),
  displayName: z.string(),
  status: serverProviderSchema.shape.status,
  auth: serverProviderSchema.shape.auth,
  usageLimits: serverProviderUsageLimitsSchema.exactOptional(),
});

export const usageSummaryResponseSchema = z.object({
  coverage: z.array(z.string()).exactOptional(),
  attempts: z.array(z.object({
    attemptId: z.string(), runId: z.string(), threadId: z.string(), inputId: z.string(),
    projectId: z.string().nullable(), instanceId: z.string(), requestedModel: z.string(),
    actualModel: z.string().nullable(), outcome: z.string(), dispatchedAt: timestamp,
    sessionCosts: z.array(z.object({ amount: z.number(), currency: z.string().regex(/^[A-Z]{3}$/), at: timestamp })).exactOptional(),
    issues: z.array(z.string()), usage: usageAggregateSchema,
  })).exactOptional(),
  byProject: z.array(z.object({ projectId: z.string().nullable(), usage: usageAggregateSchema })).exactOptional(),
  byThread: z.array(z.object({ threadId: z.string(), usage: usageAggregateSchema })).exactOptional(),
  totals: usageAggregateSchema,
  byProvider: z.array(providerUsageItemSchema),
  byRun: z.array(runUsageItemSchema),
  byModel: z.array(providerUsageItemSchema.omit({ displayName: true }).extend({ model: z.string() })),
  byDay: z.array(z.object({
    date: z.iso.date(),
    byProvider: z.array(providerUsageItemSchema),
    totals: usageAggregateSchema,
  })),
  providerLimits: z.array(providerLimitItemSchema),
});

export type RunUsageItem = DeepReadonly<z.infer<typeof runUsageItemSchema>>;
export type ProviderUsageItem = DeepReadonly<z.infer<typeof providerUsageItemSchema>>;
export type ProviderLimitItem = DeepReadonly<z.infer<typeof providerLimitItemSchema>>;
export type UsageSummaryResponse = DeepReadonly<z.infer<typeof usageSummaryResponseSchema>>;

const usageRangeSchema = z.enum(["24h", "7d", "30d", "90d", "all"]);
export type UsageRange = z.infer<typeof usageRangeSchema>;

export const usageContract = {
  summary: oc
    .route({ method: "GET", inputStructure: "detailed", path: "/api/usage" })
    .input(z.object({ query: z.object({
      threadId: z.string().min(1).exactOptional(),
      instanceId: z.string().min(1).exactOptional(),
      projectId: z.string().min(1).exactOptional(),
      model: z.string().min(1).exactOptional(),
      range: usageRangeSchema.exactOptional(),
      limit: z.string().exactOptional(),
    }) }))
    .output(usageSummaryResponseSchema),
};
