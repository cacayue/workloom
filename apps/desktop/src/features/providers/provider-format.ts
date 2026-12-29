import type { ServerProvider } from "@workloom/contracts";

import { providerCheckPending } from "@/lib/provider-check";

export function providerSignal(providers: readonly ServerProvider[]) {
  const enabled = providers.filter(provider => provider.enabled);
  if (enabled.some(provider => provider.status === "error")) return { tone: "danger", key: "providerError" } as const;
  if (enabled.some(provider => provider.status === "warning" && !providerCheckPending(provider))) return { tone: "amber", key: "providerWarning" } as const;
  if (enabled.some(provider => provider.status === "ready")) return { tone: "sage", key: "providerReady" } as const;
  if (enabled.some(providerCheckPending)) return { tone: "muted", key: "providerLoading" } as const;
  return { tone: "muted", key: "providerNone" } as const;
}
