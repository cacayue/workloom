import { RUNTIME_MODES } from "../provider/provider-policy.ts";
import { pendingRequestSchema, runtimeRequestDecisionRecordSchema, runtimeRequestReviewSchema } from "./runtime-request.ts";
import { executionAdoptionRecordSchema, presetSourceVersionSchema } from "./target-resolution.ts";
import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { recoveryCommandKeySchema } from "./recovery-command.ts";

const timestamp = z.iso.datetime({ offset: true });
const interruptRequestKeySchema = z.union([z.string().min(1), recoveryCommandKeySchema]);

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


export const DELEGATION_CONSUMPTION_STATES = [
  "awaiting_read",
  "processing",
  "consumed",
  "interrupted_rereadable",
] as const;
export const delegationConsumptionStateSchema = z.enum(DELEGATION_CONSUMPTION_STATES);
export type DelegationConsumptionState = (typeof DELEGATION_CONSUMPTION_STATES)[number];

export const DELEGATION_RESULT_DISPOSITIONS = [
  "pending_review",
  "adopted",
  "rejected",
] as const;
export type DelegationResultDisposition = (typeof DELEGATION_RESULT_DISPOSITIONS)[number];

export const delegationResultDispositionRecordSchema = z.object({
  disposition: z.enum(DELEGATION_RESULT_DISPOSITIONS),
  basisInputId: z.string().min(1).exactOptional(),
  boardBlockId: z.string().min(1).exactOptional(),
  candidateRef: z.string().min(1).exactOptional(),
  note: z.string().max(1000).exactOptional(),
  recordedAt: timestamp,
  recordedByRunId: z.string().min(1).exactOptional(),
});
export type DelegationResultDispositionRecord = DeepReadonly<z.infer<typeof delegationResultDispositionRecordSchema>>;

export const recordDelegationDispositionBodySchema = z.strictObject({
  disposition: z.enum(DELEGATION_RESULT_DISPOSITIONS),
  note: z.string().max(1000).exactOptional(),
});
export type RecordDelegationDispositionBody = DeepReadonly<z.infer<typeof recordDelegationDispositionBodySchema>>;

export const delegationTargetSchema = modelSelectionSchema;
export type DelegationTarget = DeepReadonly<z.infer<typeof delegationTargetSchema>>;

export const delegationModeSchema = z.enum(RUNTIME_MODES);
const permissions = {
  runtimeMode: delegationModeSchema.exactOptional(),
  canFollowUp: z.boolean().exactOptional(),
  readOnly: z.boolean().exactOptional(),
};

export function delegationPermissions(value: Pick<DelegationSummary, "runtimeMode" | "canFollowUp">) {
  return { runtimeMode: value.runtimeMode ?? "read-only", canFollowUp: value.canFollowUp ?? false };
}

export const delegationSummarySchema = z.object({
  id: z.string().min(1),
  parentThreadId: z.string().min(1),
  parentRunId: z.string().min(1),
  role: z.string().regex(/\S/).exactOptional(),
  title: z.string().regex(/\S/).exactOptional(),
  taskSummary: z.string().min(1).exactOptional(),
  handle: z.string().min(1),
  childThreadId: z.string().min(1),
  followUpInputId: z.string().min(1).nullable().exactOptional(),
  boundRunId: z.string().min(1).nullable(),
  boundAttemptId: z.string().min(1).nullable(),
  ...permissions,
  requestedTarget: delegationTargetSchema,
  actualTarget: delegationTargetSchema.nullable(),
  presetId: z.string().regex(/\S/).exactOptional(),
  presetSource: presetSourceVersionSchema.exactOptional(),
  adoption: executionAdoptionRecordSchema.exactOptional(),
  status: delegationStatusSchema,
  pendingRequests: z.array(pendingRequestSchema).exactOptional(),
  requestDecisions: z.array(runtimeRequestDecisionRecordSchema).exactOptional(),
  requestReviews: z.array(runtimeRequestReviewSchema).exactOptional(),
  blockedReason: z.string().nullable(),
  resultReady: z.boolean(),
  consumptionState: delegationConsumptionStateSchema.nullable(),
  resultDisposition: delegationResultDispositionRecordSchema.exactOptional(),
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

export const DELEGATION_DELIVERABLE_SOURCES = ["checkpoint", "registered"] as const;
export type DelegationDeliverableSource = (typeof DELEGATION_DELIVERABLE_SOURCES)[number];

export const delegationDeliverableSchema = z.object({
  kind: z.enum(["file", "pr_link"]),
  ref: z.string().min(1),
  source: z.enum(DELEGATION_DELIVERABLE_SOURCES),
  delegationId: z.string().min(1),
  childThreadId: z.string().min(1),
  boundRunId: z.string().min(1),
  boundAttemptId: z.string().min(1).nullable().exactOptional(),
  turnId: z.string().min(1).exactOptional(),
  status: z.enum(["added", "modified", "renamed", "untracked"]).exactOptional(),
  registeredAt: timestamp.exactOptional(),
});
export type DelegationDeliverable = DeepReadonly<z.infer<typeof delegationDeliverableSchema>>;

export const registerDelegationDeliverablesBodySchema = z.strictObject({
  requestKey: z.string().min(1).max(256).regex(/\S/),
  boundRunId: z.string().min(1).max(256).regex(/\S/),
  items: z.array(z.strictObject({
    kind: z.enum(["file", "pr_link"]),
    ref: z.string().min(1).max(2048).regex(/\S/),
  })).min(1).max(64),
});
export type RegisterDelegationDeliverablesBody = DeepReadonly<z.infer<typeof registerDelegationDeliverablesBodySchema>>;

export const registerDelegationDeliverablesResultSchema = z.object({
  delegationId: z.string().min(1),
  boundRunId: z.string().min(1),
  deliverables: z.array(delegationDeliverableSchema),
});
export type RegisterDelegationDeliverablesResult = DeepReadonly<z.infer<typeof registerDelegationDeliverablesResultSchema>>;

export const delegationResultViewSchema = z.object({
  delegationId: z.string().min(1),
  handle: z.string().min(1),
  ...permissions,
  status: delegationStatusSchema,
  resultReady: z.boolean(),
  body: z.string().exactOptional(),
  refs: z.array(z.unknown()),
  deliverables: z.array(delegationDeliverableSchema).exactOptional(),
  presetSource: presetSourceVersionSchema.exactOptional(),
  adoption: executionAdoptionRecordSchema.exactOptional(),
  resultDisposition: delegationResultDispositionRecordSchema.exactOptional(),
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

export const DELEGATION_INTERRUPT_OUTCOMES = [
  "accepted",
  "already_ended",
  "run_mismatch",
  "rejected",
  "unknown",
  "replay_unavailable",
] as const;
export type DelegationInterruptOutcome = (typeof DELEGATION_INTERRUPT_OUTCOMES)[number];

export const interruptDelegationBodySchema = z.object({
  expectedRunId: z.string().min(1),
  expectedChildThreadId: z.string().min(1).exactOptional(),
  requestKey: interruptRequestKeySchema.exactOptional(),
  reason: z.string().exactOptional(),
});
export type InterruptDelegationBody = DeepReadonly<z.infer<typeof interruptDelegationBodySchema>>;

export const interruptDelegationResultSchema = z.object({
  delegationId: z.string().min(1),
  handle: z.string().min(1),
  childThreadId: z.string().min(1),
  role: z.string().regex(/\S/).exactOptional(),
  title: z.string().regex(/\S/).exactOptional(),
  taskSummary: z.string().min(1).exactOptional(),
  expectedRunId: z.string().min(1),
  actualRunId: z.string().min(1).nullable(),
  outcome: z.enum(DELEGATION_INTERRUPT_OUTCOMES),
  canFollowUp: z.boolean(),
  runEnded: z.boolean().exactOptional(),
  writerExitConfirmed: z.boolean(),
  requestKey: interruptRequestKeySchema.exactOptional(),
  message: z.string().exactOptional(),
});
export type InterruptDelegationResult = DeepReadonly<z.infer<typeof interruptDelegationResultSchema>>;
