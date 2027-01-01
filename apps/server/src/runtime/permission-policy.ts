import type { ModelSelection, PresetRepairPath, RuntimeMode, TargetResolutionIssue } from "@workloom/contracts";
import { DelegationScopeError, resolveRuntimePolicy, type RuntimeCapabilities } from "./policy-resolver.ts";

export function verifyPermissionPolicy(input: {
  readonly mode: "delegation" | "thread";
  readonly requestedRuntimeMode?: RuntimeMode;
  readonly presetRuntimeMode?: RuntimeMode;
  readonly inheritedRuntimeMode: RuntimeMode;
  readonly maxRuntimeMode?: RuntimeMode;
  readonly slotReadonly?: boolean;
  readonly interactionMode: "default" | "plan";
  readonly capabilities?: RuntimeCapabilities;
  readonly selectedOptions?: ModelSelection["options"];
  readonly modeOptionIds?: readonly string[];
  readonly cwd: string;
  readonly repairPath?: PresetRepairPath;
}): { readonly policy?: ReturnType<typeof resolveRuntimePolicy>; readonly issues: TargetResolutionIssue[] } {
  const { capabilities, repairPath, cwd, requestedRuntimeMode, presetRuntimeMode, inheritedRuntimeMode } = input;
  try {
    if (!capabilities) throw new DelegationScopeError("Runtime capabilities are unavailable");
    return {
      policy: resolveRuntimePolicy({ ...input, capabilities, requestedMode: requestedRuntimeMode,
        presetMode: presetRuntimeMode, inheritedMode: inheritedRuntimeMode }),
      issues: [],
    };
  } catch (error) {
    if (!(error instanceof DelegationScopeError)) throw error;
    return { issues: [{
      code: "scope_not_enforceable",
      item: requestedRuntimeMode ?? presetRuntimeMode ?? (input.mode === "delegation" ? input.interactionMode : inheritedRuntimeMode),
      cwd,
      message: error.message,
      repairAction: error.exceedsCeiling
        ? `Choose a runtimeMode within '${error.ceiling}'`
        : error.ceiling
          ? `Adjust runtimeMode, interactionMode, or options to comply with driver capabilities and ceiling '${error.ceiling}'`
          : "Choose a runtimeMode allowed by the preset, workspace, parent and provider",
      ...(repairPath && { repairPath }),
    }] };
  }
}
