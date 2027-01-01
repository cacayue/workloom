import type { ServerProvider } from "./server-provider.ts";

/** Least to most permissive; used for both ceiling checks and mode selection. */
export const RUNTIME_MODES = [
  "read-only",
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
] as const;

export type RuntimeMode = (typeof RUNTIME_MODES)[number];
export const DEFAULT_RUNTIME_MODE: RuntimeMode = "full-access";
export const DEFAULT_DRAFT_RUNTIME_MODE = "auto" satisfies RuntimeMode;
export const THREAD_RUNTIME_MODE = "read-only";

/** Whether `mode` grants the agent more than `ceiling`; no ceiling allows every mode. */
export const isRuntimeModeAbove = (mode: RuntimeMode, ceiling: RuntimeMode | undefined): boolean =>
  ceiling !== undefined && RUNTIME_MODES.indexOf(mode) > RUNTIME_MODES.indexOf(ceiling);

export const RUNTIME_POLICY_ENFORCEMENTS = ["native", "client-boundary"] as const;

export const allowedRuntimeModes = (supported: readonly RuntimeMode[], ceiling?: RuntimeMode): readonly RuntimeMode[] =>
  supported.filter(mode => !isRuntimeModeAbove(mode, ceiling));

/** Single availability oracle for provider snapshots across presets, delegation targets, member reuse, and target checks. */
export function getProviderSnapshotUnavailableReason(
  snapshot: ServerProvider,
  options?: { readonly requireModels?: boolean },
): string | undefined {
  return snapshot.unavailableReason ?? (
    !snapshot.enabled ? "disabled"
    : !snapshot.installed ? "not_installed"
    : snapshot.availability === "unavailable" ? "unavailable"
    : snapshot.status !== "ready" ? snapshot.status
    : options?.requireModels && !snapshot.models.length ? "no_models"
    : undefined
  );
}

/** ADR 0027/0028: highest executable delegation mode comes last. */
export function delegationModes(capabilities: Pick<ServerProvider, "supportedRuntimeModes" | "canEnforceReadOnly">, ceiling?: RuntimeMode) {
  return allowedRuntimeModes(RUNTIME_MODES, ceiling).filter(mode =>
    capabilities.supportedRuntimeModes?.includes(mode) === true &&
    (mode !== "read-only" || capabilities.canEnforceReadOnly === true));
}
