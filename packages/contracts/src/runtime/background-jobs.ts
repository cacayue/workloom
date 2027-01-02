import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

const job = z.strictObject({
  id: z.string(), runId: z.string(), name: z.string(), threadId: z.string().min(1), tree: z.string(),
  status: z.enum(["ready", "running", "failed", "stopped", "unknown", "starting", "completed"]),
  reason: z.string().exactOptional(), log: z.string(), preview: z.string().nullable(),
});
export const jobListSchema = z.array(job);
export const jobControlSchema = z.discriminatedUnion("action", [
  z.strictObject({ id: z.string().min(1), action: z.literal("stop") }),
  z.strictObject({
    action: z.literal("stopForFinish"), ids: z.array(z.string().min(1)).min(1),
    expectedThroughSeq: z.number().int().nonnegative(),
  }),
  // The new task uses restartId so the existing jobs read can confirm admission.
  z.strictObject({ id: z.string().min(1), action: z.literal("restart"), restartId: z.uuid().exactOptional() }),
]);
export const jobViewSchema = z.strictObject({
  jobs: jobListSchema,
  snapshots: z.array(z.strictObject({ id: z.string(), runId: z.string(), name: z.string(), url: z.string(), createdAt: z.string() })),
});
export type BackgroundJob = DeepReadonly<z.infer<typeof job>>;
export type JobControl = DeepReadonly<z.infer<typeof jobControlSchema>>;
export type JobView = DeepReadonly<z.infer<typeof jobViewSchema>>;
