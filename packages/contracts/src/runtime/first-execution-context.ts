import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import { RUNTIME_MODES } from "../provider/provider-policy.ts";
import type { DeepReadonly } from "../shared/primitives.ts";

const runtimeModeSchema = z.enum(RUNTIME_MODES);
const contextFields = {
  selection: modelSelectionSchema,
  policy: z.object({
    cwd: z.string(),
    fullAccessPolicy: z.literal("turn").exactOptional(),
    runtimeMode: runtimeModeSchema,
    interactionMode: z.enum(["default", "plan"]),
    maxRuntimeMode: runtimeModeSchema.exactOptional(),
  }),
};

export const firstExecutionContextSchema = z.union([
  z.object({ ...contextFields, projectId: z.null(), worktreeId: z.null(), checkout: z.null() }),
  z.object({
    ...contextFields,
    projectId: z.string(),
    worktreeId: z.string().nullable(),
    checkout: z.object({
      // Absolute checkout path on the Host.
      root: z.string(),
      branch: z.string().nullable(),
      head: z.string().nullable(),
    }).nullable(),
  }),
]);

export type FirstExecutionContext = DeepReadonly<z.infer<typeof firstExecutionContextSchema>>;
