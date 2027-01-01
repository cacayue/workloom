import { isRuntimeModeAbove, type RuntimeMode } from "@workloom/contracts";
import type { MemberFollowUpAuthority } from "./ports/delegations.ts";

export function runtimeCeiling(...limits: (RuntimeMode | undefined)[]): RuntimeMode | undefined {
  return limits.reduce<RuntimeMode | undefined>((ceiling, limit) =>
    limit !== undefined && (ceiling === undefined || isRuntimeModeAbove(ceiling, limit)) ? limit : ceiling, undefined);
}

export function memberFollowUpCeiling(authority: MemberFollowUpAuthority): RuntimeMode | undefined {
  const { parentPolicy, presetRuntimeMode, legacyMode, explicitReadOnly, workspaceReadonly } = authority;
  return runtimeCeiling(parentPolicy?.runtimeMode, parentPolicy?.maxRuntimeMode, presetRuntimeMode, legacyMode,
    explicitReadOnly || workspaceReadonly ? "read-only" : undefined);
}
