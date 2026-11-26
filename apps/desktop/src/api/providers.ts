import { requestJson } from "./http-client.ts";
import { providersListResponseSchema } from "./schemas/providers.ts";

export function listProviders(signal?: AbortSignal) {
  return requestJson("/api/providers", { signal, schema: providersListResponseSchema });
}

export function refreshProviders(signal?: AbortSignal) {
  return requestJson("/api/providers/refresh", { method: "POST", signal, schema: providersListResponseSchema });
}
