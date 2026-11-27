import { queryOptions } from "@tanstack/react-query";
import { healthContract } from "@workloom/contracts";
import { requestJson } from "@/api/http-client.ts";

export function healthQueryOptions() {
  return queryOptions({ queryKey: ["health"] as const, queryFn: ({ signal }) => requestJson(healthContract, signal) });
}
