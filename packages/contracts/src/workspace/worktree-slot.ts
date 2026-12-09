import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";


const worktreeSlotSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  checkoutPath: z.string(),
  readonly: z.boolean(),
});

const gitWorktreeStateSchema = z.object({
  // Detached HEAD has no branch; an unborn branch has no commit.
  branch: z.string().nullable(),
  head: z.string().nullable(),
  locked: z.boolean(),
  prunable: z.boolean(),
});

export const worktreeSlotViewSchema = worktreeSlotSchema.extend({ dirty: z.boolean().exactOptional(), git: gitWorktreeStateSchema.nullable() });

export type WorktreeSlot = DeepReadonly<z.infer<typeof worktreeSlotSchema>>;
export type GitWorktreeState = DeepReadonly<z.infer<typeof gitWorktreeStateSchema>>;
export type WorktreeSlotView = DeepReadonly<z.infer<typeof worktreeSlotViewSchema>>;
