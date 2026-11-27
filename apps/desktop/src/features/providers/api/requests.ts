import { requestJson } from "@/api/http-client.ts";
import { providersListResponseSchema } from "./schema.ts";

export function listProviders(signal?: AbortSignal) {
  return requestJson("/api/providers", { signal, schema: providersListResponseSchema });
}

export function refreshProviders(signal?: AbortSignal) {
  return requestJson("/api/providers/refresh", { method: "POST", signal, schema: providersListResponseSchema });
}
