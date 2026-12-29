import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { providerOptionSelectionsSchema } from "./model.ts";

export const modelSelectionSchema = z.object({
  instanceId: z.string(),
  model: z.string(),
  options: providerOptionSelectionsSchema.exactOptional(),
});

export type ModelSelection = DeepReadonly<z.infer<typeof modelSelectionSchema>>;