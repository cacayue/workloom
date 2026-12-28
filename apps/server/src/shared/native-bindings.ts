import type { ProviderAdapter } from "@workloom/provider-core";

// Old rows have no driver identity. After a live replacement only bindings created
// by the replacement are eligible, including when a cached session was evicted.
const replacements = new WeakMap<ProviderAdapter, Map<string, string>>();

export function restrictBindings(adapter: ProviderAdapter, compatible?: ProviderAdapter) {
  const bindings = compatible ? replacements.get(compatible) : new Map<string, string>();
  if (bindings) replacements.set(adapter, bindings);
}

export function acceptsBinding(adapter: ProviderAdapter, threadId: string, nativeId: string) {
  const bindings = replacements.get(adapter);
  return !bindings || bindings.get(threadId) === nativeId;
}

export function rememberBinding(adapter: ProviderAdapter, threadId: string, nativeId: string) {
  replacements.get(adapter)?.set(threadId, nativeId);
}
