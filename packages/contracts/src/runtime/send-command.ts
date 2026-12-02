import { attachmentRefSchema, deliveryModeSchema } from "./thread-input.ts";
import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";

import { RUNTIME_MODES } from "../provider/provider-policy.ts";

export const requestedPolicySchema = z.object({
  runtimeMode: z.enum(RUNTIME_MODES).exactOptional(),
  interactionMode: z.enum(["default", "plan"]).exactOptional(),
});
export type RequestedPolicy = z.infer<typeof requestedPolicySchema>;

const nonBlank = z.string().regex(/\S/);
export const sendCommandBodySchema = z.object({
  scope: z.literal("local").exactOptional(),
  commandId: nonBlank,
  // The receipt fingerprints the original prompt, including whitespace.
  prompt: nonBlank,
  deliveryMode: deliveryModeSchema.exactOptional(),
  attachments: z.array(attachmentRefSchema).exactOptional(),
  policy: requestedPolicySchema.exactOptional(),
  selection: modelSelectionSchema.exactOptional(),
});

/** Only these user-controlled fields contribute to the payload fingerprint. */
export type SendCommandPayload = DeepReadonly<Pick<z.infer<typeof sendCommandBodySchema>, "prompt" | "selection" | "policy" | "deliveryMode" | "attachments"> & { threadId: string }>;

export interface SendCommandInput extends SendCommandPayload {
  /** Authorization scope; the Host must check it before receipt lookup. */
  readonly scope: string;
  readonly commandId: string;
}

export const commandReceiptSchema = z.object({
  scope: z.string(),
  commandId: z.string(),
  threadId: z.string(),
  inputId: z.string(),
  runId: z.string().nullable(),
  acceptedAt: z.iso.datetime({ offset: true }),
});

export const threadSendBlockSchema = z.object({ kind: z.literal("threadBusy"), runId: z.string(), status: z.enum(["queued", "running"]) });

export const acceptSendResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("accepted"), receipt: commandReceiptSchema }),
  z.object({ kind: z.literal("commandConflict") }),
  threadSendBlockSchema,
]);

export type CommandReceipt = DeepReadonly<z.infer<typeof commandReceiptSchema>>;
export type ThreadSendBlock = DeepReadonly<z.infer<typeof threadSendBlockSchema>>;
export type AcceptSendResult = DeepReadonly<z.infer<typeof acceptSendResultSchema>>;
