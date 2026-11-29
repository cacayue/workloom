import { z } from "zod";
import { errorInfoSchema } from "../shared/error.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { attemptSchema } from "./attempt.ts";
import { runSchema } from "./run.ts";
import { threadSendBlockSchema } from "./send-command.ts";
import { threadSchema } from "./thread.ts";

const timestamp = z.iso.datetime({ offset: true });
const sequence = z.int().nonnegative();

const threadProviderBindingSchema = z.object({
  instanceId: z.string(),
  providerThreadId: z.string(),
});

const summaryFields = {
  block: threadSendBlockSchema.nullable(),
  latestProvider: z.string().nullable(),
};
export const threadSummarySchema = z.union([
  threadSchema.options[0].extend(summaryFields),
  threadSchema.options[1].extend(summaryFields),
]);

const threadHistoryMessageSchema = z.object({
  messageId: z.string(),
  providerTurnId: z.string(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
});

const pendingRequestFields = {
  id: z.string(),
  providerSessionId: z.string(),
  providerTurnId: z.string().nullable(),
  status: z.literal("pending"),
};
export const pendingRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    ...pendingRequestFields,
    kind: z.literal("approval"),
    prompt: z.string(),
    allowedDecisions: z.array(z.enum(["accept", "acceptForSession", "acceptAlways", "decline", "cancel"])),
  }),
  z.object({
    ...pendingRequestFields,
    kind: z.literal("user_input"),
    questions: z.array(z.object({ id: z.string(), prompt: z.string() })),
  }),
]);

export type PendingRequest = DeepReadonly<z.infer<typeof pendingRequestSchema>>;

const threadSnapshotSchema = z.object({
  pendingRequests: z.array(pendingRequestSchema),
  thread: threadSummarySchema,
  // Last per-Thread sequence in this read view; zero before any changes.
  throughSeq: sequence,
  bindings: z.array(threadProviderBindingSchema),
  runs: z.array(runSchema),
  attempts: z.array(attemptSchema),
});

const threadHistoryValueSchema = z.object({
  threadId: z.string(),
  providerThreadId: z.string(),
  capturedAt: timestamp,
  title: z.string().nullable(),
  latestTurn: z.discriminatedUnion("status", [
    z.object({ providerTurnId: z.string(), status: z.enum(["running", "completed", "interrupted", "cancelled"]) }),
    z.object({ providerTurnId: z.string(), status: z.literal("failed"), error: errorInfoSchema }),
  ]).nullable(),
  messages: z.array(threadHistoryMessageSchema),
  toolCalls: z.array(z.object({
    toolCallId: z.string(),
    providerTurnId: z.string(),
    name: z.string(),
    status: z.enum(["running", "completed", "failed"]),
  })),
  pendingRequests: z.array(pendingRequestSchema),
});

const threadHistoryEntrySchema = z.discriminatedUnion("status", [
  z.object({ binding: threadProviderBindingSchema, status: z.literal("available"), value: threadHistoryValueSchema }),
  z.object({ binding: threadProviderBindingSchema, status: z.literal("unavailable"), message: z.string() }),
]);

export const threadSnapshotWithHistorySchema = threadSnapshotSchema.extend({
  history: z.array(threadHistoryEntrySchema).nullable(),
});

const threadChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("threadUpdated"), thread: threadSummarySchema }),
  z.object({ kind: z.literal("bindingUpdated"), binding: threadProviderBindingSchema }),
  z.object({ kind: z.literal("runUpdated"), run: runSchema }),
  z.object({ kind: z.literal("attemptUpdated"), attempt: attemptSchema }),
]);
const threadChangeEntrySchema = z.object({
  threadId: z.string(),
  seq: sequence,
  at: timestamp,
  change: threadChangeSchema,
});
export const threadChangesPageSchema = z.discriminatedUnion("resyncRequired", [
  z.object({ resyncRequired: z.literal(true) }),
  z.object({
    resyncRequired: z.literal(false),
    events: z.array(threadChangeEntrySchema),
    // Pass as afterSeq for the next page; unchanged on an empty page.
    nextAfterSeq: sequence,
  }),
]);

export type ThreadProviderBinding = DeepReadonly<z.infer<typeof threadProviderBindingSchema>>;
export type ThreadSummary = DeepReadonly<z.infer<typeof threadSummarySchema>>;
export type ThreadSnapshot = DeepReadonly<z.infer<typeof threadSnapshotSchema>>;
export type ThreadHistoryMessage = DeepReadonly<z.infer<typeof threadHistoryMessageSchema>>;
export type ThreadHistoryEntry = DeepReadonly<z.infer<typeof threadHistoryEntrySchema>>;
export type ThreadSnapshotWithHistory = DeepReadonly<z.infer<typeof threadSnapshotWithHistorySchema>>;
export type ThreadChange = DeepReadonly<z.infer<typeof threadChangeSchema>>;
export type ThreadChangeEntry = DeepReadonly<z.infer<typeof threadChangeEntrySchema>>;
export type ThreadChangesPage = DeepReadonly<z.infer<typeof threadChangesPageSchema>>;
