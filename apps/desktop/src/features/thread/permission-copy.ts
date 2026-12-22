export const permissionCopy = {
  "read-only": ["runtimeRead", "runtimeReadHint"],
  "approval-required": ["runtimeAsk", "runtimeAskHint"],
  "auto-accept-edits": ["runtimeEdit", "runtimeEditHint"],
  auto: ["runtimeAuto", "runtimeAutoHint"],
  "full-access": ["runtimeFull", "runtimeFullHint"],
} as const;
