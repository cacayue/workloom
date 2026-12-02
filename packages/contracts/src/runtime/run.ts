import { z } from "zod";
import { errorInfoSchema } from "../shared/error.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { firstExecutionContextSchema } from "./first-execution-context.ts";

export type RunId = string;

const timestamp = z.iso.datetime({ offset: true });
const runFields = {
  restartContinuationOfRunId: z.string().exactOptional(),
  id: z.string(),
  threadId: z.string(),
  createdAt: timestamp,
  // Absent on Runs recorded before first-execution context was persisted.
  firstContext: firstExecutionContextSchema.exactOptional(),
};

export const runSchema = z.discriminatedUnion("status", [
  z.object({ ...runFields, status: z.literal("queued") }),
  z.object({ ...runFields, status: z.literal("running"), startedAt: timestamp }),
  z.object({ ...runFields, status: z.literal("succeeded"), startedAt: timestamp, finishedAt: timestamp, result: z.unknown() }),
  z.object({ ...runFields, status: z.literal("failed"), startedAt: timestamp.exactOptional(), finishedAt: timestamp, error: errorInfoSchema }),
  z.object({ ...runFields, status: z.literal("cancelled"), startedAt: timestamp.exactOptional(), finishedAt: timestamp }),
]);

type RunRecord = DeepReadonly<z.infer<typeof runSchema>>;
type SucceededRun = Extract<RunRecord, { status: "succeeded" }>;
export type Run<TResult = unknown> = Exclude<RunRecord, SucceededRun>
  | (Omit<SucceededRun, "result"> & { readonly result: TResult });
export type RunStatus = Run["status"];
