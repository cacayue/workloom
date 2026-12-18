import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { delegationResultDispositionRecordSchema } from "./delegation.ts";

const isoDateTime = z.iso.datetime({ offset: true });
const nonEmpty = z.string().min(1);

export const DELIVERABLE_RESPONSIBILITY_STATUSES = ["active", "completed", "terminated"] as const;
export type DeliverableResponsibilityStatus = (typeof DELIVERABLE_RESPONSIBILITY_STATUSES)[number];

export const RESPONSIBILITY_TRANSFER_ACTIONS = ["transfer", "complete", "terminate"] as const;
export type ResponsibilityTransferAction = (typeof RESPONSIBILITY_TRANSFER_ACTIONS)[number];

export const responsibilityAuthorizationSchema = z.object({
  deliverableRef: nonEmpty,
  action: z.enum(RESPONSIBILITY_TRANSFER_ACTIONS),
  expectedVersion: z.number().int().min(0),
  fromThreadId: z.string().nullable().exactOptional(),
  toThreadId: nonEmpty.exactOptional(),
});
export type ResponsibilityAuthorization = DeepReadonly<z.infer<typeof responsibilityAuthorizationSchema>>;

export const RESPONSIBILITY_BLOCK_REASONS = [
  "writer_active",
  "writer_unknown",
  "candidate_missing",
  "candidate_changed",
  "target_archived",
  "target_not_found",
  "target_read_only",
  "already_closed",
  "unauthorized_owner",
  "authorization_unverified",
] as const;
export type ResponsibilityBlockReason = (typeof RESPONSIBILITY_BLOCK_REASONS)[number];

export const deliverableCandidateBaselineSchema = z.object({
  branch: nonEmpty.exactOptional(),
  headCommit: nonEmpty.exactOptional(),
  checkoutPath: nonEmpty.exactOptional(),
  dirtyFingerprint: z.string().exactOptional(),
  summary: z.string().exactOptional(),
});
export type DeliverableCandidateBaseline = z.infer<typeof deliverableCandidateBaselineSchema>;

export const deliverableResponsibilitySchema = z.object({
  deliverableRef: nonEmpty,
  projectId: z.string().nullable(),
  title: z.string().exactOptional(),
  scopeBoundary: z.string().exactOptional(),
  ownerThreadId: nonEmpty,
  ownerThreadArchived: z.boolean(),
  ownerThreadDeleted: z.boolean(),
  executable: z.boolean(),
  version: z.number().int().min(1),
  status: z.enum(DELIVERABLE_RESPONSIBILITY_STATUSES),
  candidateBaseline: deliverableCandidateBaselineSchema.exactOptional(),
  evidenceRefs: z.array(nonEmpty),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  closedAt: isoDateTime.nullable(),
});
export type DeliverableResponsibility = z.infer<typeof deliverableResponsibilitySchema>;

export const responsibilityHandoffReceiptSchema = z.object({
  id: nonEmpty,
  deliverableRef: nonEmpty,
  version: z.number().int().min(1),
  action: z.enum(RESPONSIBILITY_TRANSFER_ACTIONS),
  fromThreadId: z.string().nullable(),
  fromThreadDeleted: z.boolean(),
  toThreadId: nonEmpty,
  authorizationInputId: nonEmpty.exactOptional(),
  authorizationBasis: nonEmpty,
  operator: nonEmpty,
  candidateBaseline: deliverableCandidateBaselineSchema.exactOptional(),
  evidenceRefs: z.array(nonEmpty),
  requestKey: nonEmpty,
  createdAt: isoDateTime,
});
export type ResponsibilityHandoffReceipt = z.infer<typeof responsibilityHandoffReceiptSchema>;

export const lateDelegationEvidenceSchema = z.object({
  delegationId: nonEmpty,
  handle: nonEmpty,
  originalParentThreadId: nonEmpty,
  childThreadId: nonEmpty,
  boundRunId: z.string().nullable(),
  status: nonEmpty,
  deliverableRef: nonEmpty,
  deliverableVersion: z.number().int().min(1).nullable(),
  settledAt: isoDateTime.nullable(),
  resultBody: z.string().exactOptional(),
  resultRefs: z.array(z.unknown()),
  resultDisposition: delegationResultDispositionRecordSchema.exactOptional(),
  staleForCurrentOwner: z.boolean(),
});
export type LateDelegationEvidence = z.infer<typeof lateDelegationEvidenceSchema>;

export const handoffReadQuerySchema = z.object({
  deliverableRef: nonEmpty.exactOptional(),
  ownerThreadId: nonEmpty.exactOptional(),
  includeClosed: z.boolean().exactOptional(),
});
export type HandoffReadQuery = DeepReadonly<z.infer<typeof handoffReadQuerySchema>>;

export const handoffReadResponseSchema = z.object({
  responsibilities: z.array(deliverableResponsibilitySchema),
  handoffs: z.array(responsibilityHandoffReceiptSchema),
  lateDelegations: z.array(lateDelegationEvidenceSchema).exactOptional(),
  currentCandidate: deliverableCandidateBaselineSchema.exactOptional(),
});
export type HandoffReadResponse = z.infer<typeof handoffReadResponseSchema>;

export const handoffTransferBodySchema = z.object({
  deliverableRef: nonEmpty,
  fromThreadId: z.string().nullable().exactOptional(),
  toThreadId: nonEmpty.exactOptional(),
  expectedVersion: z.number().int().min(0),
  requestKey: nonEmpty,
  action: z.enum(RESPONSIBILITY_TRANSFER_ACTIONS).exactOptional(),
  authorizationInputId: nonEmpty.exactOptional(),
  authorizationBasis: nonEmpty,
  operator: nonEmpty.exactOptional(),
  title: z.string().exactOptional(),
  scopeBoundary: z.string().exactOptional(),
  candidateBaseline: deliverableCandidateBaselineSchema.exactOptional(),
  evidenceRefs: z.array(nonEmpty).exactOptional(),
  associatedDelegationIds: z.array(nonEmpty).exactOptional(),
  associatedInputIds: z.array(nonEmpty).exactOptional(),
});
export type HandoffTransferBody = DeepReadonly<z.infer<typeof handoffTransferBodySchema>>;

export const handoffConfirmationProposalSchema = z.object({
  deliverableRef: nonEmpty,
  action: z.enum(RESPONSIBILITY_TRANSFER_ACTIONS),
  fromThreadId: z.string().nullable(),
  toThreadId: nonEmpty,
  expectedVersion: z.number().int().min(0),
  requestKey: nonEmpty,
  title: z.string().exactOptional(),
  scopeBoundary: z.string().exactOptional(),
  candidateBaseline: deliverableCandidateBaselineSchema.exactOptional(),
});
export type HandoffConfirmationProposal = z.infer<typeof handoffConfirmationProposalSchema>;

export const handoffTransferResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("transferred"),
    responsibility: deliverableResponsibilitySchema,
    receipt: responsibilityHandoffReceiptSchema,
  }),
  z.object({
    kind: z.literal("replayed"),
    responsibility: deliverableResponsibilitySchema,
    receipt: responsibilityHandoffReceiptSchema,
  }),
  z.object({
    kind: z.literal("confirmation_required"),
    requestId: nonEmpty,
    proposal: handoffConfirmationProposalSchema,
    message: z.string(),
  }),
  z.object({
    kind: z.literal("conflict"),
    reason: z.enum(["version_conflict", "owner_conflict", "request_key_conflict", "association_conflict"]),
    current: deliverableResponsibilitySchema.nullable(),
    message: z.string(),
  }),
  z.object({
    kind: z.literal("blocked"),
    reason: z.enum(RESPONSIBILITY_BLOCK_REASONS),
    current: deliverableResponsibilitySchema.nullable(),
    message: z.string(),
  }),
]);
export type HandoffTransferResult = z.infer<typeof handoffTransferResultSchema>;
