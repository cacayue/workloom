import { pendingRequestSchema } from "./runtime-request.ts";
import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";

const timestamp = z.iso.datetime({ offset: true });

export const DELEGATION_ACTIVE_STATUSES = [
  "queued",
  "starting",
  "running",
  "blocked",
  "recovering",
  "awaiting_restart_continuation",
] as const;

export const DELEGATION_TERMINAL_STATUSES = [
  "completed",
  "failed",
  "child_exited",
  "interrupted",
  "cancelled",
] as const;

export const DELEGATION_STATUSES = [...DELEGATION_ACTIVE_STATUSES, ...DELEGATION_TERMINAL_STATUSES] as const;
export const delegationStatusSchema = z.enum(DELEGATION_STATUSES);
export type DelegationStatus = (typeof DELEGATION_STATUSES)[number];

export const DELEGATION_READONLY_VERIFICATIONS = ["clean", "violation", "unverifiable"] as const;
export const delegationReadonlyVerificationSchema = z.enum(DELEGATION_READONLY_VERIFICATIONS);
export type DelegationReadonlyVerification = (typeof DELEGATION_READONLY_VERIFICATIONS)[number];

export const DELEGATION_CONSUMPTION_STATES = [
  "awaiting_read",
  "processing",
  "consumed",
  "interrupted_rereadable",
] as const;
export const delegationConsumptionStateSchema = z.enum(DELEGATION_CONSUMPTION_STATES);
export type DelegationConsumptionState = (typeof DELEGATION_CONSUMPTION_STATES)[number];

export const delegationTargetSchema = modelSelectionSchema;
export type DelegationTarget = DeepReadonly<z.infer<typeof delegationTargetSchema>>;

export const writeScopeSchema = z.enum(["read-only", "workspace-write"]);
const permissions = {
  writeScope: writeScopeSchema.exactOptional(),
  canFollowUp: z.boolean().exactOptional(),
  readOnly: z.boolean().exactOptional(),
};

export function delegationPermissions(value: Pick<DelegationSummary, "writeScope" | "canFollowUp">) {
  return { writeScope: value.writeScope ?? "read-only", canFollowUp: value.canFollowUp ?? false };
}

export const delegationSummarySchema = z.object({
  id: z.string().min(1),
  parentThreadId: z.string().min(1),
  parentRunId: z.string().min(1),
  role: z.string().regex(/\S/).exactOptional(),
  title: z.string().regex(/\S/).exactOptional(),
  handle: z.string().min(1),
  childThreadId: z.string().min(1),
  followUpInputId: z.string().min(1).nullable().exactOptional(),
  boundRunId: z.string().min(1).nullable(),
  boundAttemptId: z.string().min(1).nullable(),
  ...permissions,
  requestedTarget: delegationTargetSchema,
  actualTarget: delegationTargetSchema.nullable(),
  status: delegationStatusSchema,
  pendingRequests: z.array(pendingRequestSchema).exactOptional(),
  blockedReason: z.string().nullable(),
  readonlyVerification: delegationReadonlyVerificationSchema.nullable(),
  resultReady: z.boolean(),
  consumptionState: delegationConsumptionStateSchema.nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  settledAt: timestamp.nullable(),
  readAt: timestamp.nullable(),
  consumedAt: timestamp.nullable(),
  elapsedMs: z.number().int().nonnegative(),
});
export type DelegationSummary = DeepReadonly<z.infer<typeof delegationSummarySchema>>;

export const delegationNotDispatchedSchema = z.object({
  inputId: z.string().min(1),
  parentRunId: z.string().min(1).nullable(),
  requestedTarget: delegationTargetSchema,
  status: z.literal("not_dispatched"),
  reasonCode: z.string().min(1),
  reasonMessage: z.string().nullable(),
  at: timestamp,
});
export type DelegationNotDispatched = DeepReadonly<z.infer<typeof delegationNotDispatchedSchema>>;

export const delegationListResponseSchema = z.object({
  items: z.array(delegationSummarySchema),
  notDispatched: z.array(delegationNotDispatchedSchema),
});
export type DelegationListResponse = DeepReadonly<z.infer<typeof delegationListResponseSchema>>;

export const delegationResultViewSchema = z.object({
  delegationId: z.string().min(1),
  handle: z.string().min(1),
  ...permissions,
  status: delegationStatusSchema,
  resultReady: z.boolean(),
  readonlyVerification: delegationReadonlyVerificationSchema.nullable().exactOptional(),
  body: z.string().exactOptional(),
  refs: z.array(z.unknown()),
  error: z.string().exactOptional(),
});
export type DelegationResultView = DeepReadonly<z.infer<typeof delegationResultViewSchema>>;

export const cancelDelegationResultSchema = z.object({
  delegationId: z.string().min(1),
  handle: z.string().min(1),
  status: delegationStatusSchema,
  alreadyTerminal: z.boolean(),
  requestedTarget: delegationTargetSchema,
  actualTarget: delegationTargetSchema.nullable(),
});
export type CancelDelegationResult = DeepReadonly<z.infer<typeof cancelDelegationResultSchema>>;
