
export const RUNTIME_MODES = [
  "read-only",
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
] as const;

export type RuntimeMode = (typeof RUNTIME_MODES)[number];
export const DEFAULT_RUNTIME_MODE: RuntimeMode = "full-access";
export const THREAD_RUNTIME_MODE = "read-only";

const RUNTIME_MODE_RANK: Record<RuntimeMode, number> = {
  "read-only": -1,
  "approval-required": 0,
  "auto-accept-edits": 1,
  auto: 2,
  "full-access": 3,
};

/** Whether `mode` grants the agent more than `ceiling`; no ceiling allows every mode. */
export const isRuntimeModeAbove = (mode: RuntimeMode, ceiling: RuntimeMode | undefined): boolean =>
  ceiling !== undefined && RUNTIME_MODE_RANK[mode] > RUNTIME_MODE_RANK[ceiling];

export const RUNTIME_POLICY_ENFORCEMENTS = ["native", "client-boundary"] as const;
export type RuntimePolicyEnforcement = (typeof RUNTIME_POLICY_ENFORCEMENTS)[number];

export const allowedRuntimeModes = (supported: readonly RuntimeMode[], ceiling?: RuntimeMode): readonly RuntimeMode[] =>
  supported.filter(mode => !isRuntimeModeAbove(mode, ceiling));
