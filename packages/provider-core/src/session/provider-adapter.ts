import type {
  ProviderCapabilities, ProviderDriverKind, ProviderInstanceId,
} from "@workloom/contracts";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import type { ProviderSessionError } from "../host/errors.ts";
import type { ProviderSessionRuntime } from "./session-runtime.ts";
import type {
  ProviderOpenSessionInput, ProviderSelectionTransitionInput, ProviderSelectionTransitionPlan,
} from "./session-types.ts";

export interface ProviderAdapter {
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly getCapabilities: () => Effect.Effect<ProviderCapabilities, ProviderSessionError>;
  readonly planSelectionTransition?: (
    input: ProviderSelectionTransitionInput,
  ) => Effect.Effect<ProviderSelectionTransitionPlan, ProviderSessionError>;
  readonly openSession: (
    input: ProviderOpenSessionInput,
  ) => Effect.Effect<ProviderSessionRuntime, ProviderSessionError, Scope.Scope>;
}