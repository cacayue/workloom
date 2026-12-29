import type { QueryClient } from "@tanstack/react-query";
import { isAccessDenied } from "./member-access";
import { apiQuery } from "./orpc-client";
import type { UsageRange } from "@workloom/contracts";

export interface UsageFilter {
  range: UsageRange;
  instanceId: string;
  scope: "global" | "thread";
}

export function invalidateUsage(client: QueryClient) {
  return client.invalidateQueries({ queryKey: apiQuery.usage.summary.key() });
}

export function usageQueryOptions({ range, scope, instanceId }: UsageFilter, threadId: string | undefined) {
  return apiQuery.usage.summary.queryOptions({
    networkMode: "always",
    // Keep previously read totals available across offline dialog reopens.
    ...(scope === "global" && { gcTime: Infinity }),
    retry: (count, error) => !isAccessDenied(error) && count < 1,
    input: { query: { range, ...(instanceId && { instanceId }), ...(scope === "thread" && threadId && { threadId }) } },
  });
}
