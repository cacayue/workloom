import { getProviderSnapshotUnavailableReason, providerExecutionReasonSchema } from "@workloom/contracts";
import type { ProviderCapabilities, ProviderOptionSelections, ServerProvider } from "@workloom/contracts";

export function snapshotExecutionReason(snapshot: ServerProvider) {
  const reason = getProviderSnapshotUnavailableReason(snapshot);
  const known = providerExecutionReasonSchema.safeParse(reason).data;
  if (known === "probe_timeout" || known === "probe_interrupted" || known === "probe_failed") return known;
  if (snapshot.auth.status === "unauthenticated") return "unauthenticated";
  if (reason === undefined) return undefined;
  return known ?? (snapshot.status === "error" && snapshot.installed ? "probe_failed" : "unavailable");
}

export function executableModes(snapshot: ServerProvider, capabilities: ProviderCapabilities): ProviderCapabilities["supportedRuntimeModes"] {
  if (getProviderSnapshotUnavailableReason(snapshot, { requireModels: true })) return [];
  return capabilities.supportedRuntimeModes.filter(mode =>
    snapshot.supportedRuntimeModes?.includes(mode) === true &&
    (mode !== "read-only" || capabilities.canEnforceReadOnly === true));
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
