import type { DomainId } from "../shared/primitives.ts";
import type { PendingRequest } from "../runtime/runtime-request.ts";
import type { RuntimeMode } from "./provider-policy.ts";

export type ProviderSessionId = string;
export type ProviderThreadId = DomainId<"ProviderThreadId">;
export type ProviderTurnId = DomainId<"ProviderTurnId">;
export type RuntimeRequestId = string;
export type ProviderInteractionMode = "default" | "plan";
export interface ProviderCapabilities {
  readonly supportsResume: boolean;
  readonly supportsInterrupt: boolean;
  readonly supportsSteer: boolean;
  readonly supportsRollback: boolean;
  readonly supportsFork: boolean;
  readonly supportsModelSelection: boolean;
  readonly supportsUnload: boolean;
  readonly supportsEventSubscription: boolean;
  readonly supportedInteractionModes?: readonly ProviderInteractionMode[];
  readonly supportedRuntimeModes: readonly RuntimeMode[];
  /** Whether this driver enforces read-only isolation natively; absent/false must be refused for read-only delegation. */
  readonly canEnforceReadOnly?: boolean;
}

type ClosedRequest<T> = T extends PendingRequest
  ? Omit<T, "status"> & { readonly status: "resolved" | "expired" | "cancelled" }
  : never;
export type RuntimeRequest = PendingRequest | ClosedRequest<PendingRequest>;
