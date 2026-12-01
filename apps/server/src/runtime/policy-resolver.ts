import { THREAD_RUNTIME_MODE, isRuntimeModeAbove, type RuntimeMode, type RequestedPolicy } from "@workloom/contracts";
import { RuntimeError } from "./runtime-errors.ts";

export function resolveExecutionPolicy({ requestedMode, requestedInteraction, supportedModes, slotReadonly, hostCeiling, cwd }: {
  requestedMode?: RuntimeMode | undefined;
  requestedInteraction?: RequestedPolicy["interactionMode"];
  supportedModes: readonly RuntimeMode[];
  slotReadonly: boolean;
  hostCeiling?: RuntimeMode;
  cwd: string;
}) {
  const ceiling = slotReadonly ? "read-only" : hostCeiling;
  const runtimeMode = requestedMode ?? THREAD_RUNTIME_MODE;
  if (!supportedModes.includes(runtimeMode) || isRuntimeModeAbove(runtimeMode, ceiling)) throw new RuntimeError("Runtime:PolicyNotAllowed");
  return { cwd, runtimeMode, interactionMode: requestedInteraction ?? "default", ...(ceiling && { maxRuntimeMode: ceiling }) };
}
