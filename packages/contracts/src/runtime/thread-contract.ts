import { oc, type ContractProcedure } from "@orpc/contract";
import { z } from "zod";
import { errorEnvelopeSchema, type ErrorEnvelope } from "../shared/error.ts";
import { confirmReleaseBodySchema, confirmReleaseSuccessSchema, type ConfirmReleaseSuccess } from "./reconciliation.ts";
import { acceptSendResultSchema, sendCommandBodySchema, type AcceptSendResult } from "./send-command.ts";
import {
  threadChangesPageSchema,
  threadSnapshotWithHistorySchema,
  threadSummarySchema,
  type ThreadChangesPage,
  type ThreadSnapshotWithHistory,
  type ThreadSummary,
} from "./thread-read.ts";
import { threadStatusSchema } from "./thread.ts";

const errors = {
  BAD_REQUEST: { data: errorEnvelopeSchema },
  FORBIDDEN: { data: errorEnvelopeSchema },
  NOT_FOUND: { data: errorEnvelopeSchema },
  INTERNAL_SERVER_ERROR: { data: errorEnvelopeSchema },
};
const releaseErrors = {
  ...errors,
  CONFLICT: { data: errorEnvelopeSchema },
};
type ThreadErrors = Record<keyof typeof errors, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }>;
type ReleaseErrors = Record<keyof typeof releaseErrors, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }>;
type ThreadProcedure<I, O, E extends Record<string, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }> = ThreadErrors> =
  ContractProcedure<z.ZodType<I, I>, z.ZodType<O, O>, E, Record<never, never>>;

// Query values stay in their URL form; the transport applies numeric conversion and defaults after validation.
const decimal = (min: number, max: number) => z.string().regex(/^\d+$/)
  .refine((value) => Number(value) >= min && Number(value) <= max);
const limit = decimal(1, 500).exactOptional();
const threadId = z.string().min(1);
const params = z.object({ threadId });

const listInput = z.object({ query: z.object({
  status: threadStatusSchema.exactOptional(),
  limit,
}) });
const createInput = z.object({ body: z.object({
  title: z.string().regex(/\S/).nullable().exactOptional(),
}).exactOptional() });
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

const threadProcedure = oc.errors(errors).route({ inputStructure: "detailed" });

export const threadsContract: {
  readonly list: ThreadProcedure<z.infer<typeof listInput>, readonly ThreadSummary[]>;
  readonly create: ThreadProcedure<z.infer<typeof createInput>, ThreadSummary>;
  readonly snapshot: ThreadProcedure<z.infer<typeof snapshotInput>, ThreadSnapshotWithHistory>;
  readonly changes: ThreadProcedure<z.infer<typeof changesInput>, ThreadChangesPage>;
  readonly send: ThreadProcedure<z.infer<typeof sendInput>, AcceptSendResult>;
  readonly release: ThreadProcedure<z.infer<typeof releaseInput>, ConfirmReleaseSuccess, ReleaseErrors>;
} = {
  list: threadProcedure.route({ method: "GET", path: "/api/threads" }).input(listInput).output(z.array(threadSummarySchema)),
  create: threadProcedure.route({ method: "POST", path: "/api/threads" }).input(createInput).output(threadSummarySchema),
  snapshot: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}" }).input(snapshotInput).output(threadSnapshotWithHistorySchema),
  changes: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/changes" }).input(changesInput).output(threadChangesPageSchema),
  send: threadProcedure.route({ method: "POST", path: "/api/threads/{threadId}/send" }).input(sendInput).output(acceptSendResultSchema),
  release: oc.errors(releaseErrors).route({ inputStructure: "detailed", method: "POST", path: "/api/threads/{threadId}/attempts/{attemptId}/release" }).input(releaseInput).output(confirmReleaseSuccessSchema),
};
