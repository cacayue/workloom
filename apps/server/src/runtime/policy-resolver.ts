import { THREAD_RUNTIME_MODE, isRuntimeModeAbove, type FirstExecutionContext, type RuntimeMode, type RequestedPolicy } from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";

interface PolicyInput {
  requestedMode?: RuntimeMode | undefined;
  requestedInteraction?: RequestedPolicy["interactionMode"];
  supportedModes: readonly RuntimeMode[];
  slotReadonly: boolean;
  hostCeiling?: RuntimeMode;
}

type Policy = FirstExecutionContext["policy"];

export function resolveExecutionPolicy(input: PolicyInput & { cwd: string }): Policy;
export function resolveExecutionPolicy(input: PolicyInput): Omit<Policy, "cwd">;
export function resolveExecutionPolicy({ requestedMode, requestedInteraction, supportedModes, slotReadonly, hostCeiling, cwd }: PolicyInput & { cwd?: string }) {
  const ceiling = slotReadonly ? "read-only" : hostCeiling;
  const runtimeMode = requestedMode ?? THREAD_RUNTIME_MODE;
  if (!supportedModes.includes(runtimeMode) || isRuntimeModeAbove(runtimeMode, ceiling)) throw new RuntimeError("Runtime:PolicyNotAllowed");
  return { ...(cwd !== undefined && { cwd }), runtimeMode, interactionMode: requestedInteraction ?? "default", ...(ceiling && { maxRuntimeMode: ceiling }) };
}
