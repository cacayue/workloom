import { apiQuery } from "@/api/orpc-client.ts";

export function healthQueryOptions() {
  return apiQuery.health.queryOptions({
    refetchInterval: ({ state }) => state.status === "success" && state.data?.status === "ok" ? 30_000 : 1_000,
  });
}
