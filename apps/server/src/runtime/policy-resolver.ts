import { supportsInteraction } from "../shared/interaction-mode.ts";
import {
  THREAD_RUNTIME_MODE, delegationModes,
  isRuntimeModeAbove,
  type FirstExecutionContext,
  type ModelSelection,
  type ProviderCapabilities,
  type ProviderExecutionReason,
  type RuntimeMode,
  type RequestedPolicy,
} from "@workloom/contracts";
import { runtimeCeiling } from "../shared/runtime-mode-limits.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";

export type RuntimeCapabilities = Pick<ProviderCapabilities, "supportedRuntimeModes" | "canEnforceReadOnly" | "supportedInteractionModes">;
type Policy = FirstExecutionContext["policy"];

export class DelegationScopeError extends Error {
  readonly code = "scope_not_enforceable" as const;
  readonly ceiling: RuntimeMode | undefined;
  readonly exceedsCeiling: boolean;
  readonly reason: ProviderExecutionReason;

  constructor(message: string, ceiling?: RuntimeMode, exceedsCeiling = false,
    reason: ProviderExecutionReason = "scope_not_enforceable") {
    super(message);
    this.ceiling = ceiling;
    this.exceedsCeiling = exceedsCeiling;
    this.reason = reason;
  }
}

function assertRuntimeModeWithin(mode: RuntimeMode, ceiling: RuntimeMode | undefined) {
  if (isRuntimeModeAbove(mode, ceiling))
    throw new DelegationScopeError(`Requested runtimeMode '${mode}' exceeds ceiling '${ceiling}'`, ceiling, true, "runtime_mode_exceeds_ceiling");
}

const DEFAULT_MODE_OPTION_IDS = new Set(["session_mode", "mode", "acp_session_mode"]);

export function runtimeModeOverride(options: ModelSelection["options"], modeOptionIds?: readonly string[]) {
  return options?.find(option => DEFAULT_MODE_OPTION_IDS.has(option.id) || modeOptionIds?.includes(option.id));
}

export function resolveRuntimePolicy(input: {
  readonly mode: "delegation" | "thread";
  readonly inheritedMode: RuntimeMode;
  readonly requestedMode?: RuntimeMode | undefined;
  readonly presetMode?: RuntimeMode | undefined;
  readonly maxRuntimeMode?: RuntimeMode | undefined;
  readonly slotReadonly?: boolean;
  readonly interactionMode: "default" | "plan";
  readonly capabilities: RuntimeCapabilities;
  readonly selectedOptions?: ModelSelection["options"];
  readonly modeOptionIds?: readonly string[] | undefined;
  readonly cwd: string;
}): Policy {
  const { mode, inheritedMode, requestedMode, presetMode, maxRuntimeMode, slotReadonly,
    interactionMode, capabilities, selectedOptions, modeOptionIds, cwd } = input;
  const ceiling = runtimeCeiling(mode === "delegation" ? inheritedMode : undefined, maxRuntimeMode,
    slotReadonly ? "read-only" : undefined, presetMode);
  const specified = requestedMode ?? presetMode;
  if (specified) assertRuntimeModeWithin(specified, ceiling);
  if (!supportsInteraction(capabilities, interactionMode))
    throw new DelegationScopeError(`Interaction mode '${interactionMode}' is not supported by driver`, ceiling, false, "unsupported_interaction_mode");

  const modes = delegationModes(capabilities, ceiling);
  const desired = specified ?? (mode === "delegation" ? ceiling! : runtimeCeiling(inheritedMode, ceiling)!);
  const runtimeMode = !specified && mode === "delegation" && ceiling !== "full-access" ? modes.at(-1) : desired;
  if (!runtimeMode || !modes.includes(runtimeMode))
    throw new DelegationScopeError(`Runtime mode '${desired}' is not enforceable within '${ceiling ?? "workspace policy"}'`, ceiling, false, "unsupported_runtime_mode");

  const modeOverride = runtimeModeOverride(selectedOptions, modeOptionIds);
  if (modeOverride) throw new DelegationScopeError(`Model option '${modeOverride.id}' cannot override runtime permissions`, ceiling, false, "invalid_model_options");

  const max = mode === "delegation" ? runtimeMode : ceiling;
  return { cwd, runtimeMode, interactionMode, ...(max !== undefined && { maxRuntimeMode: max }) };
}

interface PolicyInput {
  requestedMode?: RuntimeMode | undefined;
  requestedInteraction?: RequestedPolicy["interactionMode"];
  // The registry returns the intersection of native capabilities and the instance snapshot.
  supportedModes: readonly RuntimeMode[];
  capabilities?: RuntimeCapabilities;
  selectedOptions?: ModelSelection["options"];
  slotReadonly: boolean;
  hostCeiling?: RuntimeMode;
}

export function resolveExecutionPolicy(input: PolicyInput & { cwd: string }): Policy;
export function resolveExecutionPolicy(input: PolicyInput): Omit<Policy, "cwd">;
export function resolveExecutionPolicy({ requestedMode, requestedInteraction, supportedModes, capabilities, selectedOptions, slotReadonly, hostCeiling, cwd }: PolicyInput & { cwd?: string }) {
  try {
    const { cwd: resolvedCwd, ...policy } = resolveRuntimePolicy({
      mode: "thread", requestedMode, inheritedMode: THREAD_RUNTIME_MODE,
      interactionMode: requestedInteraction ?? "default", slotReadonly, maxRuntimeMode: hostCeiling,
      capabilities: { canEnforceReadOnly: supportedModes.includes("read-only"),
        supportedInteractionModes: ["default", "plan"], ...capabilities, supportedRuntimeModes: supportedModes },
      selectedOptions, cwd: cwd ?? "",
    });
    return cwd === undefined ? policy : { ...policy, cwd: resolvedCwd };
  } catch (error) {
    if (!(error instanceof DelegationScopeError)) throw error;
    throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: error.reason });
  }
}

export function resolveDelegationPolicy(input: {
  readonly parentInteractionMode?: RequestedPolicy["interactionMode"];
  readonly parentRuntimeMode: RuntimeMode;
  readonly parentMaxRuntimeMode?: RuntimeMode;
  readonly requestedMode?: RuntimeMode | undefined;
  readonly requestedInteraction?: RequestedPolicy["interactionMode"];
  readonly capabilities: RuntimeCapabilities;
  readonly selectedOptions?: ModelSelection["options"];
  readonly modeOptionIds?: readonly string[] | undefined;
  readonly cwd: string;
}): Policy {
  return resolveRuntimePolicy({
    ...input, mode: "delegation", inheritedMode: input.parentRuntimeMode, maxRuntimeMode: input.parentMaxRuntimeMode,
    interactionMode: input.requestedInteraction ?? input.parentInteractionMode ?? "default",
  });
}
