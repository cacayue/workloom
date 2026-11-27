import { api } from "@/api/orpc-client.ts";

export function refreshProviders(signal?: AbortSignal) {
  return api.providers.refresh(undefined, { ...(signal && { signal }) });
}
