import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { dispatchLossSchema } from "./attempt.ts";

const nonBlank = z.string().regex(/\S/);
export const sendCommandBodySchema = z.object({
  scope: z.literal("local").exactOptional(),
  commandId: nonBlank,
  // The receipt fingerprints the original prompt, including whitespace.
  prompt: nonBlank,
  selection: modelSelectionSchema.exactOptional(),
});

/** Only these user-controlled fields contribute to the payload fingerprint. */
export type SendCommandPayload = DeepReadonly<Pick<z.infer<typeof sendCommandBodySchema>, "prompt" | "selection"> & { threadId: string }>;

export interface SendCommandInput extends SendCommandPayload {
  /** Authorization scope; the Host must check it before receipt lookup. */
  readonly scope: string;
  readonly commandId: string;
}

export const commandReceiptSchema = z.object({
  scope: z.string(),
  commandId: z.string(),
  threadId: z.string(),
  runId: z.string(),
  acceptedAt: z.iso.datetime({ offset: true }),
});

export const threadSendBlockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("threadBusy"), runId: z.string(), status: z.enum(["queued", "running"]) }),
  z.object({ kind: z.literal("needsReconciliation"), runId: z.string(), attemptId: z.string(), loss: dispatchLossSchema }),
]);

export const acceptSendResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("accepted"), receipt: commandReceiptSchema }),
  z.object({ kind: z.literal("commandConflict") }),
  threadSendBlockSchema,
]);

export type CommandReceipt = DeepReadonly<z.infer<typeof commandReceiptSchema>>;
export type ThreadSendBlock = DeepReadonly<z.infer<typeof threadSendBlockSchema>>;
export type AcceptSendResult = DeepReadonly<z.infer<typeof acceptSendResultSchema>>;
