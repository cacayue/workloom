import { apiQuery } from "@/api/orpc-client.ts";

export function healthQueryOptions() {
  return apiQuery.health.queryOptions();
}
