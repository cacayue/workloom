import { aggregateAttemptUsages, groupUsageEntries, type UsageAggregate } from "@workloom/contracts";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import type { ThreadReadStore } from "../../shared/ports/runtime-stores.ts";
import type { SqliteDb } from "../sqlite.ts";
import { attempts, conversationDeletions, delegations, runs, threads, usageObservations } from "./schema.ts";
import { calculateUsage } from "./usage-calculation.ts";

function sum(values: readonly (number | null)[]) {
  const known = values.filter(n => n !== null);
  return known.length ? known.reduce((a, b) => a + b) : null;
}

export function usageReport(db: SqliteDb, {
  allowedThreads, threadId, projectId, instanceId, model, range = "all", limit = 50,
}: Parameters<ThreadReadStore["usageSummary"]>[0]) {
  const days = { "24h": 1, "7d": 7, "30d": 30, "90d": 90 };
  const filter = and(isNull(conversationDeletions.threadId),
    allowedThreads && sql`${runs.threadId} in (select value from json_each(${JSON.stringify(allowedThreads)}))`,
    sql`json_extract(${runs.firstContextJson}, '$.projectId') IS ${threads.projectId}`,
    threadId ? eq(runs.threadId, threadId) : undefined,
    projectId ? eq(threads.projectId, projectId) : undefined,
    instanceId ? eq(attempts.instanceId, instanceId) : undefined,
    range === "all" ? undefined : gte(runs.createdAt, new Date(Date.now() - days[range] * 86400000).toISOString()));
  const scope = db.select({
    attemptId: attempts.id, runId: attempts.runId, threadId: runs.threadId, inputId: runs.inputId,
    projectId: threads.projectId, instanceId: attempts.instanceId, dispatchedAt: attempts.dispatchedAt,
    requestedModel: sql<string>`json_extract(${runs.firstContextJson}, '$.selection.model')`.as("requested"),
    outcome: sql<string>`coalesce(${attempts.nativeOutcome}, ${attempts.lossReason}, ${attempts.dispatchKind})`.as("outcome"),
    legacy: sql<number>`${attempts.usageJson} is not null`.as("legacy"),
    createdAt: runs.createdAt,
  }).from(attempts).innerJoin(runs, eq(runs.id, attempts.runId)).innerJoin(threads, eq(threads.id, runs.threadId))
    .leftJoin(conversationDeletions, eq(conversationDeletions.threadId, runs.threadId)).where(filter).as("scope");
  const facts = db.select({ fact: usageObservations }).from(usageObservations)
    .innerJoin(scope, eq(scope.attemptId, usageObservations.attemptId)).orderBy(usageObservations.id).all();
  const observations = groupUsageEntries(facts.map(row => row.fact), row => row.attemptId);
  const coverage = new Set<string>();
  if (db.select().from(conversationDeletions).limit(1).get()) coverage.add("deleted_sources_excluded");
  const rows = db.select().from(scope).orderBy(desc(scope.createdAt), desc(scope.runId), scope.dispatchedAt).all();
  // An Attempt-scoped counter excludes other executions. A thread counter alone cannot prove that.
  const uncertain = new Set(rows.filter(row => !observations.get(row.attemptId)?.some(f =>
    f.scope === "attempt" && f.counters !== null && f.kind !== "unknown")).map(row => row.runId));
  const separate = new Map(db.select({ parent: delegations.parentRunId, child: delegations.childThreadId })
    .from(delegations).all().filter(d => uncertain.has(d.parent)).map(d => [d.child, d.parent] as const));
  const entries = rows.map(row => {
    const facts = observations.get(row.attemptId) ?? [];
    const result = facts.length ? calculateUsage(facts) : null;
    const issues = result?.issues ?? [row.legacy ? "legacy_summary_only" : "no_observations"];
    const actualModel = result?.actualModel ?? null;
    const sessionCosts = facts.flatMap(f => f.usage.sessionCost ? [{ ...f.usage.sessionCost, at: f.at }] : []);
    return { ...row, ...(sessionCosts.length && { sessionCosts }), actualModel, model: actualModel ?? (issues.includes("mixed_models") ? "mixed" : "unknown"),
      issues, usage: result?.usage, costs: result?.costs, total: result?.totalTokens ?? null };
  }).filter(row => !model || row.model === model);
  type Rows = typeof entries;
  // Decide overlap once for the entire filtered query, before splitting by model, day or Provider.
  const selectedRuns = new Set(entries.map(row => row.runId));
  const isolated = new Set(entries.filter(row => {
    const parent = separate.get(row.threadId);
    return parent !== undefined && selectedRuns.has(parent);
  }).map(row => row.attemptId));
  function aggregate(group: Rows, detail = false): UsageAggregate {
    const runIds = new Set(group.map(row => row.runId));
    const excluded = (row: Rows[number]) => !detail && isolated.has(row.attemptId);
    const counted = group.filter(row => !excluded(row));
    const base = aggregateAttemptUsages(counted);
    const reportedUsd = sum(counted.map(row => row.costs?.reportedUsd ?? null));
    const estimatedUsd = sum(counted.map(row => row.costs?.estimatedUsd ?? null));
    // Separate billing evidence is still known, even when it cannot be added to the parent.
    const unknownCostCount = group.filter(row => row.costs?.hasUnknown ?? true).length;
    const knownTokensCount = group.filter(row => row.total !== null).length;
    return { ...base, runCount: runIds.size, attemptCount: group.length,
      failedAttemptCount: group.filter(row => ["failed", "rejected", "notSent"].includes(row.outcome)).length,
      totalTokens: sum(counted.map(row => row.total)), knownTokensCount, unknownTokensCount: group.length - knownTokensCount,
      hasUnknownTokens: knownTokensCount < group.length, reportedUsd, estimatedUsd,
      costUsd: unknownCostCount || counted.length !== group.length || (reportedUsd !== null && estimatedUsd !== null) ? null : reportedUsd ?? estimatedUsd,
      hasEstimatedCost: estimatedUsd !== null, hasUnknownCost: unknownCostCount > 0,
      knownCostCount: group.length - unknownCostCount, unknownCostCount,
      estimateBases: [...new Set(counted.flatMap(row => row.costs?.estimateBases ?? []))] };
  }
  const byInstance = (group: Rows) => new Map([...groupUsageEntries(group, row => row.instanceId)]
    .map(([id, items]) => [id, aggregate(items)] as const));
  const byModel = [...groupUsageEntries(entries, row => row.instanceId)].flatMap(([id, group]) =>
    [...groupUsageEntries(group, row => row.model)].map(([name, items]) => ({
      instanceId: id, model: name, usage: aggregate(items),
    }))).sort((a, b) => (b.usage.totalTokens ?? -1) - (a.usage.totalTokens ?? -1));
  const byRun = [...groupUsageEntries(entries, row => row.runId)].slice(0, limit).map(([runId, group]) => {
    const { threadId, createdAt, instanceId, model } = group[0]!;
    return { runId, threadId, createdAt,
      model: group.every(row => row.model === model) ? model : "mixed",
      instanceId: group.every(row => row.instanceId === instanceId) ? instanceId : "mixed", usage: aggregate(group) };
  });
  const details = entries.map(row => {
    const issues = isolated.has(row.attemptId) ? [...row.issues, "parent_scope_unknown"] : row.issues;
    for (const issue of issues) coverage.add(issue);
    return { ...row, issues, usage: aggregate([row], true) };
  });
  return { totals: aggregate(entries), byInstance: byInstance(entries), byRun, byModel,
    attempts: details, coverage: [...coverage],
    byProject: [...groupUsageEntries(entries, row => row.projectId)].map(([projectId, group]) => ({ projectId, usage: aggregate(group) })),
    byThread: [...groupUsageEntries(entries, row => row.threadId)].map(([threadId, group]) => ({ threadId, usage: aggregate(group) })),
    byDay: [...groupUsageEntries(entries, row => row.createdAt.slice(0, 10))].sort(([a], [b]) => a.localeCompare(b))
      .map(([date, group]) => ({ date, totals: aggregate(group), byInstance: byInstance(group) })) };
}
