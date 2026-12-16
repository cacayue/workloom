import { constants } from "node:fs";
import { access, lstat, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Effect } from "effect";
import {
  isRuntimeModeAbove,
  mergeModelOptionSelection,
  type ModelSelection,
  type PresetRepairPath,
  type PresetSkillRef,
  type ProviderCapabilities,
  type ProviderOptionSelections,
  type RefVerification,
  type RuntimeMode,
  type ServerProvider,
  type SkillVerification,
  type TargetResolutionIssue,
  type TargetResolutionOverride,
  type TargetResolutionPresetSnapshot,
} from "@workloom/contracts";
import type { ProviderInstance } from "@workloom/provider-core";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import {
  DelegationScopeError,
  resolveDelegationPolicy,
  resolveExecutionPolicy,
} from "./policy-resolver.ts";

export interface TargetResolutionProviderRegistry {
  readonly resolveAdapter: (typeof ProviderRegistry.Service)["resolveAdapter"];
  readonly resolveModel: (typeof ProviderRegistry.Service)["resolveModel"];
  readonly listSnapshots: (typeof ProviderRegistry.Service)["listSnapshots"];
  readonly composer?: (typeof ProviderRegistry.Service)["composer"];
}

export interface RequestedSkillItem {
  readonly name: string;
  readonly source: SkillVerification["source"];
  readonly scope?: string;
  readonly path?: string;
}

export interface RequestedRefItem {
  readonly ref: string;
  readonly source: RefVerification["source"];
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

const SKILL_MENTION_RE = /(?:^|\s)\$((?!\d)[\p{L}\p{N}_.-]+)/gu;

/** Extract `$skill` mentions using the same identifier boundary as skill receipts. */
function extractPromptSkillNames(prompt: string | undefined): string[] {
  if (!prompt) return [];
  const names = new Set<string>();
  for (const match of prompt.matchAll(SKILL_MENTION_RE)) {
    if (match[1]) names.add(match[1]);
  }
  return [...names];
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

export function buildRequestedSkills(
  explicitSkills: readonly PresetSkillRef[] | undefined,
  presetSkills: readonly PresetSkillRef[] | undefined,
  prompts: readonly (string | undefined)[],
  sourceCwd?: string,
): RequestedSkillItem[] {
  const items: RequestedSkillItem[] = [];
  const seenNames = new Set<string>();
  const primary = explicitSkills !== undefined
    ? explicitSkills.map(skill => ({ ...skill, source: "explicit" as const }))
    : (presetSkills ?? []).map(skill => ({ ...skill, source: "preset" as const }));

  for (const skill of primary) {
    // Older editor versions stored absolute paths. Rebase only a known source checkout.
    const path = skill.scope === "project" && skill.path && sourceCwd &&
        isAbsolute(skill.path) && isInsideRoot(sourceCwd, skill.path)
      ? relative(sourceCwd, skill.path) : skill.path;
    const key = `${skill.name}\0${skill.scope ?? ""}\0${path ?? ""}`;
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    items.push({
      name: skill.name,
      source: skill.source,
      ...(skill.scope !== undefined && { scope: skill.scope }),
      ...(path !== undefined && { path }),
    });
  }

  const primaryNames = new Set(primary.map(skill => skill.name));
  for (const prompt of prompts) {
    for (const name of extractPromptSkillNames(prompt)) {
      if (primaryNames.has(name)) continue;
      primaryNames.add(name);
      items.push({ name, source: "prompt" });
    }
  }
  return items;
}

export function buildRequestedRefs(
  explicitRefs: readonly string[] | undefined,
  presetRefs: readonly string[] | undefined,
): RequestedRefItem[] {
  const raw = explicitRefs !== undefined
    ? explicitRefs.map(ref => ({ ref, source: "explicit" as const }))
    : (presetRefs ?? []).map(ref => ({ ref, source: "preset" as const }));
  const seen = new Set<string>();
  const deduped: RequestedRefItem[] = [];
  for (const item of raw) {
    if (seen.has(item.ref)) continue;
    seen.add(item.ref);
    deduped.push(item);
  }
  return deduped;
}

function isInsideRoot(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel !== "" && !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
}

/** Verify that targetCwd exists, is a directory, and grants required access bits. */
export async function verifyTargetDirectory(
  cwd: string,
  runtimeMode?: RuntimeMode,
): Promise<{ ok: true; canonicalCwd: string } | { ok: false; reason: string }> {
  if (!cwd || !cwd.trim() || !isAbsolute(cwd)) {
    return { ok: false, reason: "Target directory must be a non-empty absolute path" };
  }
  try {
    const canonicalCwd = await realpath(cwd);
    const info = await stat(canonicalCwd);
    if (!info.isDirectory()) {
      return { ok: false, reason: "Target path is not a directory" };
    }
    const writeBit = runtimeMode !== undefined && runtimeMode !== "read-only" && runtimeMode !== "approval-required"
      ? constants.W_OK
      : 0;
    await access(canonicalCwd, constants.R_OK | constants.X_OK | writeBit);
    return { ok: true, canonicalCwd };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Target directory is inaccessible",
    };
  }
}

/** Verify relative file paths inside cwd without following symlinks outside or inside root. */
export async function verifyWorkspaceFiles(
  cwd: string,
  files: readonly string[],
  options?: { allowSymlinkInsideRoot?: boolean },
): Promise<{
  canonicalCwd: string | null;
  results: { file: string; ok: boolean; reason?: string }[];
}> {
  if (!cwd) {
    return {
      canonicalCwd: null,
      results: files.map(file => ({ file, ok: false, reason: "Target directory is empty" })),
    };
  }
  let canonicalCwd: string;
  try {
    canonicalCwd = await realpath(cwd);
    if (!(await stat(canonicalCwd)).isDirectory()) {
      return {
        canonicalCwd: null,
        results: files.map(file => ({ file, ok: false, reason: "Target path is not a directory" })),
      };
    }
  } catch {
    return {
      canonicalCwd: null,
      results: files.map(file => ({ file, ok: false, reason: "Target directory is inaccessible" })),
    };
  }

  const results: { file: string; ok: boolean; reason?: string }[] = [];
  for (const file of files) {
    if (!file || isAbsolute(file)) {
      results.push({ file, ok: false, reason: "Absolute path is not allowed" });
      continue;
    }
    const target = resolve(canonicalCwd, file);
    if (!isInsideRoot(canonicalCwd, target)) {
      results.push({ file, ok: false, reason: "Path escapes target directory" });
      continue;
    }
    try {
      const resolved = await realpath(target);
      if (!isInsideRoot(canonicalCwd, resolved)) {
        results.push({ file, ok: false, reason: "Resolved path escapes target directory" });
        continue;
      }
      if (!options?.allowSymlinkInsideRoot && resolved !== target) {
        results.push({ file, ok: false, reason: "Symlinks are not allowed" });
        continue;
      }
      if (!(await stat(resolved)).isFile()) {
        results.push({ file, ok: false, reason: "Reference is not a regular file" });
        continue;
      }
      await access(resolved, constants.R_OK);
      results.push({ file, ok: true });
    } catch {
      results.push({ file, ok: false, reason: "File is missing or unreadable" });
    }
  }
  return { canonicalCwd, results };
}

export async function verifyWorkspaceRefs(
  cwd: string,
  refs: readonly RequestedRefItem[],
  repairPath?: PresetRepairPath,
): Promise<{ verifications: RefVerification[]; issues: TargetResolutionIssue[] }> {
  if (!refs.length) return { verifications: [], issues: [] };
  const checked = await verifyWorkspaceFiles(
    cwd,
    refs.map(item => item.ref),
    { allowSymlinkInsideRoot: true },
  );
  const resolvedCwd = checked.canonicalCwd ?? cwd;
  const verifications: RefVerification[] = [];
  const issues: TargetResolutionIssue[] = [];

  for (let i = 0; i < refs.length; i++) {
    const item = refs[i]!;
    const result = checked.results[i]!;
    if (result.ok) {
      verifications.push({
        ref: item.ref,
        source: item.source,
        status: "readable",
        cwd: resolvedCwd,
      });
    } else {
      const reason = result.reason ?? "Reference file is unreadable";
      verifications.push({
        ref: item.ref,
        source: item.source,
        status: "unreadable",
        cwd: resolvedCwd,
        reason,
      });
      issues.push({
        code: "ref_unreadable",
        item: item.ref,
        cwd: resolvedCwd,
        message: `Reference '${item.ref}' is unreadable in '${resolvedCwd}': ${reason}`,
        repairAction: `Ensure '${item.ref}' exists and is readable inside '${resolvedCwd}', or remove the stale reference`,
        ...(item.source === "preset" && repairPath && { repairPath }),
      });
    }
  }
  return { verifications, issues };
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
    if (!parentCaps?.supportsMcpConfig || parentCaps.mcpToolsReachable !== true) {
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

  if (snapshot && (!snapshot.enabled || !snapshot.installed || snapshot.availability === "unavailable" || snapshot.status !== "ready")) {
    const reason = snapshot.unavailableReason ?? (!snapshot.enabled ? "disabled" : !snapshot.installed ? "not_installed" : snapshot.status);
    issues.push({
      code: "model_unavailable",
      item: candidate.selection.model ?? candidate.selection.instanceId,
      cwd,
      message: `Provider instance '${candidate.selection.instanceId}' is unavailable (${reason})`,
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
    if (!snapshot || !snapshot.enabled || !snapshot.installed || snapshot.availability === "unavailable" || snapshot.status !== "ready" || !modelDescriptor) {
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

function stricterRuntimeMode(a: RuntimeMode | undefined, b: RuntimeMode | undefined): RuntimeMode | undefined {
  if (!a) return b;
  if (!b) return a;
  return isRuntimeModeAbove(a, b) ? b : a;
}

export function verifyPermissionPolicy(input: {
  readonly mode: "delegation" | "thread";
  readonly requestedRuntimeMode?: RuntimeMode;
  readonly inheritedRuntimeMode: RuntimeMode;
  readonly maxRuntimeMode?: RuntimeMode;
  readonly slotReadonly?: boolean;
  readonly interactionMode: "default" | "plan";
  readonly capabilities?: ProviderCapabilities;
  readonly selectedOptions?: ModelSelection["options"];
  readonly modeOptionIds?: readonly string[];
  readonly cwd: string;
  readonly repairPath?: PresetRepairPath;
}): {
  readonly policy?: {
    readonly cwd: string;
    readonly runtimeMode: RuntimeMode;
    readonly interactionMode: "default" | "plan";
    readonly maxRuntimeMode?: RuntimeMode;
  };
  readonly issues: TargetResolutionIssue[];
} {
  const {
    mode, requestedRuntimeMode, inheritedRuntimeMode, maxRuntimeMode,
    slotReadonly = false, interactionMode, capabilities, selectedOptions, modeOptionIds, cwd, repairPath,
  } = input;

  if (mode === "delegation") {
    const ceiling = stricterRuntimeMode(
      stricterRuntimeMode(maxRuntimeMode, inheritedRuntimeMode),
      slotReadonly ? "read-only" : undefined,
    )!;
    if (requestedRuntimeMode && isRuntimeModeAbove(requestedRuntimeMode, ceiling)) {
      return {
        issues: [{
          code: "scope_not_enforceable",
          item: requestedRuntimeMode,
          cwd,
          message: `Requested runtimeMode '${requestedRuntimeMode}' exceeds ceiling '${ceiling}'`,
          repairAction: `Choose a runtimeMode within '${ceiling}'`,
          ...(repairPath && { repairPath }),
        }],
      };
    }
    if (!capabilities) return { issues: [] };
    try {
      const policy = resolveDelegationPolicy({
        parentRuntimeMode: ceiling,
        requestedMode: requestedRuntimeMode,
        requestedInteraction: interactionMode,
        cwd,
        capabilities,
        selectedOptions,
        modeOptionIds,
      });
      return { policy, issues: [] };
    } catch (error) {
      const message = error instanceof DelegationScopeError ? error.message : String(error);
      return {
        issues: [{
          code: "scope_not_enforceable",
          item: requestedRuntimeMode ?? interactionMode,
          cwd,
          message,
          repairAction: `Adjust runtimeMode, interactionMode, or options to comply with driver capabilities and ceiling '${ceiling}'`,
          ...(repairPath && { repairPath }),
        }],
      };
    }
  }

  const ceiling = stricterRuntimeMode(maxRuntimeMode, slotReadonly ? "read-only" : undefined);
  const desired = requestedRuntimeMode ?? inheritedRuntimeMode;
  if (isRuntimeModeAbove(desired, ceiling)) {
    return {
      issues: [{
        code: "scope_not_enforceable",
        item: desired,
        cwd,
        message: `Requested runtimeMode '${desired}' exceeds ceiling '${ceiling}'`,
        repairAction: `Choose a runtimeMode within '${ceiling}'`,
        ...(repairPath && { repairPath }),
      }],
    };
  }
  if (!capabilities) return { issues: [] };
  if (!(capabilities.supportedInteractionModes ?? ["default"]).includes(interactionMode)) {
    return {
      issues: [{
        code: "scope_not_enforceable",
        item: interactionMode,
        cwd,
        message: `Interaction mode '${interactionMode}' is not supported by driver`,
        repairAction: `Switch interactionMode to a supported value`,
        ...(repairPath && { repairPath }),
      }],
    };
  }
  try {
    const policy = resolveExecutionPolicy({
      requestedMode: desired,
      requestedInteraction: interactionMode,
      supportedModes: capabilities.supportedRuntimeModes,
      slotReadonly,
      ...(ceiling && { hostCeiling: ceiling }),
      cwd,
    });
    return { policy, issues: [] };
  } catch {
    return {
      issues: [{
        code: "scope_not_enforceable",
        item: desired,
        cwd,
        message: `Runtime mode '${desired}' is not enforceable under current workspace/driver policy`,
        repairAction: `Select a runtimeMode supported by the driver and workspace slot`,
        ...(repairPath && { repairPath }),
      }],
    };
  }
}

async function checkSkillPathReadability(
  canonicalCwd: string,
  skillPath: string,
  requireExist: boolean,
): Promise<{ ok: true } | { ok: false; kind: "missing" | "unreadable"; reason: string }> {
  if (!isAbsolute(skillPath)) {
    const target = resolve(canonicalCwd, skillPath);
    if (!isInsideRoot(canonicalCwd, target)) {
      return { ok: false, kind: "unreadable", reason: "Skill path escapes target directory" };
    }
    return checkFileEntryReadability(target, requireExist, canonicalCwd);
  }
  return checkFileEntryReadability(skillPath, requireExist);
}

function safeFsReason(error: unknown, fallback: string, includeRawMessage: boolean): string {
  if (includeRawMessage && error instanceof Error && error.message) return error.message;
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return code ? `${fallback} (${code})` : fallback;
}

async function checkFileEntryReadability(
  filePath: string,
  requireExist: boolean,
  confinedRoot?: string,
): Promise<{ ok: true } | { ok: false; kind: "missing" | "unreadable"; reason: string }> {
  try {
    await lstat(filePath);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "ENOENT") {
      return requireExist
        ? { ok: false, kind: "missing", reason: "Skill file does not exist in target directory" }
        : { ok: true };
    }
    return {
      ok: false,
      kind: "unreadable",
      reason: safeFsReason(error, "Cannot inspect skill file", confinedRoot !== undefined),
    };
  }
  try {
    const resolved = await realpath(filePath);
    if (confinedRoot && !isInsideRoot(confinedRoot, resolved)) {
      return { ok: false, kind: "unreadable", reason: "Skill symlink escapes target directory" };
    }
    if (!(await stat(resolved)).isFile()) {
      return { ok: false, kind: "unreadable", reason: "Skill path is not a regular file" };
    }
    await access(resolved, constants.R_OK);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      kind: "unreadable",
      reason: safeFsReason(error, "Skill file is unreadable", confinedRoot !== undefined),
    };
  }
}

function matchesScope(canonicalCwd: string, requestedScope: string, discovered: ServerProvider["skills"][number]): boolean {
  if (discovered.scope !== undefined) return discovered.scope === requestedScope;
  if (requestedScope === "project") return isInsideRoot(canonicalCwd, discovered.path);
  return !isInsideRoot(canonicalCwd, discovered.path);
}

/** Re-verify each requested skill against the driver's real scan boundary in targetCwd. */
export async function verifyDriverSkills(input: {
  readonly canonicalCwd: string;
  readonly mode: "delegation" | "thread";
  readonly requested: readonly RequestedSkillItem[];
  readonly instance?: ProviderInstance;
  readonly snapshot?: ServerProvider;
  readonly scanSkills?: (instanceId: string, cwd: string) => Promise<ServerProvider["skills"]>;
  readonly instanceId: string;
  readonly repairPath?: PresetRepairPath;
}): Promise<{ verifications: SkillVerification[]; issues: TargetResolutionIssue[] }> {
  const { canonicalCwd, mode, requested, instance, snapshot, scanSkills, instanceId, repairPath } = input;
  if (!requested.length) return { verifications: [], issues: [] };

  let discovered: ServerProvider["skills"] = [];
  let scanError: string | undefined;
  try {
    if (scanSkills) {
      discovered = await scanSkills(instanceId, canonicalCwd);
    } else if (instance?.workspaceSkills) {
      discovered = await instance.workspaceSkills(canonicalCwd);
    } else if (snapshot) {
      discovered = snapshot.skills;
    }
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    scanError = code ? `Skill scan failed (${code})` : (error instanceof Error ? error.message : String(error));
  }

  const verifications: SkillVerification[] = [];
  const issues: TargetResolutionIssue[] = [];

  if (scanError !== undefined) {
    for (const req of requested) {
      verifications.push({
        name: req.name,
        source: req.source,
        status: "unreadable",
        ...(req.scope !== undefined && { scope: req.scope }),
        ...(req.path !== undefined && { path: req.path }),
        cwd: canonicalCwd,
        reason: scanError,
      });
      issues.push({
        code: "skill_unreadable",
        item: req.name,
        cwd: canonicalCwd,
        message: `Driver '${instanceId}' failed to scan skill '${req.name}' in '${canonicalCwd}': ${scanError}`,
        repairAction: `Ensure skills directory in '${canonicalCwd}' is readable and within driver scan limits`,
        ...(req.source === "preset" && repairPath && { repairPath }),
      });
    }
    return { verifications, issues };
  }

  for (const req of requested) {
    const byName = discovered.filter(entry => entry.name === req.name);
    const matchingEntries: ServerProvider["skills"][number][] = [];
    for (const entry of byName) {
      if (req.scope !== undefined && !matchesScope(canonicalCwd, req.scope, entry)) continue;
      const discoveredPath = resolve(canonicalCwd, entry.path);
      if (entry.scope === "project" || req.scope === "project") {
        if (!isInsideRoot(canonicalCwd, discoveredPath)) continue;
      }
      if (req.path !== undefined && resolve(canonicalCwd, req.path) !== discoveredPath) continue;
      matchingEntries.push(entry);
    }

    const match = matchingEntries.find(entry => entry.enabled !== false) ?? matchingEntries[0];
    if (!match) {
      let status: "missing" | "unreadable" = "missing";
      let reason = byName.length > 0
        ? `Skill '${req.name}' was found in '${canonicalCwd}' but did not match requested scope/path`
        : `Skill '${req.name}' was not discovered by driver '${instanceId}' in '${canonicalCwd}'`;

      if (req.path !== undefined) {
        const pathCheck = await checkSkillPathReadability(canonicalCwd, req.path, false);
        if (!pathCheck.ok) {
          status = pathCheck.kind;
          reason = pathCheck.reason;
        }
      }

      verifications.push({
        name: req.name,
        source: req.source,
        status,
        ...(req.scope !== undefined && { scope: req.scope }),
        ...(req.path !== undefined && { path: req.path }),
        cwd: canonicalCwd,
        reason,
      });
      issues.push({
        code: status === "unreadable" ? "skill_unreadable" : "skill_missing",
        item: req.name,
        cwd: canonicalCwd,
        message: reason,
        repairAction: status === "unreadable"
          ? `Fix permissions or path for skill '${req.name}' in '${canonicalCwd}'`
          : `Add or expose skill '${req.name}' for driver '${instanceId}' in '${canonicalCwd}', or remove it from the selection`,
        ...(req.source === "preset" && repairPath && { repairPath }),
      });
      continue;
    }

    if (match.enabled === false) {
      const reason = `Skill '${req.name}' is disabled for driver '${instanceId}' in '${canonicalCwd}'`;
      verifications.push({
        name: req.name,
        source: req.source,
        status: "missing",
        ...(match.scope !== undefined ? { scope: match.scope } : req.scope !== undefined ? { scope: req.scope } : {}),
        ...(match.path ? { path: match.path } : req.path !== undefined ? { path: req.path } : {}),
        cwd: canonicalCwd,
        reason,
      });
      issues.push({
        code: "skill_missing",
        item: req.name,
        cwd: canonicalCwd,
        message: reason,
        repairAction: `Enable skill '${req.name}' for '${instanceId}' in '${canonicalCwd}'`,
        ...(req.source === "preset" && repairPath && { repairPath }),
      });
      continue;
    }

    if (mode === "delegation" && match.userInvocationOnly === true) {
      const reason = `Skill '${req.name}' is user-invocation-only and cannot be invoked by an agent`;
      verifications.push({
        name: req.name,
        source: req.source,
        status: "missing",
        ...(match.scope !== undefined ? { scope: match.scope } : req.scope !== undefined ? { scope: req.scope } : {}),
        ...(match.path ? { path: match.path } : req.path !== undefined ? { path: req.path } : {}),
        cwd: canonicalCwd,
        reason,
      });
      issues.push({
        code: "skill_missing",
        item: req.name,
        cwd: canonicalCwd,
        message: reason,
        repairAction: `Remove user-only skill '${req.name}' from agent delegation or enable model invocation`,
        ...(req.source === "preset" && repairPath && { repairPath }),
      });
      continue;
    }

    if (match.path) {
      const project = match.scope === "project" || req.scope === "project";
      const pathCheck = project
        ? await checkFileEntryReadability(resolve(canonicalCwd, match.path), true, canonicalCwd)
        : await checkSkillPathReadability(canonicalCwd, match.path, false);
      if (!pathCheck.ok) {
        const displayPath = !isAbsolute(match.path) || isInsideRoot(canonicalCwd, match.path) ? match.path : undefined;
        verifications.push({
          name: req.name,
          source: req.source,
          status: pathCheck.kind,
          ...(match.scope !== undefined ? { scope: match.scope } : req.scope !== undefined ? { scope: req.scope } : {}),
          path: match.path,
          cwd: canonicalCwd,
          reason: pathCheck.reason,
        });
        issues.push({
          code: pathCheck.kind === "unreadable" ? "skill_unreadable" : "skill_missing",
          item: req.name,
          cwd: canonicalCwd,
          message: displayPath
            ? `Skill '${req.name}' at '${displayPath}' is ${pathCheck.kind}: ${pathCheck.reason}`
            : `Skill '${req.name}' is ${pathCheck.kind}: ${pathCheck.reason}`,
          repairAction: displayPath
            ? `Ensure skill file '${displayPath}' is readable in '${canonicalCwd}'`
            : `Ensure skill '${req.name}' is readable or update its selection`,
          ...(req.source === "preset" && repairPath && { repairPath }),
        });
        continue;
      }
    }

    verifications.push({
      name: req.name,
      source: req.source,
      status: "available",
      ...(match.scope !== undefined ? { scope: match.scope } : req.scope !== undefined ? { scope: req.scope } : {}),
      ...(match.path ? { path: match.path } : req.path !== undefined ? { path: req.path } : {}),
      cwd: canonicalCwd,
    });
  }

  return { verifications, issues };
}
