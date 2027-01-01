import { z } from "zod";
import { errorInfoSchema } from "../shared/error.ts";
import type { DeepReadonly, DomainId } from "../shared/primitives.ts";
import { firstExecutionContextSchema } from "./first-execution-context.ts";
import { executionAdoptionRecordSchema } from "./target-resolution.ts";

export type RunId = DomainId<"RunId">;

export const ACTIVE_RUN_STATUSES = ["queued", "running"] as const;
export const RUN_STATUSES = [...ACTIVE_RUN_STATUSES, "succeeded", "failed", "cancelled"] as const;
const runStatus = z.enum(RUN_STATUSES).enum;

const timestamp = z.iso.datetime({ offset: true });
export const skillReceiptSchema = z.object({
  skills: z.array(z.object({ name: z.string(), status: z.enum(["adopted", "unknown"]) })),
});

export const runExecutionResultSchema = z.object({
  skills: skillReceiptSchema.shape.skills.exactOptional(),
  adoption: executionAdoptionRecordSchema.exactOptional(),
});
export type RunExecutionResult = DeepReadonly<z.infer<typeof runExecutionResultSchema>>;

const runFields = {
  inputId: z.string(),
  id: z.string(),
  threadId: z.string(),
  createdAt: timestamp,
  // Absent on Runs recorded before first-execution context was persisted.
  firstContext: firstExecutionContextSchema.exactOptional(),
  continuationRuntimeMode: z.literal("approval-required").exactOptional(),
  continuationBlocked: z.literal(true).exactOptional(),
};

export const runSchema = z.discriminatedUnion("status", [
  z.object({ ...runFields, status: z.literal(runStatus.queued) }),
  z.object({ ...runFields, status: z.literal(runStatus.running), startedAt: timestamp }),
  z.object({ ...runFields, status: z.literal(runStatus.succeeded), startedAt: timestamp, finishedAt: timestamp, result: z.unknown() }),
  z.object({ ...runFields, status: z.literal(runStatus.failed), startedAt: timestamp.exactOptional(), finishedAt: timestamp, error: errorInfoSchema }),
  z.object({ ...runFields, status: z.literal(runStatus.cancelled), startedAt: timestamp.exactOptional(), finishedAt: timestamp }),
]);

type RunRecord = DeepReadonly<z.infer<typeof runSchema>>;
type SucceededRun = Extract<RunRecord, { status: "succeeded" }>;
export type Run<TResult = unknown> = Exclude<RunRecord, SucceededRun>
  | (Omit<SucceededRun, "result"> & { readonly result: TResult });
