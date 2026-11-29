import { oc, type ContractProcedure } from "@orpc/contract";
import { z } from "zod";
import { errorEnvelopeSchema, type ErrorEnvelope } from "../shared/error.ts";
import { confirmReleaseBodySchema, confirmReleaseSuccessSchema, type ConfirmReleaseSuccess } from "./reconciliation.ts";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { requestedPolicySchema, acceptSendResultSchema, commandReceiptSchema, sendCommandBodySchema, type AcceptSendResult } from "./send-command.ts";
import {
  threadChangesPageSchema,
  threadSnapshotWithHistorySchema,
  threadSummarySchema,
  type ThreadChangesPage,
  type ThreadSnapshotWithHistory,
  type ThreadSummary,
} from "./thread-read.ts";

const errors = {
  BAD_REQUEST: { data: errorEnvelopeSchema },
  FORBIDDEN: { data: errorEnvelopeSchema },
  NOT_FOUND: { data: errorEnvelopeSchema },
  INTERNAL_SERVER_ERROR: { data: errorEnvelopeSchema },
};
const conflictErrors = {
  ...errors,
  CONFLICT: { data: errorEnvelopeSchema },
};
type ThreadErrors = Record<keyof typeof errors, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }>;
type ConflictErrors = Record<keyof typeof conflictErrors, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }>;
type ThreadProcedure<I, O, E extends Record<string, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }> = ThreadErrors> =
  ContractProcedure<z.ZodType<I, I>, z.ZodType<O, O>, E, Record<never, never>>;

// Query values stay in their URL form; the transport applies numeric conversion and defaults after validation.
const decimal = (min: number, max: number) => z.string().regex(/^\d+$/)
  .refine((value) => Number(value) >= min && Number(value) <= max);
const limit = decimal(1, 500).exactOptional();
const threadId = z.string().min(1);
const params = z.object({ threadId });

const listInput = z.object({ query: z.object({
  settled: z.enum(["true", "false"]).exactOptional(),
  limit,
}) });
const threadBindingBodySchema = z.union([
  z.object({ projectId: z.string().min(1), worktreeId: z.string().min(1).nullable() }),
  z.object({ projectId: z.null(), worktreeId: z.null() }),
]);
const nonBlank = z.string().regex(/\S/);
export const launchThreadBodySchema = z.object({
  commandId: nonBlank,
  threadId: nonBlank,
  binding: threadBindingBodySchema,
  prompt: nonBlank,
  policy: requestedPolicySchema.exactOptional(),
  selection: modelSelectionSchema.exactOptional(),
});
const launchInput = z.object({ body: launchThreadBodySchema });
const launchResult = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("accepted"), receipt: commandReceiptSchema, thread: threadSummarySchema }),
  z.object({ kind: z.literal("commandConflict") }),
]);
export type ThreadBinding = DeepReadonly<z.infer<typeof threadBindingBodySchema>>;
export type LaunchThreadBody = DeepReadonly<z.infer<typeof launchThreadBodySchema>>;
export type LaunchThreadResult = DeepReadonly<z.infer<typeof launchResult>>;
const snapshotInput = z.object({ params, query: z.object({
  includeHistory: z.enum(["true", "false"]).exactOptional(),
}) });
const changesInput = z.object({ params, query: z.object({
  afterSeq: decimal(0, Number.MAX_SAFE_INTEGER).exactOptional(),
  limit,
}) });
const sendInput = z.object({ params, body: sendCommandBodySchema });
const releaseInput = z.object({
  params: params.extend({ attemptId: z.string().min(1) }),
  body: confirmReleaseBodySchema,
});

export const respondRuntimeRequestBodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("approval"), decision: z.enum(["accept", "acceptForSession", "acceptAlways", "decline", "cancel"]) }),
  z.object({ kind: z.literal("user_input"), answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])) }),
]);
export type RespondRuntimeRequestBody = z.infer<typeof respondRuntimeRequestBodySchema>;
const respondInput = z.object({ params: params.extend({ requestId: nonBlank }), body: respondRuntimeRequestBodySchema });
const respondResult = z.object({ status: z.literal("resolved") });

const bindingInput = z.object({ params, body: threadBindingBodySchema });
const renameInput = z.object({ params, body: z.object({
  title: z.string().refine(value => {
    const title = value.trim();
    return title.length > 0 && [...title].length <= 80;
  }),
}) });
// oRPC's detailed decoder represents an absent HTTP body as undefined.
const lifecycleInput = z.object({ params, body: z.undefined().exactOptional() });
const cancelInput = z.object({ params: params.extend({ runId: z.string().min(1) }), body: z.undefined().exactOptional() });
const cancelResult = z.object({ runId: z.string(), status: z.enum(["requested", "cancelled"]) });
export type CancelRunResult = z.infer<typeof cancelResult>;

const threadProcedure = oc.errors(errors).route({ inputStructure: "detailed" });

const conflictProcedure = oc.errors(conflictErrors).route({ inputStructure: "detailed" });

export const threadsContract: {
  readonly list: ThreadProcedure<z.infer<typeof listInput>, readonly ThreadSummary[]>;
  readonly launch: ThreadProcedure<z.infer<typeof launchInput>, LaunchThreadResult, ConflictErrors>;
  readonly snapshot: ThreadProcedure<z.infer<typeof snapshotInput>, ThreadSnapshotWithHistory>;
  readonly changes: ThreadProcedure<z.infer<typeof changesInput>, ThreadChangesPage>;
  readonly send: ThreadProcedure<z.infer<typeof sendInput>, AcceptSendResult, ConflictErrors>;
  readonly respondRequest: ThreadProcedure<z.infer<typeof respondInput>, z.infer<typeof respondResult>, ConflictErrors>;
  readonly setBinding: ThreadProcedure<z.infer<typeof bindingInput>, ThreadSummary, ConflictErrors>;
  readonly rename: ThreadProcedure<z.infer<typeof renameInput>, ThreadSummary>;
  readonly settle: ThreadProcedure<z.infer<typeof lifecycleInput>, ThreadSummary, ConflictErrors>;
  readonly unsettle: ThreadProcedure<z.infer<typeof lifecycleInput>, ThreadSummary>;
  readonly cancelRun: ThreadProcedure<z.infer<typeof cancelInput>, CancelRunResult, ConflictErrors>;
  readonly release: ThreadProcedure<z.infer<typeof releaseInput>, ConfirmReleaseSuccess, ConflictErrors>;
} = {
  list: threadProcedure.route({ method: "GET", path: "/api/threads" }).input(listInput).output(z.array(threadSummarySchema)),
  launch: conflictProcedure.route({ method: "POST", path: "/api/threads/launch" }).input(launchInput).output(launchResult),
  snapshot: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}" }).input(snapshotInput).output(threadSnapshotWithHistorySchema),
  changes: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/changes" }).input(changesInput).output(threadChangesPageSchema),
  send: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/send" }).input(sendInput).output(acceptSendResultSchema),
  respondRequest: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/requests/{requestId}/respond" }).input(respondInput).output(respondResult),
  setBinding: conflictProcedure.route({ method: "PATCH", path: "/api/threads/{threadId}/binding" }).input(bindingInput).output(threadSummarySchema),
  rename: threadProcedure.route({ method: "PATCH", path: "/api/threads/{threadId}/title" }).input(renameInput).output(threadSummarySchema),
  settle: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/settle" }).input(lifecycleInput).output(threadSummarySchema),
  unsettle: threadProcedure.route({ method: "POST", path: "/api/threads/{threadId}/unsettle" }).input(lifecycleInput).output(threadSummarySchema),
  cancelRun: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/runs/{runId}/cancel" }).input(cancelInput).output(cancelResult),
  release: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/attempts/{attemptId}/release" }).input(releaseInput).output(confirmReleaseSuccessSchema),
};
