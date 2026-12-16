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
import {
  buildRequestedRefs,
  buildRequestedSkills,
  mergeSelectionInputs,
  verifyDriverSelection,
  verifyDriverSkills,
  verifyPermissionPolicy,
  verifyTargetDirectory,
  verifyWorkspaceRefs,
  type TargetResolutionProviderRegistry,
} from "./driver-target-check.ts";

type PresetLookupResult =
  | { readonly status: "available"; readonly preset: TargetResolutionPresetSnapshot }
  | { readonly status: "missing" | "forbidden"; readonly reason?: string };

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

export interface TargetCandidateResult {
  readonly status: "ready" | "blocked";
  readonly cwd: string;
  readonly resolvedSelection?: ModelSelection;
  readonly resolvedPolicy?: {
    readonly cwd: string;
    readonly runtimeMode: RuntimeMode;
    readonly interactionMode: "default" | "plan";
    readonly maxRuntimeMode?: RuntimeMode;
  };
  readonly presetSource?: PresetSourceVersion;
  readonly issues: TargetResolutionIssue[];
  readonly canAgentReselect: boolean;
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
    };
    return {
      preset: lookedUp.preset,
      presetSource,
      repairPath: buildPresetRepairPath(lookedUp.preset.id, `Repair preset '${lookedUp.preset.name}' configuration`),
      issues: [],
    };
  }

  const code = lookedUp.status === "forbidden" ? "preset_forbidden" : "preset_missing";
  const reason = lookedUp.reason
    ?? (code === "preset_forbidden"
      ? `Preset '${input.presetId}' is outside the current visibility scope`
      : `Preset '${input.presetId}' was not found`);
  const repairPath = buildPresetRepairPath(input.presetId, reason);
  return {
    repairPath,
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
  async function resolveBaseCandidate(
    rawInput: Omit<TargetResolutionInput, "targetCwd"> & { targetCwd?: string },
    context: TargetResolutionContext,
  ) {
    const cwd = rawInput.targetCwd ?? "";
    const mode = context.mode ?? "delegation";
    const presetResolution = await resolvePresetInput(rawInput, cwd, deps.resolvePreset, context.projectId);
    const issues: TargetResolutionIssue[] = [...presetResolution.issues];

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

    const policyResult = verifyPermissionPolicy({
      mode,
      ...(rawInput.explicit?.runtimeMode !== undefined && { requestedRuntimeMode: rawInput.explicit.runtimeMode }),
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

    return { mode, presetResolution, candidate, selectionResult, policyResult, issues };
  }

  async function resolveCandidate(
    rawInput: Omit<TargetResolutionInput, "targetCwd"> & { targetCwd?: string },
    context: TargetResolutionContext = {},
  ): Promise<TargetCandidateResult> {
    const { presetResolution, selectionResult, policyResult, issues } = await resolveBaseCandidate(rawInput, context);
    return {
      status: issues.length === 0 ? "ready" : "blocked",
      cwd: rawInput.targetCwd ?? "",
      ...(selectionResult.resolvedSelection && { resolvedSelection: selectionResult.resolvedSelection }),
      ...(policyResult.policy && { resolvedPolicy: policyResult.policy }),
      ...(presetResolution.presetSource && { presetSource: presetResolution.presetSource }),
      issues,
      canAgentReselect: rawInput.callerKind === "autonomous" && issues.length > 0,
    };
  }

  async function resolve(
    rawInput: TargetResolutionInput,
    context: TargetResolutionContext = {},
  ): Promise<TargetResolutionResult> {
    const input = targetResolutionInputSchema.parse(rawInput);
    const { mode, presetResolution, candidate, selectionResult, policyResult, issues } =
      await resolveBaseCandidate(input, context);

    const accessMode = policyResult.policy?.runtimeMode ?? input.explicit?.runtimeMode ?? input.inherited.runtimeMode;
    let dirCheck = await verifyTargetDirectory(input.targetCwd, accessMode);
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
      input.explicit?.skills,
      presetResolution.preset?.skills,
      [presetResolution.preset?.prompt, context.prompt],
      context.sourceCwd,
    );
    const requestedRefs = buildRequestedRefs(input.explicit?.refs, presetResolution.preset?.refs);

    let skills: SkillVerification[] = [];
    let refs: RefVerification[] = [];
    let effectiveCwd = input.targetCwd;

    if (!dirCheck.ok) {
      issues.push({
        code: "invalid_cwd",
        item: input.targetCwd || "(empty)",
        cwd: input.targetCwd,
        message: `Target directory '${input.targetCwd}' is invalid: ${dirCheck.reason}`,
        repairAction: `Ensure target directory '${input.targetCwd}' exists and grants required permissions`,
      });
      skills = requestedSkills.map(item => ({
        name: item.name,
        source: item.source,
        status: "unreadable",
        ...(item.scope !== undefined && { scope: item.scope }),
        ...(item.path !== undefined && { path: item.path }),
        cwd: input.targetCwd,
        reason: dirCheck.reason,
      }));
      refs = requestedRefs.map(item => ({
        ref: item.ref,
        source: item.source,
        status: "unreadable",
        cwd: input.targetCwd,
        reason: dirCheck.reason,
      }));
    } else {
      effectiveCwd = dirCheck.canonicalCwd;
      if (selectionResult.instance || selectionResult.snapshot || deps.scanSkills) {
        const skillCheck = await verifyDriverSkills({
          canonicalCwd: effectiveCwd,
          mode,
          requested: requestedSkills,
          ...(selectionResult.instance && { instance: selectionResult.instance }),
          ...(selectionResult.snapshot && { snapshot: selectionResult.snapshot }),
          ...(deps.scanSkills && { scanSkills: deps.scanSkills }),
          instanceId: candidate.selection.instanceId,
          ...(presetResolution.repairPath && { repairPath: presetResolution.repairPath }),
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
          reason: `Provider '${candidate.selection.instanceId}' is unavailable for skill verification`,
        }));
      }

      const refCheck = await verifyWorkspaceRefs(
        effectiveCwd,
        requestedRefs,
        presetResolution.repairPath,
      );
      refs = refCheck.verifications;
      issues.push(...refCheck.issues);
    }

    const result: TargetResolutionResult = {
      status: issues.length === 0 ? "ready" : "blocked",
      cwd: effectiveCwd,
      ...(selectionResult.resolvedSelection && { resolvedSelection: selectionResult.resolvedSelection }),
      ...(dirCheck.ok && policyResult.policy && { resolvedPolicy: { ...policyResult.policy, cwd: effectiveCwd } }),
      ...(presetResolution.presetSource && { presetSource: presetResolution.presetSource }),
      skills,
      refs,
      issues,
      canAgentReselect: input.callerKind === "autonomous" && issues.length > 0,
    };

    return targetResolutionResultSchema.parse(result);
  }

  return {
    resolveCandidate,
    resolve,
  };
}
