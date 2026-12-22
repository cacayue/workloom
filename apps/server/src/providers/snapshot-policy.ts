import { getProviderSnapshotUnavailableReason } from "@workloom/contracts";
import type { ProviderCapabilities, ProviderOptionSelections, ServerProvider } from "@workloom/contracts";

export function executableModes(snapshot: ServerProvider, capabilities: ProviderCapabilities): ProviderCapabilities["supportedRuntimeModes"] {
  if (getProviderSnapshotUnavailableReason(snapshot, { requireModels: true })) return [];
  // Main sessions use the advertised sandbox. Delegation additionally requires
  // affirmative canEnforceReadOnly in delegationModes (ADR 0027).
  return capabilities.supportedRuntimeModes.filter(mode =>
    snapshot.supportedRuntimeModes?.includes(mode) === true &&
    (mode !== "read-only" || capabilities.canEnforceReadOnly !== false));
}

export function findInvalidModelOption(
  model: ServerProvider["models"][number],
  options: ProviderOptionSelections | undefined,
): { readonly id: string; readonly reason: "duplicate" | "unsupported" | "invalid_value"; readonly value?: string | boolean } | undefined {
  const seen = new Set<string>();
  for (const { id, value } of options ?? []) {
    if (seen.has(id)) return { id, reason: "duplicate", value };
    seen.add(id);
    const descriptor = model.capabilities?.optionDescriptors?.find(option => option.id === id);
    if (!descriptor) return { id, reason: "unsupported", value };
    const valid = descriptor.type === "select"
      ? typeof value === "string" && descriptor.options.some(choice => choice.id === value)
      : typeof value === "boolean";
    if (!valid) return { id, reason: "invalid_value", value };
  }
  return undefined;
}
