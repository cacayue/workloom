import { useEffect, useState } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import { sidebarActivity } from "./sidebar-status";

const ACTIVITY_ORDER_KEY = "workloom:activity-order:v1";

type StoredOrder = { scope: string; ids: string[] };
type OrderState = { baseScope: string | null; ids: string[] };

function readSessionOrder(): StoredOrder | null {
  try {
    const raw = window.sessionStorage.getItem(ACTIVITY_ORDER_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { scope, ids } = parsed as { scope?: unknown; ids?: unknown };
    if (typeof scope !== "string" || !Array.isArray(ids) || !ids.every((id): id is string => typeof id === "string")) return null;
    return { scope, ids };
  } catch {
    return null;
  }
}

function writeSessionOrder(scope: string, ids: readonly string[]) {
  try {
    if (!ids.length) window.sessionStorage.removeItem(ACTIVITY_ORDER_KEY);
    else window.sessionStorage.setItem(ACTIVITY_ORDER_KEY, JSON.stringify({ scope, ids }));
  } catch {
    // Ignore storage unavailability and keep order in memory for this mount.
  }
}

export type ActivityOrderOptions = {
  persist?: boolean;
  loaded?: boolean;
  scope?: string | null;
};

// Keep order across snapshot re-sorts and same-window reloads (via sessionStorage).
// Only the unfiltered activity set changes membership; closing the window resets it.
export function useActivityOrder(threads: readonly ThreadSummary[], options?: ActivityOrderOptions) {
  const persist = options?.persist ?? false;
  const loaded = options?.loaded ?? true;
  const scope = options?.scope ?? null;
  const activeIds = threads.filter(thread => !thread.parentThreadId && sidebarActivity(thread)).map(thread => thread.id);

  const [state, setState] = useState<OrderState>(() => {
    if (!persist) return { baseScope: null, ids: activeIds };
    const saved = readSessionOrder();
    if (saved && (scope === null || saved.scope === scope)) return { baseScope: saved.scope, ids: saved.ids };
    return { baseScope: scope, ids: loaded ? activeIds : [] };
  });

  let next = state;
  if (persist && scope !== null && state.baseScope !== null && state.baseScope !== scope) {
    next = { baseScope: scope, ids: loaded ? activeIds : [] };
  } else if (loaded) {
    const fresh = new Set(activeIds);
    const ids = state.ids.filter(id => fresh.delete(id)).concat([...fresh]);
    const baseScope = scope ?? state.baseScope;
    if (baseScope !== state.baseScope || ids.length !== state.ids.length || ids.some((id, i) => state.ids[i] !== id)) {
      next = { baseScope, ids };
    }
  }
  if (next !== state) setState(next);

  useEffect(() => {
    if (!persist || !loaded || scope === null || next.baseScope !== scope) return;
    writeSessionOrder(scope, next.ids);
  }, [persist, loaded, scope, next.baseScope, next.ids]);

  return next.ids;
}
