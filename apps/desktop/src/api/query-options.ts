import { queryOptions } from "@tanstack/react-query";
import { queryKeys } from "./query-client.ts";
import { getHealth } from "./health.ts";
import { listProviders } from "./providers.ts";

export function healthQueryOptions() {
  return queryOptions({ queryKey: queryKeys.health, queryFn: ({ signal }) => getHealth(signal) });
}

export function providersQueryOptions() {
  return queryOptions({ queryKey: queryKeys.providers, queryFn: ({ signal }) => listProviders(signal) });
}
