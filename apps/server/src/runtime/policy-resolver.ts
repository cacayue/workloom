import {
  THREAD_RUNTIME_MODE,
  isRuntimeModeAbove,
  type FirstExecutionContext,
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

export interface DelegationReadOnlyPolicyInput {
  readonly parentRuntimeMode: RuntimeMode;
  readonly requestedMode?: RuntimeMode | undefined;
  readonly requestedInteraction?: RequestedPolicy["interactionMode"];
  readonly capabilities: Pick<ProviderCapabilities, "supportedRuntimeModes" | "canEnforceReadOnly">;
  readonly selectedOptions?: readonly { readonly id: string; readonly value: string }[] | undefined;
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

/**
 * Two-step read-only boundary for M1.7 delegation:
 * 1. Narrow effective ceiling to parentRuntimeMode ∩ read-only and refuse provider-private mode options.
 * 2. Require explicit driver proof (`canEnforceReadOnly === true` and `read-only` in supportedRuntimeModes).
 */
export function resolveDelegationReadOnlyPolicy(input: DelegationReadOnlyPolicyInput): Policy {
  const requested = input.requestedMode ?? "read-only";
  if (isRuntimeModeAbove(requested, "read-only") || isRuntimeModeAbove(requested, input.parentRuntimeMode)) {
    throw new DelegationScopeError(
      `Requested delegation mode '${requested}' exceeds read-only boundary (parent: '${input.parentRuntimeMode}')`,
    );
  }

  const forbiddenOptionIds = input.modeOptionIds?.length
    ? new Set([...DEFAULT_MODE_OPTION_IDS, ...input.modeOptionIds])
    : DEFAULT_MODE_OPTION_IDS;
  const modeOverride = input.selectedOptions?.find(opt => forbiddenOptionIds.has(opt.id));
  if (modeOverride) {
    throw new DelegationScopeError(
      `Read-only delegation cannot override provider mode option '${modeOverride.id}'`,
    );
  }

  if (input.capabilities.canEnforceReadOnly !== true || !input.capabilities.supportedRuntimeModes.includes("read-only")) {
    throw new DelegationScopeError("Target provider cannot enforce read-only isolation");
  }

  return {
    cwd: input.cwd,
    runtimeMode: "read-only",
    interactionMode: input.requestedInteraction ?? "default",
    maxRuntimeMode: "read-only",
  };
}
