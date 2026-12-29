import type { RuntimeMode } from "@workloom/contracts";

export const permissionCopy = {
  "read-only": ["runtimeRead", "runtimeReadHint"],
  "approval-required": ["runtimeAsk", "runtimeAskHint"],
  "auto-accept-edits": ["runtimeEdit", "runtimeEditHint"],
  auto: ["runtimeAuto", "runtimeAutoHint"],
  "full-access": ["runtimeFull", "runtimeFullHint"],
} as const;

export function inputPermissionLabel(mode: RuntimeMode, short = false) {
  if (mode === "auto") return short ? "policyAutoShort" : "policyCodex";
  if (mode === "auto-accept-edits") return short ? "policyUserShort" : "policyUser";
  if (mode === "approval-required") return "policyAsk";
  return permissionCopy[mode][0];
}
