import { threadReferencesSchema } from "./thread-reference.ts";
import { attachmentListSchema, hasMessageContent, deliveryModeSchema } from "./thread-input.ts";
import { executionMentionsSchema } from "./execution-presets.ts";
import { promptFragmentsSchema, validatePromptFragmentsConsistency } from "./prompt-fragments.ts";
import { responsibilityAuthorizationSchema } from "./responsibility.ts";
import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";

import { RUNTIME_MODES } from "../provider/provider-policy.ts";

export const requestedPolicySchema = z.object({
  runtimeMode: z.enum(RUNTIME_MODES).exactOptional(),
  interactionMode: z.enum(["default", "plan"]).exactOptional(),
});
export type RequestedPolicy = DeepReadonly<z.infer<typeof requestedPolicySchema>>;

export const LOCAL_COMMAND_SCOPE = "local";

const nonBlank = z.string().regex(/\S/);
export const sendCommandBodySchema = z.object({
  scope: z.literal(LOCAL_COMMAND_SCOPE).exactOptional(),
  commandId: nonBlank,
  // The receipt fingerprints the original prompt, including whitespace.
  prompt: z.string(),
  promptFragments: promptFragmentsSchema.exactOptional(),
  deliveryMode: deliveryModeSchema.exactOptional(),
  references: threadReferencesSchema.exactOptional(),
  executionMentions: executionMentionsSchema.exactOptional(),
  attachments: attachmentListSchema.exactOptional(),
  policy: requestedPolicySchema.exactOptional(),
  selection: modelSelectionSchema.exactOptional(),
  collaborationEnabled: z.boolean().exactOptional(),
  deliverableRef: nonBlank.exactOptional(),
  responsibilityAuthorization: responsibilityAuthorizationSchema.exactOptional(),
}).refine(hasMessageContent).superRefine((body, ctx) => {
  const issue = validatePromptFragmentsConsistency({
    prompt: body.prompt,
    promptFragments: body.promptFragments,
    references: body.references,
    executionMentions: body.executionMentions,
    checkReferences: body.references !== undefined,
    checkExecutionMentions: body.executionMentions !== undefined,
  });
  if (issue) ctx.addIssue({ code: "custom", path: ["promptFragments"], message: issue });
});

/** Only these user-controlled fields contribute to the payload fingerprint. */
export type SendCommandPayload = DeepReadonly<Pick<z.infer<typeof sendCommandBodySchema>, "prompt" | "promptFragments" | "selection" | "policy" | "deliveryMode" | "attachments" | "references" | "executionMentions" | "collaborationEnabled" | "deliverableRef" | "responsibilityAuthorization"> & {
  threadId: string;
  /** Only the managed follow-up route accepts a pinned steer target. */
  expectedRunId?: string;
}>;

export interface SendCommandInput extends SendCommandPayload {
  readonly intent?: "retry";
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

export const acceptSendResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("accepted"), receipt: commandReceiptSchema }),
  z.object({ kind: z.literal("commandConflict") }),
]);

export type CommandReceipt = DeepReadonly<z.infer<typeof commandReceiptSchema>>;
export type AcceptSendResult = DeepReadonly<z.infer<typeof acceptSendResultSchema>>;
