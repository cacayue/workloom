import { supportsInteraction } from "../shared/interaction-mode.ts";
import {
  THREAD_RUNTIME_MODE, delegationModes,
  isRuntimeModeAbove,
  type FirstExecutionContext,
  type ModelSelection,
  type ProviderCapabilities,
  type RuntimeMode,
  type RequestedPolicy,
} from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";

interface PolicyInput {
  requestedMode?: RuntimeMode | undefined;
  requestedInteraction?: RequestedPolicy["interactionMode"];
  supportedModes: readonly RuntimeMode[];
  slotReadonly: boolean;
  hostCeiling?: RuntimeMode;
}

type Policy = FirstExecutionContext["policy"];

export class DelegationScopeError extends Error {
  readonly code = "scope_not_enforceable" as const;

  constructor(message: string) {
    super(message);
    this.name = "DelegationScopeError";
  }
}

const DEFAULT_MODE_OPTION_IDS = new Set(["session_mode", "mode", "acp_session_mode"]);

interface DelegationPolicyInput {
  readonly parentInteractionMode?: RequestedPolicy["interactionMode"];
  readonly parentRuntimeMode: RuntimeMode;
  readonly parentMaxRuntimeMode?: RuntimeMode;
  readonly requestedMode?: RuntimeMode | undefined;
  readonly requestedInteraction?: RequestedPolicy["interactionMode"];
  readonly capabilities: Pick<ProviderCapabilities, "supportedRuntimeModes" | "canEnforceReadOnly" | "supportedInteractionModes">;
  readonly selectedOptions?: ModelSelection["options"];
  readonly modeOptionIds?: readonly string[] | undefined;
  readonly cwd: string;
}

export function resolveExecutionPolicy(input: PolicyInput & { cwd: string }): Policy;
export function resolveExecutionPolicy(input: PolicyInput): Omit<Policy, "cwd">;
export function resolveExecutionPolicy({ requestedMode, requestedInteraction, supportedModes, slotReadonly, hostCeiling, cwd }: PolicyInput & { cwd?: string }) {
  const ceiling = slotReadonly ? "read-only" : hostCeiling;
  const runtimeMode = requestedMode ?? THREAD_RUNTIME_MODE;
  if (!supportedModes.includes(runtimeMode) || isRuntimeModeAbove(runtimeMode, ceiling)) throw new RuntimeError("Runtime:PolicyNotAllowed");
  return { ...(cwd !== undefined && { cwd }), runtimeMode, interactionMode: requestedInteraction ?? "default", ...(ceiling && { maxRuntimeMode: ceiling }) };
}

export function resolveDelegationPolicy(input: DelegationPolicyInput): Policy {
  const { capabilities, parentRuntimeMode } = input;
  const interactionMode = input.requestedInteraction ?? input.parentInteractionMode ?? "default";
  if (!supportsInteraction(capabilities, interactionMode))
    throw new DelegationScopeError("Unsupported delegation interaction mode");

  const ceiling = isRuntimeModeAbove(parentRuntimeMode, input.parentMaxRuntimeMode)
    ? input.parentMaxRuntimeMode!
    : parentRuntimeMode;
  const modes = delegationModes(capabilities, ceiling);
  const desired = input.requestedMode ?? ceiling;
  // ADR 0028 still permits implicit narrowing below full-access. Explicit modes stay exact.
  const runtimeMode = input.requestedMode === undefined && ceiling !== "full-access"
    ? modes.at(-1)
    : desired;
  if (!runtimeMode || !modes.includes(runtimeMode))
    throw new DelegationScopeError(`Runtime mode '${desired}' is unavailable within parent permissions '${ceiling}'`);

  const forbiddenOptionIds = input.modeOptionIds?.length
    ? new Set([...DEFAULT_MODE_OPTION_IDS, ...input.modeOptionIds])
    : DEFAULT_MODE_OPTION_IDS;
  const modeOverride = input.selectedOptions?.find(opt => forbiddenOptionIds.has(opt.id));
  if (modeOverride) {
    throw new DelegationScopeError(
      `Delegation cannot override provider mode option '${modeOverride.id}'`,
    );
  }

  return { cwd: input.cwd, runtimeMode, interactionMode, maxRuntimeMode: runtimeMode };
}
