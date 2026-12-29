import { usageSummaryResponseSchema, type ServerProvider } from "@workloom/contracts";
import type { ThreadReadStore } from "../shared/ports/runtime-stores.ts";

export function usageSummary(summary: ReturnType<ThreadReadStore["usageSummary"]>,
  snapshots: readonly ServerProvider[], filterInstance?: string) {
  const snapById = new Map(snapshots.map(item => [item.instanceId, item]));
  const providersFor = (entries: typeof summary.byInstance) => [...entries].map(([instanceId, agg]) => {
    const snap = snapById.get(instanceId);
    return {
      instanceId,
      driver: snap?.driver ?? instanceId,
      displayName: snap?.displayName ?? instanceId,
      usage: agg,
    };
  });
  const providerLimits = snapshots.filter(snap => !filterInstance || filterInstance === snap.instanceId).map(snap => ({
    instanceId: snap.instanceId,
    driver: snap.driver,
    displayName: snap.displayName ?? snap.instanceId,
    status: snap.status,
    auth: snap.auth,
    ...(snap.usageLimits ? { usageLimits: snap.usageLimits } : {}),
  }));
  return usageSummaryResponseSchema.parse({
    coverage: summary.coverage, attempts: summary.attempts, byProject: summary.byProject, byThread: summary.byThread,
    totals: summary.totals, byProvider: providersFor(summary.byInstance), byRun: summary.byRun, providerLimits,
    byModel: summary.byModel.map(row => ({ ...row, driver: snapById.get(row.instanceId)?.driver ?? row.instanceId })),
    byDay: summary.byDay.map(({ date, totals, byInstance }) => ({ date, totals, byProvider: providersFor(byInstance) })),
  });
}
