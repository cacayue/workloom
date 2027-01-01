import {
  targetResolutionInputSchema,
  targetResolutionResultSchema,
  type ModelSelection,
  type PresetRepairPath,
  type PresetSourceVersion,
  type RefVerification,
  type RuntimeMode,
  type ServerProvider,
  type SkillVerification,
  type TargetResolutionInput,
  type TargetResolutionIssue,
  type TargetResolutionPresetSnapshot,
  type TargetResolutionResult,
} from "@workloom/contracts";
import { Effect } from "effect";
import type { ProviderInstance } from "@workloom/provider-core";
import { verifyPermissionPolicy } from "./permission-policy.ts";
import {
  mergeSelectionInputs,
  verifyDriverSelection,
  type TargetResolutionProviderRegistry,
} from "./provider-availability.ts";
import {
  buildRequestedRefs,
  buildRequestedSkills,
  verifyDriverSkills,
  verifyTargetDirectory,
  verifyWorkspaceRefs,
} from "./workspace-skills-refs.ts";

type PresetLookupResult =
  | { readonly status: "available"; readonly preset: TargetResolutionPresetSnapshot }
  | { readonly status: "missing" | "forbidden" | "blocked"; readonly reason?: string };

type PresetResolver = (
  presetId: string,
  scopeProjectId?: string | null,
) => Promise<PresetLookupResult> | PresetLookupResult;

export interface TargetResolutionDeps {
  readonly providers: TargetResolutionProviderRegistry;
  readonly resolvePreset?: PresetResolver;
  readonly scanSkills?: (instanceId: string, cwd: string) => Promise<ServerProvider["skills"]>;
  readonly verifyCwd?: (cwd: string, mode: RuntimeMode) => Promise<void>;
}

export interface TargetResolutionContext {
  readonly mode?: "delegation" | "thread";
  readonly projectId?: string | null;
  readonly prompt?: string;
  readonly parentInstanceId?: string;
  readonly sourceCwd?: string;
  readonly requireMcp?: boolean;
  readonly slotReadonly?: boolean;
  readonly modeOptionIds?: readonly string[];
}

export interface ExecutionSpecStageResult {
  readonly status: "ready" | "blocked";
  readonly mode: "delegation" | "thread";
  readonly cwd: string;
  readonly callerKind: TargetResolutionInput["callerKind"];
  readonly resolvedSelection?: ModelSelection;
  readonly resolvedPolicy?: {
    readonly cwd: string;
    readonly runtimeMode: RuntimeMode;
    readonly interactionMode: "default" | "plan";
    readonly maxRuntimeMode?: RuntimeMode;
  };
  readonly preset?: TargetResolutionPresetSnapshot;
  readonly presetSource?: PresetSourceVersion;
  readonly repairPath?: PresetRepairPath;
  readonly instanceId: string;
  readonly instance?: ProviderInstance;
  readonly snapshot?: ServerProvider;
  readonly explicit?: TargetResolutionInput["explicit"];
  readonly inherited: TargetResolutionInput["inherited"];
  readonly issues: TargetResolutionIssue[];
  readonly canAgentReselect: boolean;
  readonly requiresPresetReselection?: true;
}

function buildPresetRepairPath(presetId: string, reason: string): PresetRepairPath {
  return { kind: "open_settings_presets", presetId, reason };
}

async function resolvePresetInput(
  input: Pick<TargetResolutionInput, "presetId" | "preset">,
  cwd: string,
  resolvePreset: PresetResolver | undefined,
  scopeProjectId?: string | null,
): Promise<{
  readonly preset?: TargetResolutionPresetSnapshot;
  readonly presetSource?: PresetSourceVersion;
  readonly repairPath?: PresetRepairPath;
  readonly issues: TargetResolutionIssue[];
  readonly requiresPresetReselection?: true;
}> {
  if (input.preset) {
    if (input.presetId && input.preset.id !== input.presetId) {
      const reason = `Preset '${input.presetId}' does not match provided snapshot '${input.preset.id}'`;
      const repairPath = buildPresetRepairPath(input.presetId, reason);
      return {
        repairPath,
        issues: [{
          code: "preset_missing",
          item: input.presetId,
          cwd,
          message: reason,
          repairAction: `Select an existing preset or update preset settings for '${input.presetId}'`,
          repairPath,
        }],
      };
    }
    const presetSource: PresetSourceVersion = {
      presetId: input.preset.id,
      presetName: input.preset.name,
      presetUpdatedAt: input.preset.updatedAt,
      ...(input.preset.runtimeMode !== undefined && { runtimeMode: input.preset.runtimeMode }),
    };
    return {
      preset: input.preset,
      presetSource,
      repairPath: buildPresetRepairPath(input.preset.id, `Repair preset '${input.preset.name}' configuration`),
      issues: [],
    };
  }

  if (!input.presetId) return { issues: [] };

  const lookedUp = resolvePreset
    ? await resolvePreset(input.presetId, scopeProjectId)
    : { status: "missing" as const, reason: `Preset '${input.presetId}' could not be resolved` };
  if (lookedUp.status === "available") {
    const presetSource: PresetSourceVersion = {
      presetId: lookedUp.preset.id,
      presetName: lookedUp.preset.name,
      presetUpdatedAt: lookedUp.preset.updatedAt,
      ...(lookedUp.preset.runtimeMode !== undefined && { runtimeMode: lookedUp.preset.runtimeMode }),
    };
    return {
      preset: lookedUp.preset,
      presetSource,
      repairPath: buildPresetRepairPath(lookedUp.preset.id, `Repair preset '${lookedUp.preset.name}' configuration`),
      issues: [],
    };
  }

  const code = lookedUp.status === "blocked" ? "scope_not_enforceable"
    : lookedUp.status === "forbidden" ? "preset_forbidden" : "preset_missing";
  const reason = lookedUp.reason
    ?? (code === "preset_forbidden"
      ? `Preset '${input.presetId}' is outside the current visibility scope`
      : `Preset '${input.presetId}' was not found`);
  const repairPath = buildPresetRepairPath(input.presetId, reason);
  return {
    repairPath,
    ...(lookedUp.status === "blocked" && { requiresPresetReselection: true as const }),
    issues: [{
      code,
      item: input.presetId,
      cwd,
      message: reason,
      repairAction: code === "preset_forbidden"
        ? `Choose a preset visible in the current project or update preset scope in settings`
        : `Restore or select another preset in settings instead of '${input.presetId}'`,
      repairPath,
    }],
  };
}

export function createTargetResolver(deps: TargetResolutionDeps) {
  /** Stage 1: Resolve preset, selection, provider availability, and permission policy without touching targetCwd. */
  async function resolveExecutionSpec(
    rawInput: Omit<TargetResolutionInput, "targetCwd"> & { targetCwd?: string },
    context: TargetResolutionContext = {},
  ): Promise<ExecutionSpecStageResult> {
    const cwd = rawInput.targetCwd ?? "";
    const mode = context.mode ?? "delegation";
    const presetResolution = await resolvePresetInput(rawInput, cwd, deps.resolvePreset, context.projectId);
    if (presetResolution.requiresPresetReselection) {
      return {
        status: "blocked", mode, cwd, callerKind: rawInput.callerKind,
        instanceId: rawInput.inherited.selection.instanceId, inherited: rawInput.inherited,
        issues: presetResolution.issues, canAgentReselect: false, requiresPresetReselection: true,
        ...(presetResolution.repairPath && { repairPath: presetResolution.repairPath }),
      };
    }
    const issues: TargetResolutionIssue[] = [...presetResolution.issues];
    const original = presetResolution.preset?.selection.instanceId;
    if (original && rawInput.explicit?.selection?.instanceId && rawInput.explicit.selection.instanceId !== original) {
      const instances = await Effect.runPromise(deps.providers.listSnapshots);
      if (!instances.some(instance => instance.instanceId === original && instance.enabled)) {
        const repairPath = buildPresetRepairPath(presetResolution.preset!.id, "Reselect the original preset instance in settings");
        return { status: "blocked", mode, cwd, callerKind: rawInput.callerKind, instanceId: original,
          inherited: rawInput.inherited, canAgentReselect: false, requiresPresetReselection: true, repairPath,
          issues: [{ code: "driver_not_registered", item: original, cwd, message: "Original preset instance is unavailable",
            repairAction: repairPath.reason, repairPath }] };
      }
    }

    const candidate = mergeSelectionInputs(rawInput.explicit, presetResolution.preset, rawInput.inherited.selection);
    const interactionMode = rawInput.explicit?.interactionMode ?? rawInput.inherited.interactionMode;

    const selectionResult = await verifyDriverSelection({
      providers: deps.providers,
      candidate,
      interactionMode,
      cwd,
      ...(context.parentInstanceId !== undefined && { parentInstanceId: context.parentInstanceId }),
      ...(context.requireMcp !== undefined && { requireMcp: context.requireMcp }),
      ...(presetResolution.repairPath && { repairPath: presetResolution.repairPath }),
    });
    issues.push(...selectionResult.issues);

    const policyResult = !selectionResult.capabilities && selectionResult.issues.length
      ? { issues: [], policy: undefined }
      : verifyPermissionPolicy({
          mode,
          ...(rawInput.explicit?.runtimeMode !== undefined && { requestedRuntimeMode: rawInput.explicit.runtimeMode }),
          ...(presetResolution.preset?.runtimeMode !== undefined && { presetRuntimeMode: presetResolution.preset.runtimeMode }),
          inheritedRuntimeMode: rawInput.inherited.runtimeMode,
          ...(rawInput.inherited.maxRuntimeMode !== undefined && { maxRuntimeMode: rawInput.inherited.maxRuntimeMode }),
          ...(context.slotReadonly !== undefined && { slotReadonly: context.slotReadonly }),
          interactionMode,
          ...(selectionResult.capabilities && { capabilities: selectionResult.capabilities }),
          selectedOptions: [
            ...(candidate.selection.options ?? []),
            ...(selectionResult.resolvedSelection?.options ?? []),
          ],
          ...(context.modeOptionIds && { modeOptionIds: context.modeOptionIds }),
          cwd,
          ...(presetResolution.repairPath && { repairPath: presetResolution.repairPath }),
      });
    issues.push(...policyResult.issues);

    return {
      status: issues.length === 0 ? "ready" : "blocked",
      mode,
      cwd,
      callerKind: rawInput.callerKind,
      ...(selectionResult.resolvedSelection && { resolvedSelection: selectionResult.resolvedSelection }),
      ...(policyResult.policy && { resolvedPolicy: policyResult.policy }),
      ...(presetResolution.preset && { preset: presetResolution.preset }),
      ...(presetResolution.presetSource && { presetSource: presetResolution.presetSource }),
      ...(presetResolution.repairPath && { repairPath: presetResolution.repairPath }),
      instanceId: candidate.selection.instanceId,
      ...(selectionResult.instance && { instance: selectionResult.instance }),
      ...(selectionResult.snapshot && { snapshot: selectionResult.snapshot }),
      ...(rawInput.explicit && { explicit: rawInput.explicit }),
      inherited: rawInput.inherited,
      issues,
      canAgentReselect: rawInput.callerKind === "autonomous" && issues.length > 0,
    };
  }

  /** Stage 2: Verify targetCwd directory, driver-scanned skills, and workspace refs against Stage 1 spec. */
  async function verifyWorkspaceContext(
    spec: ExecutionSpecStageResult,
    targetCwd: string,
    context: Pick<TargetResolutionContext, "prompt" | "sourceCwd"> = {},
  ): Promise<TargetResolutionResult> {
    if (spec.requiresPresetReselection)
      return { status: "blocked", cwd: targetCwd, skills: [], refs: [], issues: spec.issues, canAgentReselect: false };
    const issues: TargetResolutionIssue[] = [...spec.issues];
    const accessMode = spec.resolvedPolicy?.runtimeMode ?? spec.explicit?.runtimeMode ?? spec.inherited.runtimeMode;
    let dirCheck = await verifyTargetDirectory(targetCwd, accessMode);
    if (dirCheck.ok && deps.verifyCwd) {
      try {
        await deps.verifyCwd(dirCheck.canonicalCwd, accessMode);
      } catch (error) {
        dirCheck = {
          ok: false,
          reason: error instanceof Error ? error.message : "Target directory failed workspace verification",
        };
      }
    }

    const requestedSkills = buildRequestedSkills(
      spec.explicit?.skills,
      spec.preset?.skills,
      [spec.preset?.prompt, context.prompt],
      context.sourceCwd,
    );
    const requestedRefs = buildRequestedRefs(spec.explicit?.refs, spec.preset?.refs);

    let skills: SkillVerification[] = [];
    let refs: RefVerification[] = [];
    let effectiveCwd = targetCwd;

    if (!dirCheck.ok) {
      issues.push({
        code: "invalid_cwd",
        item: targetCwd || "(empty)",
        cwd: targetCwd,
        message: `Target directory '${targetCwd}' is invalid: ${dirCheck.reason}`,
        repairAction: `Ensure target directory '${targetCwd}' exists and grants required permissions`,
      });
      skills = requestedSkills.map(item => ({
        name: item.name,
        source: item.source,
        status: "unreadable",
        ...(item.scope !== undefined && { scope: item.scope }),
        ...(item.path !== undefined && { path: item.path }),
        cwd: targetCwd,
        reason: dirCheck.reason,
      }));
      refs = requestedRefs.map(item => ({
        ref: item.ref,
        source: item.source,
        status: "unreadable",
        cwd: targetCwd,
        reason: dirCheck.reason,
      }));
    } else {
      effectiveCwd = dirCheck.canonicalCwd;
      if (spec.instance || spec.snapshot || deps.scanSkills) {
        const skillCheck = await verifyDriverSkills({
          canonicalCwd: effectiveCwd,
          mode: spec.mode,
          requested: requestedSkills,
          ...(spec.instance && { instance: spec.instance }),
          ...(spec.snapshot && { snapshot: spec.snapshot }),
          ...(deps.scanSkills && { scanSkills: deps.scanSkills }),
          instanceId: spec.instanceId,
          ...(spec.repairPath && { repairPath: spec.repairPath }),
        });
        skills = skillCheck.verifications;
        issues.push(...skillCheck.issues);
      } else {
        skills = requestedSkills.map(item => ({
          name: item.name,
          source: item.source,
          status: "missing",
          ...(item.scope !== undefined && { scope: item.scope }),
          ...(item.path !== undefined && { path: item.path }),
          cwd: effectiveCwd,
          reason: `Provider '${spec.instanceId}' is unavailable for skill verification`,
        }));
      }

      const refCheck = await verifyWorkspaceRefs(
        effectiveCwd,
        requestedRefs,
        spec.repairPath,
      );
      refs = refCheck.verifications;
      issues.push(...refCheck.issues);
    }

    const result: TargetResolutionResult = {
      status: issues.length === 0 ? "ready" : "blocked",
      cwd: effectiveCwd,
      ...(spec.resolvedSelection && { resolvedSelection: spec.resolvedSelection }),
      ...(dirCheck.ok && spec.resolvedPolicy && { resolvedPolicy: { ...spec.resolvedPolicy, cwd: effectiveCwd } }),
      ...(spec.presetSource && { presetSource: spec.presetSource }),
      skills,
      refs,
      issues,
      canAgentReselect: spec.callerKind === "autonomous" && issues.length > 0,
    };

    return targetResolutionResultSchema.parse(result);
  }

  async function resolve(
    rawInput: TargetResolutionInput,
    context: TargetResolutionContext = {},
  ): Promise<TargetResolutionResult> {
    const input = targetResolutionInputSchema.parse(rawInput);
    const spec = await resolveExecutionSpec(input, context);
    return verifyWorkspaceContext(spec, input.targetCwd, context);
  }

  return {
    resolveExecutionSpec,
    verifyWorkspaceContext,
    resolve,
  };
}
