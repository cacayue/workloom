import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

export type ThreadId = string;

const threadFields = {
  id: z.string(),
  title: z.string().nullable(),
  settledAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
};

export const threadSchema = z.union([
  z.object({ ...threadFields, projectId: z.null(), worktreeId: z.null() }),
  z.object({ ...threadFields, projectId: z.string(), worktreeId: z.string().nullable() }),
]);

export type Thread = DeepReadonly<z.infer<typeof threadSchema>>;
