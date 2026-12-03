import { z } from "zod";

export const DELIVERY_MODES = ["auto", "steer", "queue"] as const;
export const deliveryModeSchema = z.enum(DELIVERY_MODES);
export type DeliveryMode = typeof DELIVERY_MODES[number];
export const INPUT_SOURCE_KINDS = ["user", "continuation"] as const;
export const inputSourceKindSchema = z.enum(INPUT_SOURCE_KINDS);
export type InputSourceKind = typeof INPUT_SOURCE_KINDS[number];
export const INPUT_STATUSES = ["queued", "dispatched", "cancelled"] as const;
export const inputStatusSchema = z.enum(INPUT_STATUSES);
export const QUEUE_STATES = ["active", "paused"] as const;
export const queueStateSchema = z.enum(QUEUE_STATES);
export type QueueState = typeof QUEUE_STATES[number];
export const QUEUE_PAUSE_REASONS = ["user_stop", "preflight_failed"] as const;
export const queuePauseReasonSchema = z.enum(QUEUE_PAUSE_REASONS).nullable();
export type QueuePauseReason = z.infer<typeof queuePauseReasonSchema>;
export const attachmentRefSchema = z.object({ id: z.string().min(1) });
export const continuationMetaSchema = z.object({ kind: z.enum(["restart_auto", "manual_resume"]), sourceRunId: z.string() });
export type ContinuationMeta = z.infer<typeof continuationMetaSchema>;
