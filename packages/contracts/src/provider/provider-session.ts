import type { DomainId } from "../shared/primitives.ts";
import type { PendingRequest } from "../runtime/runtime-request.ts";
import type { RuntimeMode } from "./provider-policy.ts";

export type ProviderSessionId = string;
export type ProviderThreadId = DomainId<"ProviderThreadId">;
export type ProviderTurnId = DomainId<"ProviderTurnId">;
export type RuntimeRequestId = string;
export type ProviderInteractionMode = "default" | "plan";
export const ORCHESTRATION_ERROR_CODES = [
  "driver_not_registered", "model_unavailable", "mcp_unavailable", "scope_not_enforceable",
  "artifact_unreadable", "slot_or_depth_limit",
] as const;
export type OrchestrationErrorCode = (typeof ORCHESTRATION_ERROR_CODES)[number];

export const COMPACTION_OBSERVATION_CAPABILITIES = [
  "blocking_pre_hook",
  "post_notification",
  "none",
  "unknown",
] as const;
export type CompactionObservationCapability = (typeof COMPACTION_OBSERVATION_CAPABILITIES)[number];

export const COMPACTION_EVENT_PHASES = [
  "started",
  "completed",
  "failed",
  "cancelled",
] as const;
export type CompactionEventPhase = (typeof COMPACTION_EVENT_PHASES)[number];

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
  /** Declared compaction lifecycle observability; runtime events still govern what actually happened. */
  readonly compactionObservation?: CompactionObservationCapability;
}

type ClosedRequest<T> = T extends PendingRequest
  ? Omit<T, "status"> & { readonly status: "resolved" | "expired" | "cancelled" }
  : never;
export type RuntimeRequest = PendingRequest | ClosedRequest<PendingRequest>;
