import { providersContract } from "@workloom/contracts";
import { requestJson } from "@/api/http-client.ts";

export function listProviders(signal?: AbortSignal) {
  return requestJson(providersContract.list, signal);
}

export function refreshProviders(signal?: AbortSignal) {
  return requestJson(providersContract.refresh, signal);
}
