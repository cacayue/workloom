import { queryOptions } from "@tanstack/react-query";
import { listProviders } from "./requests.ts";

export const providersQueryKey = ["providers"] as const;

export function providersQueryOptions() {
  return queryOptions({ queryKey: providersQueryKey, queryFn: ({ signal }) => listProviders(signal) });
}
