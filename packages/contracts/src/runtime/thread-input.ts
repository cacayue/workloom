import { z } from "zod";
import type { ModelSelection } from "../provider/model-selection.ts";
import type { RequestedPolicy } from "./send-command.ts";
import type { ErrorInfo } from "../shared/error.ts";

export const deliveryModeSchema = z.enum(["auto", "steer", "queue"]);
export const inputSourceKindSchema = z.enum(["user", "continuation"]);
export const inputStatusSchema = z.enum(["queued", "dispatched", "cancelled"]);
export const queueStateSchema = z.enum(["active", "paused"]);
export const queuePauseReasonSchema = z.enum(["user_stop", "preflight_failed"]).nullable();
export const attachmentRefSchema = z.object({ id: z.string().min(1) });
export type DeliveryMode = z.infer<typeof deliveryModeSchema>;
export type InputSourceKind = z.infer<typeof inputSourceKindSchema>;
export type InputStatus = z.infer<typeof inputStatusSchema>;
export type QueueState = z.infer<typeof queueStateSchema>;
export type QueuePauseReason = z.infer<typeof queuePauseReasonSchema>;
export type AttachmentRef = z.infer<typeof attachmentRefSchema>;
export const continuationMetaSchema = z.object({ kind: z.enum(["restart_auto", "manual_resume"]), sourceRunId: z.string() });
export type ContinuationMeta = z.infer<typeof continuationMetaSchema>;
export interface ThreadInput {
  id: string;
  threadId: string;
  sourceKind: InputSourceKind;
  continuation: ContinuationMeta | null;
  deliveryMode: DeliveryMode;
  status: InputStatus;
  position: number;
  createdAt: string;
  updatedAt: string;
  prompt: string;
  selection: ModelSelection | null;
  policy: RequestedPolicy | null;
  attachments: readonly AttachmentRef[];
  targetRunId: string | null;
  lastPreflightError: ErrorInfo | null;
}
