import type { ServerProvider } from "@workloom/contracts";

export const PROVIDER_STATUS_LABELS: Record<ServerProvider["status"], string> = {
  ready: "就绪 (ready)",
  warning: "警告 (warning)",
  error: "异常 (error)",
  disabled: "已禁用 (disabled)",
};

export const PROVIDER_AUTH_STATUS_LABELS: Record<ServerProvider["auth"]["status"], string> = {
  authenticated: "已认证 (authenticated)",
  unauthenticated: "未认证 (unauthenticated)",
  unknown: "未知 (unknown)",
};

export function formatProviderCheckedAt(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function providerSignal(providers: readonly ServerProvider[]) {
  const enabled = providers.filter(provider => provider.enabled);
  if (enabled.some(provider => provider.status === "error")) return { tone: "danger", label: "有 Provider 异常" } as const;
  if (enabled.some(provider => provider.status === "warning")) return { tone: "amber", label: "有 Provider 警告" } as const;
  if (enabled.some(provider => provider.status === "ready")) return { tone: "sage", label: "Provider 就绪" } as const;
  return { tone: "muted", label: "无可用 Provider" } as const;
}
