import { resolveDelegationDisplayState } from "@/lib/delegation-format";
import type { DelegationSummary, DelegationResultMeta } from "@workloom/contracts";
import type { TFunction } from "i18next";
import { getProviderSnapshotUnavailableReason, executionTargetKey, isMaintenanceCommand, isReasoningOptionId, normalizeModelSelection, type SettingsSnapshot, type FirstExecutionContext, type ModelSelection, type ProviderOptionSelectionValue, type ProviderOptionDescriptor, type Project, type ServerProvider, type ServerProviderModel, type ThreadInput, type WorktreeSlotView } from "@workloom/contracts";
import { restoreModelOptions } from "./draft-store";

export function findReasoningDescriptor(
  model: ServerProviderModel | undefined,
): Extract<ProviderOptionDescriptor, { type: "select" }> | undefined {
  return model?.capabilities?.optionDescriptors?.find(
    (descriptor): descriptor is Extract<ProviderOptionDescriptor, { type: "select" }> =>
      descriptor.type === "select" && (descriptor.role === "reasoning" || isReasoningOptionId(descriptor.id)),
  );
}

export function boundMember(tasks: readonly DelegationSummary[], binding: DelegationResultMeta) {
  return tasks.find(task => task.id === binding.delegationId && task.boundRunId === binding.boundRunId &&
    task.boundAttemptId === binding.boundAttemptId);
}

export function toQueueTrayItems(queued: readonly ThreadInput[], ctx: FirstExecutionContext | undefined,
  t: TFunction<"workbench">, tasks: readonly DelegationSummary[] = []) {
  const steerUnavailableReason = t("queueSteerUnavailable");
  return queued.map(item => ({
    ...item,
    ...(item.sourceKind === "delegation_result" && {
      promptFragments: undefined,
      prompt: item.delegationResults.map(binding => {
        const task = boundMember(tasks, binding);
        if (!task) return t("reviewNotice");
        return [resolveDelegationDisplayState(task, t, "task", [], false).label, task.title || task.role || t("queueMember")].join(" · ");
      }).join(" / "),
    }),
    needsModel: item.sourceKind === "user" && !item.selection,
    attachmentCount: item.attachments.length,
    ...(item.references?.length || item.executionMentions?.length || isMaintenanceCommand(item.prompt) || !item.selection || !ctx || executionTargetKey(item.selection) !== executionTargetKey(ctx.selection)
      || item.policy?.runtimeMode !== ctx.policy.runtimeMode
      || item.policy?.interactionMode !== ctx.policy.interactionMode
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
  return getProviderSnapshotUnavailableReason(provider) ? [] : provider.models;
}

export function unsupportedOptions(selection: ModelSelection | undefined, model: ServerProviderModel | undefined) {
  if (model?.optionsPending) return [];
  return selection?.options?.filter(entry => {
    const option = model?.capabilities?.optionDescriptors?.find(item => item.id === entry.id);
    return option?.type === "boolean" ? typeof entry.value !== "boolean" :
      !option?.options.some(choice => choice.id === entry.value);
  }) ?? [];
}

// Never normalize a stale choice into a different value before the user can correct it.
export function resolveOptions(selection: ModelSelection, model: ServerProviderModel | undefined) {
  // Keep the explicit value until the Host can validate this model’s own descriptor.
  if (model?.optionsPending || unsupportedOptions(selection, model).length) return selection;
  return normalizeModelSelection(selection, model);
}

export function selectDefaultModel(providers: readonly ServerProvider[], settings?: SettingsSnapshot["settings"], projectId?: string | null): ModelSelection | undefined {
  const configured = (projectId ? settings?.projectOverrides[projectId]?.defaultModelSelection : null)
    ?? settings?.defaultModelSelection;
  if (configured) return configured;
  const provider = providers.find(item => readyModels(item).length);
  if (!provider) return;
  const models = readyModels(provider);
  const model = models.find(item => item.isDefault) ?? models[0];
  if (model) return restoreModelOptions({ instanceId: provider.instanceId, model: model.slug });
}

export function formatOptionLabel(option: ProviderOptionDescriptor, t: TFunction<"workbench">) {
  if (option.id === "serviceTier") return t("serviceTier");
  if (option.type === "select" && (option.role === "reasoning" || isReasoningOptionId(option.id))) return t("reasoningEffort");
  return option.label;
}

const reasoningLabels = { low: "effortLow", medium: "effortMedium", high: "effortHigh", xhigh: "effortXhigh", max: "effortMax" } as const;
export function formatOptionValue(id: string, value: ProviderOptionSelectionValue, descriptor: ProviderOptionDescriptor | undefined, t: TFunction<"workbench">) {
  if (typeof value === "boolean") return t(value ? "optionOn" : "optionOff");
  if (isReasoningOptionId(id) && Object.hasOwn(reasoningLabels, value)) return t(reasoningLabels[value as keyof typeof reasoningLabels]);
  if (id === "serviceTier" && (value === "default" || value === "priority")) return t(value === "default" ? "optionDefault" : "priorityTier");
  return descriptor?.type === "select" ? descriptor.options.find(option => option.id === value)?.label ?? value : value;
}
