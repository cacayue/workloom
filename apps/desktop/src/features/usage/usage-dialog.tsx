import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ApiClientError, apiQuery } from "@/api/orpc-client";
import { UsagePanel, type UsageFilter } from "./usage-panel";

function usageQueryOptions({ range, scope, instanceId }: UsageFilter, threadId: string | undefined) {
  return apiQuery.usage.summary.queryOptions({
    networkMode: "always",
    input: { query: { range, ...(instanceId && { instanceId }), ...(scope === "thread" && threadId && { threadId }) } },
  });
}

export function UsageDialog({ threadId, providers, onOpenChange }: {
  threadId: string | undefined;
  providers: readonly { instanceId: string; displayName?: string }[];
  onOpenChange: (value: boolean) => void;
}) {
  const [filter, setFilter] = useState<UsageFilter>({ range: "7d", scope: "global", instanceId: "" });
  const usage = useQuery(usageQueryOptions(filter, threadId));
  const error = usage.error;
  const temporaryFailure = error instanceof ApiClientError &&
    (error.errorInfo.code === "Client:NetworkError" ||
      error.status === 408 || error.status === 429 || error.status === 500 ||
      error.status === 502 || error.status === 503 || error.status === 504);
  return <UsagePanel open onOpenChange={onOpenChange} filter={filter} onFilter={setFilter}
    providers={providers.map(({ instanceId, displayName }) => ({ instanceId, displayName: displayName ?? instanceId }))}
    hasThread={!!threadId} data={!usage.isError || temporaryFailure ? usage.data : undefined} failed={usage.isError}
    refreshing={usage.isFetching} refresh={() => void usage.refetch()} />;
}
