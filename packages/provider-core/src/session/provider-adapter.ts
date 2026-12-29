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
  readonly checkAuthentication?: () => Effect.Effect<boolean, ProviderSessionError>;
  readonly getCapabilities: () => Effect.Effect<ProviderCapabilities, ProviderSessionError>;
  readonly planSelectionTransition?: (
    input: ProviderSelectionTransitionInput,
  ) => Effect.Effect<ProviderSelectionTransitionPlan, ProviderSessionError>;
  /** Local history with binding validation; no model selection or executable session required. */
  readonly localSessions?: (cwd: string) => { providerThreadId: string; title: string; updatedAt: string }[];
  readonly readLocalHistory?: (cwd: string) => ProviderSessionRuntime["readThreadSnapshot"];
  readonly openSession: (
    input: ProviderOpenSessionInput,
  ) => Effect.Effect<ProviderSessionRuntime, ProviderSessionError, Scope.Scope>;
}