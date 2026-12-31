import { z } from "zod";

export const DELIVERY_MODES = ["auto", "steer", "queue"] as const;
export const deliveryModeSchema = z.enum(DELIVERY_MODES);
export type DeliveryMode = typeof DELIVERY_MODES[number];
export const INPUT_SOURCE_KINDS = ["user", "continuation", "delegation_result"] as const;
export type InputSourceKind = typeof INPUT_SOURCE_KINDS[number];
export const INPUT_STATUSES = ["queued", "dispatched", "cancelled"] as const;
export const inputStatusSchema = z.enum(INPUT_STATUSES);
export const QUEUE_STATES = ["active", "paused"] as const;
export const queueStateSchema = z.enum(QUEUE_STATES);
export type QueueState = typeof QUEUE_STATES[number];
export const QUEUE_PAUSE_REASONS = ["user_stop", "preflight_failed"] as const;
export const queuePauseReasonSchema = z.enum(QUEUE_PAUSE_REASONS).nullable();
export type QueuePauseReason = z.infer<typeof queuePauseReasonSchema>;
export const SUPPORTED_IMAGE_MIME_TYPES = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" } as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_MESSAGE_ATTACHMENTS = 100;
export const MAX_TOTAL_IMAGE_BYTES = 80 * 1024 * 1024;
export const attachmentRefSchema = z.object({
  id: z.string().min(1), kind: z.enum(["image", "file"]), source: z.literal("pasted-text").exactOptional(), name: z.string().min(1).max(255),
  mimeType: z.string().min(1), sizeBytes: z.number().int().nonnegative(), sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).refine(ref => ref.sizeBytes <= (ref.kind === "image" ? MAX_IMAGE_BYTES : MAX_FILE_BYTES));
export type AttachmentRef = z.infer<typeof attachmentRefSchema>;
export const attachmentListSchema = z.array(attachmentRefSchema).max(MAX_MESSAGE_ATTACHMENTS)
  .refine(refs => refs.reduce((total, ref) => total + (ref.kind === "image" ? ref.sizeBytes : 0), 0) <= MAX_TOTAL_IMAGE_BYTES);
export const hasMessageContent = (body: { prompt: string; attachments?: readonly AttachmentRef[] }) =>
  body.prompt.trim().length > 0 || !!body.attachments?.length;
export const continuationMetaSchema = z.object({
  kind: z.enum(["restart_auto", "manual_resume"]), sourceRunId: z.string(),
  originalResume: z.literal(true).exactOptional(),
});
export type ContinuationMeta = z.infer<typeof continuationMetaSchema>;
export const delegationResultMetaSchema = z.object({
  delegationId: z.string().min(1),
  boundRunId: z.string().min(1),
  boundAttemptId: z.string().min(1).nullable(),
});
export type DelegationResultMeta = z.infer<typeof delegationResultMetaSchema>;
