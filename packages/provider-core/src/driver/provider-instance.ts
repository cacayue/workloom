import type { ProviderConsumeResetCreditOutcome, ProviderDriverKind, ProviderInstanceId } from "@workloom/contracts";
import type { ManagedServerProvider, ProviderWorkspaceSnapshot } from "./snapshot.ts";
import type * as Effect from "effect/Effect";
import type * as Stream from "effect/Stream";
import type { ProviderDriverError } from "../host/errors.ts";
import type { ProviderTextGeneration } from "./text-generation.ts";
import type { ProviderAdapter } from "../session/provider-adapter.ts";


export interface ProviderContinuationIdentity {
  readonly driverKind: ProviderDriverKind;
  readonly continuationKey: string;
}

export function defaultProviderContinuationIdentity(input: {
  readonly driverKind: ProviderDriverKind;
  readonly instanceId: ProviderInstanceId;
}): ProviderContinuationIdentity {
  return {
    driverKind: input.driverKind,
    continuationKey: `${input.driverKind}:instance:${input.instanceId}`,
  };
}

export interface ProviderInstance {
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly continuationIdentity: ProviderContinuationIdentity;
  readonly displayName: string | undefined;
  readonly accentColor?: string | undefined;
  readonly enabled: boolean;
  readonly snapshot: ManagedServerProvider;
  readonly adapter: ProviderAdapter;
  readonly textGeneration?: ProviderTextGeneration;
  readonly snapshotForCwd?: (
    cwd: string,
  ) => Effect.Effect<ProviderWorkspaceSnapshot, ProviderDriverError>;
  /**
   * Cwds whose workspace skills may have changed. The registry rescans only cwds already
   * requested. The stream must end when the instance is torn down.
   */
  readonly workspaceRescans?: Stream.Stream<string>;
  readonly refreshModels?: () => Effect.Effect<void, ProviderDriverError>;
  readonly invalidateCaches?: Effect.Effect<void>;
  /** Moves a long-lived service onto a newly updated binary before its version is read back. */
  readonly afterUpdate?: Effect.Effect<void, ProviderDriverError>;
  readonly consumeResetCredit?: (
    creditId: string | undefined,
  ) => Effect.Effect<ProviderConsumeResetCreditOutcome, ProviderDriverError>;
}