import type { ServerProviderUsageLimits, ServerProviderUsageWindow } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import type { CodexAppServerClient } from "../app-server-client.ts";
import type { ClientRequestResponsesByMethod } from "../protocol.ts";
import { nowIso } from "./session-events.ts";

export function mapLimits({ rateLimits, rateLimitsByLimitId }: ClientRequestResponsesByMethod["account/rateLimits/read"]): ServerProviderUsageLimits {
  const windows: ServerProviderUsageWindow[] = [];
  const groups = new Map([[rateLimits.limitId ?? "codex", rateLimits]]);
  for (const [key, group] of Object.entries(rateLimitsByLimitId ?? {})) groups.set(group.limitId ?? key, group);
  for (const [id, group] of groups) {
    for (const slot of ["primary", "secondary"] as const) {
      const window = group[slot];
      if (!window) continue;
      const { usedPercent, windowDurationMins: minutes, resetsAt } = window;
      const kind = minutes === 10080 ? "weekly" : minutes === 43200 ? "monthly" : minutes && minutes <= 1440 ? "session" : "other";
      const duration = minutes ? (minutes % 60 ? minutes + " min" : minutes / 60 + " h") : slot;
      windows.push({ id: id + ":" + slot, label: (group.limitName ?? id) + " · " + duration, kind, usedPercent,
        ...(minutes != null && { windowDurationMins: minutes }),
        ...(resetsAt != null && { resetsAt: new Date(resetsAt * 1000).toISOString() }) });
    }
  }
  return { checkedAt: nowIso(), windows };
}

export function readLimits(client: CodexAppServerClient) {
  return client.request("account/rateLimits/read", {}).pipe(
    Effect.timeout("1 second"),
    Effect.match({
      onSuccess: mapLimits,
      onFailure: (error): ServerProviderUsageLimits => ({
        checkedAt: nowIso(), windows: [],
        unavailable: { reason: "code" in error && error.code === -32601 ? "unsupported" : "probeFailed", message: error.message },
      }),
    }),
  );
}
