import { supportsInteraction } from "../shared/interaction-mode.ts";
import {
  isRuntimeModeAbove,
  type ModelSelection,
  type PresetRepairPath,
  type ProviderCapabilities,
  type RuntimeMode,
  type TargetResolutionIssue,
} from "@workloom/contracts";
import {
  DelegationScopeError,
  resolveDelegationPolicy,
  resolveExecutionPolicy,
} from "./policy-resolver.ts";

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
  if (!supportsInteraction(capabilities, interactionMode)) {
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
