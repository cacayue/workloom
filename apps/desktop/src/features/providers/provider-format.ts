import type { ServerProvider } from "@workloom/contracts";

export const providerStatusKeys = {
  ready: "statusReady",
  warning: "statusWarning",
  error: "statusError",
  disabled: "statusDisabled",
} as const satisfies Record<ServerProvider["status"], string>;

export const providerAuthKeys = {
  authenticated: "authYes",
  unauthenticated: "authNo",
  unknown: "authUnknown",
} as const satisfies Record<ServerProvider["auth"]["status"], string>;

export function formatProviderCheckedAt(value: string, locale: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale);
}

export function providerSignal(providers: readonly ServerProvider[]) {
  const enabled = providers.filter(provider => provider.enabled);
  if (enabled.some(provider => provider.status === "error")) return { tone: "danger", key: "providerError" } as const;
  if (enabled.some(provider => provider.status === "warning")) return { tone: "amber", key: "providerWarning" } as const;
  if (enabled.some(provider => provider.status === "ready")) return { tone: "sage", key: "providerReady" } as const;
  return { tone: "muted", key: "providerNone" } as const;
}
