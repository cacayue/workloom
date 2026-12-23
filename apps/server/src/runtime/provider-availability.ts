import { isMcpReachable } from "../shared/mcp-reachability.ts";
import { getProviderSnapshotUnavailableReason } from "@workloom/contracts";
import { Effect } from "effect";
import {
  mergeModelOptionSelection,
  type ModelSelection,
  type PresetRepairPath,
  type ProviderCapabilities,
  type ProviderOptionSelections,
  type ServerProvider,
  type TargetResolutionIssue,
  type TargetResolutionOverride,
  type TargetResolutionPresetSnapshot,
} from "@workloom/contracts";
import type { ProviderInstance } from "@workloom/provider-core";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";

export interface TargetResolutionProviderRegistry {
  readonly resolveAdapter: (typeof ProviderRegistry.Service)["resolveAdapter"];
  readonly resolveModel: (typeof ProviderRegistry.Service)["resolveModel"];
  readonly listSnapshots: (typeof ProviderRegistry.Service)["listSnapshots"];
  readonly composer?: (typeof ProviderRegistry.Service)["composer"];
}

export interface MergedSelectionCandidate {
  readonly selection: {
    readonly instanceId: string;
    readonly model?: string;
    readonly options?: ProviderOptionSelections;
  };
  readonly duplicateOptionIds: readonly string[];
}

export interface DriverSelectionVerification {
  readonly resolvedSelection?: ModelSelection;
  readonly capabilities?: ProviderCapabilities;
  readonly snapshot?: ServerProvider;
  readonly instance?: ProviderInstance;
  readonly issues: TargetResolutionIssue[];
}

function findDuplicateOptionIds(options: ProviderOptionSelections | undefined): string[] {
  if (!options?.length) return [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const option of options) {
    if (seen.has(option.id)) duplicates.add(option.id);
    else seen.add(option.id);
  }
  return [...duplicates];
}

/** Merge selection in precedence order: explicit override > preset > inherited. */
export function mergeSelectionInputs(
  explicit: TargetResolutionOverride | undefined,
  preset: TargetResolutionPresetSnapshot | undefined,
  inherited: ModelSelection,
): MergedSelectionCandidate {
  const base = preset?.selection ?? inherited;
  const override = explicit?.selection;
  const instanceId = override?.instanceId ?? base.instanceId;
  const sameInstance = instanceId === base.instanceId;

  if (!sameInstance) {
    return {
      selection: {
        instanceId,
        ...(override?.model !== undefined && { model: override.model }),
        ...(override?.options !== undefined && { options: override.options }),
      },
      duplicateOptionIds: findDuplicateOptionIds(override?.options),
    };
  }

  const model = override?.model ?? base.model;
  if (override?.model !== undefined && override.model !== base.model) {
    return {
      selection: {
        instanceId,
        model,
        ...(override.options !== undefined && { options: override.options }),
      },
      duplicateOptionIds: findDuplicateOptionIds(override.options),
    };
  }

  const duplicateOptionIds = [
    ...findDuplicateOptionIds(base.options),
    ...findDuplicateOptionIds(override?.options),
  ];
  let options = base.options;
  for (const item of override?.options ?? []) {
    options = mergeModelOptionSelection(options, item.id, item.value);
  }

  return {
    selection: {
      instanceId,
      model,
      ...(options?.length && { options }),
    },
    duplicateOptionIds: [...new Set(duplicateOptionIds)],
  };
}

function validateModelOptionsAgainstDescriptors(
  model: ServerProvider["models"][number],
  options: ProviderOptionSelections | undefined,
  duplicateOptionIds: readonly string[],
  cwd: string,
  repairPath?: PresetRepairPath,
): TargetResolutionIssue[] {
  const issues: TargetResolutionIssue[] = [];
  for (const dupId of duplicateOptionIds) {
    issues.push({
      code: "option_unavailable",
      item: dupId,
      cwd,
      message: `Duplicate option '${dupId}' supplied for model '${model.slug}'`,
      repairAction: `Specify option '${dupId}' at most once for model '${model.slug}'`,
      ...(repairPath && { repairPath }),
    });
  }
  const seen = new Set(duplicateOptionIds);
  for (const option of options ?? []) {
    if (seen.has(option.id)) continue;
    seen.add(option.id);
    const descriptor = model.capabilities?.optionDescriptors?.find(d => d.id === option.id);
    if (!descriptor) {
      issues.push({
        code: "option_unavailable",
        item: option.id,
        cwd,
        message: `Option '${option.id}' is not supported by model '${model.slug}'`,
        repairAction: `Select a supported option for model '${model.slug}' or switch to a compatible model`,
        ...(repairPath && { repairPath }),
      });
      continue;
    }
    const valid = descriptor.type === "select"
      ? typeof option.value === "string" && descriptor.options.some(choice => choice.id === option.value)
      : typeof option.value === "boolean";
    if (!valid) {
      issues.push({
        code: "option_unavailable",
        item: option.id,
        cwd,
        message: `Option '${option.id}' value '${String(option.value)}' is not valid for model '${model.slug}'`,
        repairAction: `Choose a valid value for option '${option.id}' on model '${model.slug}'`,
        ...(repairPath && { repairPath }),
      });
    }
  }
  return issues;
}

export async function verifyDriverSelection(input: {
  readonly providers: TargetResolutionProviderRegistry;
  readonly candidate: MergedSelectionCandidate;
  readonly interactionMode: "default" | "plan";
  readonly cwd: string;
  readonly parentInstanceId?: string;
  readonly requireMcp?: boolean;
  readonly repairPath?: PresetRepairPath;
}): Promise<DriverSelectionVerification> {
  const { providers, candidate, interactionMode, cwd, parentInstanceId, requireMcp, repairPath } = input;
  const issues: TargetResolutionIssue[] = [];

  if (requireMcp && parentInstanceId) {
    const parentAdapter = await Effect.runPromise(providers.resolveAdapter(parentInstanceId)).catch(() => null);
    const parentCaps = parentAdapter
      ? await Effect.runPromise(parentAdapter.getCapabilities()).catch(() => null)
      : null;
    if (!parentCaps || !isMcpReachable(parentCaps)) {
      issues.push({
        code: "mcp_unavailable",
        item: parentInstanceId,
        cwd,
        message: `MCP tools are not reachable for parent instance '${parentInstanceId}'`,
        repairAction: `Enable MCP delegation support on '${parentInstanceId}' before spawning subagents`,
      });
    }
  }

  let snapshots = await Effect.runPromise(providers.listSnapshots).catch(() => [] as readonly ServerProvider[]);
  let snapshot = snapshots.find(item => item.instanceId === candidate.selection.instanceId);
  const adapter = await Effect.runPromise(providers.resolveAdapter(candidate.selection.instanceId)).catch(() => null);

  if (!adapter && (!snapshot || requireMcp)) {
    issues.push({
      code: "driver_not_registered",
      item: candidate.selection.instanceId,
      cwd,
      message: `Provider instance '${candidate.selection.instanceId}' is not registered`,
      repairAction: `Select an active registered provider instance instead of '${candidate.selection.instanceId}'`,
      ...(repairPath && { repairPath }),
    });
    return { issues };
  }

  let capabilities: ProviderCapabilities | undefined;
  if (adapter) {
    capabilities = await Effect.runPromise(adapter.getCapabilities()).catch(() => undefined);
  }

  const snapshotUnavailable = snapshot ? getProviderSnapshotUnavailableReason(snapshot) : undefined;
  if (snapshot && snapshotUnavailable !== undefined) {
    issues.push({
      code: "model_unavailable",
      item: candidate.selection.model ?? candidate.selection.instanceId,
      cwd,
      message: `Provider instance '${candidate.selection.instanceId}' is unavailable (${snapshotUnavailable})`,
      repairAction: `Ensure provider '${candidate.selection.instanceId}' is installed, authenticated, and ready`,
      ...(repairPath && { repairPath }),
    });
    return { ...(capabilities && { capabilities }), snapshot, issues };
  }

  let targetModel = candidate.selection.model;
  if (!targetModel && snapshot) {
    targetModel = (snapshot.models.find(m => m.isDefault) ?? snapshot.models[0])?.slug;
  }
  if (!targetModel) {
    issues.push({
      code: "model_unavailable",
      item: candidate.selection.instanceId,
      cwd,
      message: `No model available for provider instance '${candidate.selection.instanceId}'`,
      repairAction: `Specify an available model for provider '${candidate.selection.instanceId}'`,
      ...(repairPath && { repairPath }),
    });
    return { ...(capabilities && { capabilities }), ...(snapshot && { snapshot }), issues };
  }

  const modelSelection: ModelSelection = {
    instanceId: candidate.selection.instanceId,
    model: targetModel,
    ...(candidate.selection.options?.length && { options: candidate.selection.options }),
  };

  if (candidate.duplicateOptionIds.length > 0 && snapshot) {
    const modelDescriptor = snapshot.models.find(m => m.slug === targetModel);
    if (modelDescriptor) {
      issues.push(...validateModelOptionsAgainstDescriptors(
        modelDescriptor,
        candidate.selection.options,
        candidate.duplicateOptionIds,
        cwd,
        repairPath,
      ));
      return { ...(capabilities && { capabilities }), snapshot, issues };
    }
  }

  let resolvedFromRegistry: ModelSelection | undefined;
  try {
    const resolved = await providers.resolveModel(modelSelection, interactionMode);
    resolvedFromRegistry = resolved.selection;
    if (capabilities) capabilities = { ...capabilities, supportedRuntimeModes: resolved.supportedRuntimeModes };
  } catch (error) {
    snapshots = await Effect.runPromise(providers.listSnapshots).catch(() => snapshots);
    snapshot = snapshots.find(item => item.instanceId === candidate.selection.instanceId) ?? snapshot;

    if (error instanceof RuntimeError && error.code === "Runtime:PolicyNotAllowed") {
      issues.push({
        code: "scope_not_enforceable",
        item: interactionMode,
        cwd,
        message: `Interaction mode '${interactionMode}' is not supported by '${candidate.selection.instanceId}'`,
        repairAction: `Switch interactionMode to a mode supported by '${candidate.selection.instanceId}'`,
        ...(repairPath && { repairPath }),
      });
      return { ...(capabilities && { capabilities }), ...(snapshot && { snapshot }), issues };
    }

    const modelDescriptor = snapshot?.models.find(m => m.slug === targetModel);
    if (!snapshot || getProviderSnapshotUnavailableReason(snapshot) !== undefined || !modelDescriptor) {
      issues.push({
        code: "model_unavailable",
        item: targetModel,
        cwd,
        message: `Model '${targetModel}' is unavailable on provider '${candidate.selection.instanceId}'`,
        repairAction: `Choose an available model on '${candidate.selection.instanceId}' or refresh provider status`,
        ...(repairPath && { repairPath }),
      });
      return { ...(capabilities && { capabilities }), ...(snapshot && { snapshot }), issues };
    }

    const optionIssues = validateModelOptionsAgainstDescriptors(
      modelDescriptor,
      candidate.selection.options,
      candidate.duplicateOptionIds,
      cwd,
      repairPath,
    );
    if (optionIssues.length > 0) {
      issues.push(...optionIssues);
    } else {
      issues.push({
        code: "model_unavailable",
        item: targetModel,
        cwd,
        message: `Model '${targetModel}' could not be resolved on provider '${candidate.selection.instanceId}'`,
        repairAction: `Choose an available model on '${candidate.selection.instanceId}'`,
        ...(repairPath && { repairPath }),
      });
    }
    return { ...(capabilities && { capabilities }), snapshot, issues };
  }

  if (resolvedFromRegistry.instanceId !== modelSelection.instanceId || resolvedFromRegistry.model !== modelSelection.model) {
    issues.push({
      code: "model_unavailable",
      item: targetModel,
      cwd,
      message: `Provider '${candidate.selection.instanceId}' did not resolve requested model '${targetModel}'`,
      repairAction: `Select an available model without silent fallback`,
      ...(repairPath && { repairPath }),
    });
    return { ...(capabilities && { capabilities }), ...(snapshot && { snapshot }), issues };
  }

  const droppedOption = modelSelection.options?.find(req =>
    !resolvedFromRegistry.options?.some(actual => actual.id === req.id && actual.value === req.value));
  if (droppedOption) {
    issues.push({
      code: "option_unavailable",
      item: droppedOption.id,
      cwd,
      message: `Requested option '${droppedOption.id}=${String(droppedOption.value)}' was not preserved by model '${targetModel}'`,
      repairAction: `Use a supported option value for '${droppedOption.id}' on model '${targetModel}'`,
      ...(repairPath && { repairPath }),
    });
    return { ...(capabilities && { capabilities }), ...(snapshot && { snapshot }), issues };
  }

  let instance: ProviderInstance | undefined;
  if (providers.composer) {
    const composerInfo = await providers.composer(candidate.selection.instanceId).catch(() => undefined);
    instance = composerInfo?.instance;
    snapshot = composerInfo?.snapshot ?? snapshot;
  }

  return {
    resolvedSelection: resolvedFromRegistry,
    ...(capabilities && { capabilities }),
    ...(snapshot && { snapshot }),
    ...(instance && { instance }),
    issues,
  };
}
