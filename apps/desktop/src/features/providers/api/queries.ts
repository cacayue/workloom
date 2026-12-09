import { apiQuery } from "@/api/orpc-client.ts";


export function providersQueryOptions() {
  return apiQuery.providers.list.queryOptions({
    refetchInterval: ({ state }) => state.data?.providers.some((provider) =>
      provider.enabled && provider.status === "warning" &&
      !provider.installed && provider.auth.status === "unknown" && provider.version === null
    ) ? 1_000 : false,
  });
}
