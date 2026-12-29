import { apiQuery } from "@/api/orpc-client.ts";
import { providerCheckPending } from "@/lib/provider-check";


export function providersQueryOptions() {
  return apiQuery.providers.list.queryOptions({
    refetchInterval: ({ state }) => state.data?.providers.some(providerCheckPending) ? 1_000 : false,
  });
}
