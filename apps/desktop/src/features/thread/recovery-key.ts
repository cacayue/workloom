import type { RecoveryCommandKey } from "@workloom/contracts";
import { api, getHostInstance } from "@/api/orpc-client.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RecoveryEpoch {
  readonly epoch: string | undefined;
  readonly hostInstance: string | null;
}

export async function readRecoveryEpoch(): Promise<RecoveryEpoch> {
  const health = await api.health();
  const epoch = health.status === "ok" && health.recoveryCommandEpoch && UUID.test(health.recoveryCommandEpoch)
    ? health.recoveryCommandEpoch.toLowerCase()
    : undefined;
  return { epoch, hostInstance: getHostInstance() };
}

export function createRecoveryKey(epoch: string | undefined): string | RecoveryCommandKey {
  return epoch ? Object.freeze({ epoch: epoch.toLowerCase(), id: crypto.randomUUID() }) : crypto.randomUUID();
}

export function isSameRecoveryEpoch(expected: RecoveryEpoch, current: RecoveryEpoch): boolean {
  if (!expected.epoch || !current.epoch || expected.epoch !== current.epoch) return false;
  return !expected.hostInstance || !current.hostInstance || expected.hostInstance === current.hostInstance;
}

export function loadRecoveryGuards<T>(storageKey: string): Map<string, T> {
  const result = new Map<string, T>();
  try {
    if (typeof localStorage === "undefined") return result;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return result;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return result;
    for (const [id, value] of Object.entries(parsed)) {
      if (id && value && typeof value === "object" && !Array.isArray(value)) result.set(id, value as T);
    }
  } catch {
    // Ignore unavailable or corrupt storage; in-memory guards remain active for this session.
  }
  return result;
}

export function saveRecoveryGuards<T>(storageKey: string, guards: ReadonlyMap<string, T>): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    if (guards.size === 0) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(guards)));
    return true;
  } catch {
    return false;
  }
}

// Never publish a candidate guard until the same snapshot is durable.
export function saveRecoveryGuard<T>(storageKey: string, guards: ReadonlyMap<string, T>, id: string, guard: T) {
  const next = new Map(guards).set(id, guard);
  return saveRecoveryGuards(storageKey, next) ? next : undefined;
}
