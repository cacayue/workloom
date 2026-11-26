import { requestJson } from "./http-client.ts";
import { healthStatusResponseSchema } from "./schemas/health.ts";

export function getHealth(signal?: AbortSignal) {
  return requestJson("/healthz", { signal, schema: healthStatusResponseSchema });
}
