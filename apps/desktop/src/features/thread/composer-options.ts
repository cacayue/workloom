import type { TFunction } from "i18next";
import { isReasoningOptionId, type ProviderOptionSelectionValue, type ProviderOptionDescriptor, type Project, type ServerProvider, type WorktreeSlotView } from "@workloom/contracts";

export function slotLabel(slot: WorktreeSlotView, t: TFunction<"workbench">) {
  return slot.git?.branch ?? (slot.git?.head ? t("detachedHead", { ref: slot.git.head.slice(0, 8) }) : slot.checkoutPath.split(/[\\/]/).at(-1) || slot.checkoutPath);
}

export function usableSlot(slot: WorktreeSlotView, project: Project) {
  return project.repositoryIdentity === null || !!slot.git && !slot.git.prunable;
}

export function readyModels(provider: ServerProvider) {
  return provider.status === "ready" && provider.installed && provider.enabled ? provider.models : [];
}

const reasoningLabels = { low: "effortLow", medium: "effortMedium", high: "effortHigh", xhigh: "effortXhigh", max: "effortMax" } as const;
export function formatOptionValue(id: string, value: ProviderOptionSelectionValue, descriptor: ProviderOptionDescriptor | undefined, t: TFunction<"workbench">) {
  if (typeof value === "boolean") return t(value ? "optionOn" : "optionOff");
  if (isReasoningOptionId(id) && Object.hasOwn(reasoningLabels, value)) return t(reasoningLabels[value as keyof typeof reasoningLabels]);
  if (id === "serviceTier" && (value === "default" || value === "priority")) return t(value === "default" ? "optionDefault" : "priorityTier");
  return descriptor?.type === "select" ? descriptor.options.find(option => option.id === value)?.label ?? value : value;
}
