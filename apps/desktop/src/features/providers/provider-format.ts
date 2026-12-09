import type { ServerProvider } from "@workloom/contracts";

export function providerSignal(providers: readonly ServerProvider[]) {
  const enabled = providers.filter(provider => provider.enabled);
  if (enabled.some(provider => provider.status === "error")) return { tone: "danger", key: "providerError" } as const;
  if (enabled.some(provider => provider.status === "warning")) return { tone: "amber", key: "providerWarning" } as const;
  if (enabled.some(provider => provider.status === "ready")) return { tone: "sage", key: "providerReady" } as const;
  return { tone: "muted", key: "providerNone" } as const;
}
