import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

const approvalDecision = z.enum(["accept", "acceptForSession", "acceptAlways", "decline", "cancel"]);
const pendingRequestFields = {
  id: z.string(),
  attemptId: z.string().min(1).exactOptional(),
  providerSessionId: z.string(),
  providerTurnId: z.string().nullable(),
  status: z.literal("pending"),
};
export const pendingRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    ...pendingRequestFields,
    kind: z.literal("approval"),
    prompt: z.string(),
    allowedDecisions: z.array(approvalDecision),
  }),
  z.object({
    ...pendingRequestFields,
    kind: z.literal("user_input"),
    questions: z.array(z.object({
      id: z.string(), prompt: z.string(), header: z.string().exactOptional(),
      options: z.array(z.object({
        id: z.string(), label: z.string(), description: z.string().exactOptional(),
      })).exactOptional(),
      multiSelect: z.boolean().exactOptional(), allowCustomInput: z.boolean().exactOptional(),
      isSecret: z.boolean().exactOptional(),
    })),
  }),
]);

export type PendingRequest = DeepReadonly<z.infer<typeof pendingRequestSchema>>;

const answerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("approval"), decision: approvalDecision }),
  z.object({ kind: z.literal("user_input"), answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])) }),
]);
export type RuntimeRequestAnswer = DeepReadonly<z.infer<typeof answerSchema>>;
export const respondRuntimeRequestBodySchema = answerSchema.and(z.object({ attemptId: z.string().regex(/\S/) }));
export type RespondRuntimeRequestBody = DeepReadonly<z.infer<typeof respondRuntimeRequestBodySchema>>;

export type ProviderApprovalDecision = Extract<RespondRuntimeRequestBody, { kind: "approval" }>["decision"];
export type ProviderUserInputAnswers = Extract<RespondRuntimeRequestBody, { kind: "user_input" }>["answers"];
export type ProviderUserInputQuestion = Extract<PendingRequest, { kind: "user_input" }>["questions"][number];

export const RUNTIME_REQUEST_DECISION_OUTCOMES = ["allowed", "declined", "cancelled", "answered"] as const;
export type RuntimeRequestDecisionOutcome = (typeof RUNTIME_REQUEST_DECISION_OUTCOMES)[number];

/**
 * Minimal durable decision receipt persisted in `thread_events` only after the Provider accepts a response.
 * Never stores `user_input` answers or secret prompts.
 */
export const runtimeRequestDecisionRecordSchema = z.object({
  requestId: z.string().min(1),
  runId: z.string().min(1),
  attemptId: z.string().min(1),
  kind: z.enum(["approval", "user_input"]),
  outcome: z.enum(RUNTIME_REQUEST_DECISION_OUTCOMES),
  approvalDecision: approvalDecision.exactOptional(),
  promptSummary: z.string().max(240).exactOptional(),
  decidedBy: z.enum(["user", "agent"]),
  decidedAt: z.iso.datetime({ offset: true }),
});
export type RuntimeRequestDecisionRecord = DeepReadonly<z.infer<typeof runtimeRequestDecisionRecordSchema>>;

/** Read-only evidence of a submission, never an actionable or replayable request. */
export const runtimeRequestReviewSchema = runtimeRequestDecisionRecordSchema.pick({
  requestId: true, runId: true, attemptId: true, kind: true,
}).extend({
  startedAt: z.iso.datetime({ offset: true }),
  state: z.enum(["unconfirmed", "auditPending"]),
});
export type RuntimeRequestReview = DeepReadonly<z.infer<typeof runtimeRequestReviewSchema>>;
