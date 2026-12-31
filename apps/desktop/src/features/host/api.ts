import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiQuery, getHostInstance, subscribeHostInstance } from "@/api/orpc-client.ts";

export function healthQueryOptions() {
  return apiQuery.health.queryOptions({
    refetchInterval: ({ state }) => state.status === "success" && state.data?.status === "ok" ? 30_000 : 1_000,
  });
}

export function useHostStatus() {
  const health = useQuery(healthQueryOptions());
  if (health.isPending) return "checking";
  return health.isSuccess && health.data.status === "ok" ? "online" : "offline";
}

export function useHostInstance() {
  return useSyncExternalStore(subscribeHostInstance, getHostInstance);
}
