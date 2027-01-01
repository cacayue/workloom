import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { attemptSchema } from "./attempt.ts";
import {
  delegationConsumptionStateSchema,
  delegationModeSchema,
  delegationStatusSchema,
  delegationTargetSchema,
} from "./delegation.ts";
import { RUN_STATUSES } from "./run.ts";
import { executionAdoptionRecordSchema, presetSourceVersionSchema } from "./target-resolution.ts";

const timestamp = z.iso.datetime({ offset: true });
const nonBlank = z.string().regex(/\S/);

export const MEMBER_REUSE_BLOCK_REASONS = [
  "cancelled",
  "thread_archived",
  "not_owned_by_parent",
  "caller_not_authorized",
  "checkout_unavailable",
  "target_unavailable",
] as const;
export type MemberReuseBlockReason = (typeof MEMBER_REUSE_BLOCK_REASONS)[number];

export const memberReuseEligibilitySchema = z.object({
  canFollowUp: z.boolean(),
  reasonCode: z.enum(MEMBER_REUSE_BLOCK_REASONS).exactOptional(),
  reasonMessage: z.string().exactOptional(),
});
export type MemberReuseEligibility = DeepReadonly<z.infer<typeof memberReuseEligibilitySchema>>;

export const memberTaskEntrySchema = z.object({
  delegationId: nonBlank,
  handle: nonBlank,
  parentRunId: nonBlank,
  followUpInputId: nonBlank.nullable(),
  boundRunId: nonBlank.nullable(),
  boundAttemptId: nonBlank.nullable(),
  executionRunId: nonBlank.exactOptional(),
  role: z.string().exactOptional(),
  title: z.string().exactOptional(),
  status: delegationStatusSchema,
  requestedTarget: delegationTargetSchema,
  actualTarget: delegationTargetSchema.nullable(),
  runtimeMode: delegationModeSchema,
  presetId: nonBlank.exactOptional(),
  presetSource: presetSourceVersionSchema.exactOptional(),
  adoption: executionAdoptionRecordSchema.exactOptional(),
  resultReady: z.boolean(),
  consumptionState: delegationConsumptionStateSchema.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  settledAt: timestamp.nullable(),
});
export type MemberTaskEntry = DeepReadonly<z.infer<typeof memberTaskEntrySchema>>;

export const memberUserCorrectionSchema = z.object({
  inputId: nonBlank,
  runId: nonBlank.nullable(),
  promptSummary: z.string(),
  deliveryUnknown: z.literal(true).exactOptional(),
  status: z.enum(["queued", "dispatched", "cancelled"]),
  createdAt: timestamp,
});
export type MemberUserCorrection = DeepReadonly<z.infer<typeof memberUserCorrectionSchema>>;

export const delegationMemberSummarySchema = z.object({
  childThreadId: nonBlank,
  parentThreadId: nonBlank,
  displayName: z.string(),
  latestHandle: nonBlank,
  latestDelegationId: nonBlank,
  latestStatus: delegationStatusSchema,
  runtimeMode: delegationModeSchema,
  requestedTarget: delegationTargetSchema,
  actualTarget: delegationTargetSchema.nullable(),
  presetId: nonBlank.exactOptional(),
  presetSource: presetSourceVersionSchema.exactOptional(),
  reuse: memberReuseEligibilitySchema,
  taskCount: z.number().int().nonnegative(),
  latestTaskAt: timestamp,
  tasks: z.array(memberTaskEntrySchema),
  corrections: z.array(memberUserCorrectionSchema).exactOptional(),
});
export type DelegationMemberSummary = DeepReadonly<z.infer<typeof delegationMemberSummarySchema>>;

export const memberRunAttemptDetailSchema = z.object({
  runId: nonBlank,
  inputId: nonBlank,
  status: z.enum(RUN_STATUSES),
  createdAt: timestamp,
  startedAt: timestamp.exactOptional(),
  finishedAt: timestamp.exactOptional(),
  attempts: z.array(attemptSchema.pick({ id: true, instanceId: true, dispatch: true, native: true })),
});
export type MemberRunAttemptDetail = DeepReadonly<z.infer<typeof memberRunAttemptDetailSchema>>;

export const memberDirectoryQuerySchema = z.object({
  parentThreadId: nonBlank,
  childThreadId: nonBlank.exactOptional(),
  includeTerminal: z.boolean().exactOptional(),
});
export type MemberDirectoryQuery = DeepReadonly<z.infer<typeof memberDirectoryQuerySchema>>;

export const memberDirectoryResponseSchema = z.object({
  parentThreadId: nonBlank,
  members: z.array(delegationMemberSummarySchema),
});
export type MemberDirectoryResponse = DeepReadonly<z.infer<typeof memberDirectoryResponseSchema>>;

export const memberAccessResponseSchema = z.object({
  member: delegationMemberSummarySchema,
  readable: z.boolean(),
});
export type MemberAccessResponse = DeepReadonly<z.infer<typeof memberAccessResponseSchema>>;

export const memberDetailResponseSchema = z.object({
  member: delegationMemberSummarySchema,
  runs: z.array(memberRunAttemptDetailSchema),
  readable: z.boolean(),
  gapReason: z.string().exactOptional(),
});
export type MemberDetailResponse = DeepReadonly<z.infer<typeof memberDetailResponseSchema>>;
