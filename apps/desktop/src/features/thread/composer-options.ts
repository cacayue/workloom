import type { TFunction } from "i18next";
import { isMaintenanceCommand, isReasoningOptionId, normalizeModelSelection, type FirstExecutionContext, type ModelSelection, type ProviderOptionSelectionValue, type ProviderOptionDescriptor, type Project, type ServerProvider, type ThreadInput, type WorktreeSlotView } from "@workloom/contracts";
import { restoreModelOptions } from "./draft-store";

export function toQueueTrayItems(queued: readonly ThreadInput[], ctx: FirstExecutionContext | undefined, steerUnavailableReason: string) {
  return queued.map(item => ({
    ...item,
    attachmentCount: item.attachments.length,
    ...(isMaintenanceCommand(item.prompt) || (item.selection && item.selection.instanceId !== ctx?.selection.instanceId)
      || (item.policy?.runtimeMode && item.policy.runtimeMode !== ctx?.policy.runtimeMode)
      || (item.policy?.interactionMode && item.policy.interactionMode !== ctx?.policy.interactionMode)
      ? { steerDisabledReason: steerUnavailableReason }
      : {}),
  }));
}

export function slotLabel(slot: WorktreeSlotView, t: TFunction<"workbench">) {
  return slot.git?.branch ?? (slot.git?.head ? t("detachedHead", { ref: slot.git.head.slice(0, 8) }) : slot.checkoutPath.split(/[\\/]/).at(-1) || slot.checkoutPath);
}

export function usableSlot(slot: WorktreeSlotView, project: Project) {
  return project.repositoryIdentity === null || !!slot.git && !slot.git.prunable;
}

export function readyModels(provider: ServerProvider) {
  return provider.status === "ready" && provider.installed && provider.enabled ? provider.models : [];
}

export function selectDefaultModel(providers: readonly ServerProvider[]): ModelSelection | undefined {
  const ready = providers.filter(provider => readyModels(provider).length);
  const provider = ready.find(provider => provider.driver === "codex") ?? ready[0];
  if (!provider) return;
  const models = readyModels(provider);
  const model = models.find(item => item.isDefault) ?? models[0];
  if (model) return normalizeModelSelection(restoreModelOptions({ instanceId: provider.instanceId, model: model.slug }), model);
}

const reasoningLabels = { low: "effortLow", medium: "effortMedium", high: "effortHigh", xhigh: "effortXhigh", max: "effortMax" } as const;
export function formatOptionValue(id: string, value: ProviderOptionSelectionValue, descriptor: ProviderOptionDescriptor | undefined, t: TFunction<"workbench">) {
  if (typeof value === "boolean") return t(value ? "optionOn" : "optionOff");
  if (isReasoningOptionId(id) && Object.hasOwn(reasoningLabels, value)) return t(reasoningLabels[value as keyof typeof reasoningLabels]);
  if (id === "serviceTier" && (value === "default" || value === "priority")) return t(value === "default" ? "optionDefault" : "priorityTier");
  return descriptor?.type === "select" ? descriptor.options.find(option => option.id === value)?.label ?? value : value;
}
