import { z } from "zod";

const id = z.string().min(1).max(256);
const count = z.int().nonnegative();
const point = {
  provider: z.enum(["codex", "pi", "acp"]),
  version: z.string().max(40),
  model: id.nullable(),
  generation: id,
  sourceSeq: z.int().positive(),
  at: z.iso.datetime(),
};
const owner = { runId: id, attemptId: id };

export const conversationInsightSampleSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...point, ...owner, kind: z.literal("usage"), scope: z.literal("attempt"),
    basis: z.enum(["codex_total_delta", "pi_session_delta", "acp_prompt_response"]),
    precision: z.literal("reported"), unit: z.literal("token"),
    coverage: z.enum(["complete", "partial"]),
    reason: z.enum(["baseline_missing", "counter_reset", "incomplete", "compaction_in_interval"]).nullable(),
    counts: z.strictObject({
      input: count, output: count, cacheRead: count.nullable(), cacheWrite: count.nullable(),
      cacheReadIncludedInInput: z.boolean(),
    }).nullable(),
  }),
  z.strictObject({
    ...point, kind: z.literal("window"), scope: z.literal("session"),
    basis: z.enum(["codex_active", "codex_compaction_estimate", "pi_context_estimate", "acp_usage_update"]),
    precision: z.enum(["reported", "estimated"]), unit: z.literal("token"),
    used: count.nullable(), capacity: z.int().positive().nullable(),
  }),
  z.strictObject({
    ...point, kind: z.literal("compaction"), scope: z.literal("session"),
    eventKey: id, phase: z.enum(["started", "completed"]),
    basis: z.enum(["codex_item", "pi_entry"]),
  }),
]);

export const conversationInsightsQuerySchema = z.strictObject({
  threadId: id, projectId: id.nullable(),
  before: count.exactOptional(),
  limit: z.int().min(1).max(100).exactOptional(),
});
const entry = z.strictObject({ seq: z.int().positive(), sample: conversationInsightSampleSchema });
export const conversationInsightsPageSchema = z.strictObject({
  entries: z.array(entry).max(100),
  nextBefore: count.nullable(),
  latestWindow: entry.nullable(),
  latestAttempt: z.strictObject({ ...owner, generation: id }).nullable(),
  gaps: z.array(z.enum(["retention", "collector_loss", "recording_pending", "attempt_unobserved"])),
});
export type ConversationInsightSample = z.infer<typeof conversationInsightSampleSchema>;
export type ConversationInsightsQuery = z.infer<typeof conversationInsightsQuerySchema>;
export type ConversationInsightsPage = z.infer<typeof conversationInsightsPageSchema>;
