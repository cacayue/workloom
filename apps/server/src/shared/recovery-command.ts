import type { RecoveryCommandKey } from "@workloom/contracts";

export type RecoveryAdmission<T> =
  | { kind: "execute" | "pending" | "conflict" | "unavailable" }
  | { kind: "settled"; result: T };

const guardedPrefix = "recovery-v1:";
export function recoveryKeyId(key: string | RecoveryCommandKey) {
  return typeof key === "string"
    ? (key.startsWith(guardedPrefix) ? null : key)
    : `${guardedPrefix}${key.epoch.toLowerCase()}:${key.id.toLowerCase()}`;
}
