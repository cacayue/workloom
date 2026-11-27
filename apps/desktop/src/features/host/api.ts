import { queryOptions } from "@tanstack/react-query";
import { requestJson } from "@/api/http-client.ts";
import { z } from "zod";
import type { HealthStatusResponse } from "@workloom/contracts";

const healthStatusResponseSchema = z.object({ status: z.string() }) satisfies z.ZodType<HealthStatusResponse>;

function getHealth(signal?: AbortSignal) {
  return requestJson("/healthz", { signal, schema: healthStatusResponseSchema });
}

export function healthQueryOptions() {
  return queryOptions({ queryKey: ["health"] as const, queryFn: ({ signal }) => getHealth(signal) });
}
