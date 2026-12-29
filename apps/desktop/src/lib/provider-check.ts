import type { ServerProvider } from "@workloom/contracts";

export function providerCheckPending(provider: ServerProvider) {
  return provider.enabled && provider.status === "warning" && !provider.installed &&
    provider.auth.status === "unknown" && provider.version === null && !provider.probeDiagnostic;
}
