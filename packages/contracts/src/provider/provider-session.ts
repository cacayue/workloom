import type { DomainId } from "../shared/primitives.ts";
import type { PendingRequest } from "../runtime/runtime-request.ts";
import type { RuntimeMode } from "./provider-policy.ts";

export type ProviderSessionId = string;
export type ProviderThreadId = DomainId<"ProviderThreadId">;
export type ProviderTurnId = DomainId<"ProviderTurnId">;
export type RuntimeRequestId = string;
export type ProviderInteractionMode = "default" | "plan";
export const ORCHESTRATION_ERROR_CODES = [
  "driver_not_registered", "mcp_unavailable", "scope_not_enforceable",
  "artifact_unreadable", "slot_or_depth_limit",
] as const;
export type OrchestrationErrorCode = (typeof ORCHESTRATION_ERROR_CODES)[number];

export interface ProviderCapabilities {
  /** Configuration acceptance and actual model reachability require separate evidence. */
  readonly supportsMcpConfig?: boolean;
  readonly mcpToolsReachable?: boolean;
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
  /** Runtime modes that enforce a writable workspace without granting unrestricted access. */
  readonly workspaceWriteModes?: readonly RuntimeMode[];
}

type ClosedRequest<T> = T extends PendingRequest
  ? Omit<T, "status"> & { readonly status: "resolved" | "expired" | "cancelled" }
  : never;
export type RuntimeRequest = PendingRequest | ClosedRequest<PendingRequest>;
