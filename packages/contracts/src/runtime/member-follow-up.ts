import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import { RUNTIME_MODES } from "../provider/provider-policy.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { commandReceiptSchema } from "./send-command.ts";

const runtimeMode = z.enum(RUNTIME_MODES);
export const memberFollowUpPolicyRequestSchema = z.strictObject({
  selection: modelSelectionSchema.exactOptional(),
  runtimeMode: runtimeMode.exactOptional(),
});
export type MemberFollowUpPolicyRequest = DeepReadonly<z.infer<typeof memberFollowUpPolicyRequestSchema>>;

export const memberFollowUpPolicyReasonSchema = z.enum([
  "parent_policy_missing", "original_identity_unknown", "member_unavailable", "workspace_unavailable",
  "target_unavailable", "capabilities_unavailable", "mode_above_ceiling", "mode_not_supported",
  "policy_not_enforceable", "preview_changed",
]);
export type MemberFollowUpPolicyReason = z.infer<typeof memberFollowUpPolicyReasonSchema>;

const sourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("parent"), runId: z.string(), runtimeMode, maxRuntimeMode: runtimeMode.exactOptional() }),
  z.object({ kind: z.literal("preset"), runtimeMode: runtimeMode.exactOptional() }),
  z.object({ kind: z.enum(["explicit_read_only", "workspace_read_only", "legacy_continuation", "previous_run"]), runtimeMode }),
]);
const policyFields = {
  selection: modelSelectionSchema.exactOptional(),
  ceilingRuntimeMode: runtimeMode.exactOptional(),
  supportedRuntimeModes: z.array(runtimeMode),
  allowedRuntimeModes: z.array(runtimeMode),
  sources: z.array(sourceSchema),
};
export const memberFollowUpPolicySchema = z.discriminatedUnion("status", [
  z.object({ ...policyFields, status: z.literal("ready"), effectiveRuntimeMode: runtimeMode, selection: modelSelectionSchema }),
  z.object({ ...policyFields, status: z.literal("blocked"), blockedReason: memberFollowUpPolicyReasonSchema }),
]);
export type MemberFollowUpPolicy = DeepReadonly<z.infer<typeof memberFollowUpPolicySchema>>;

export const memberFollowUpReceiptSchema = z.object({
  receipt: commandReceiptSchema,
  selection: modelSelectionSchema,
  effectiveRuntimeMode: runtimeMode,
  boundRunId: z.string().nullable(),
  inputStatus: z.enum(["queued", "dispatched", "cancelled"]),
});
export type MemberFollowUpReceipt = DeepReadonly<z.infer<typeof memberFollowUpReceiptSchema>>;
