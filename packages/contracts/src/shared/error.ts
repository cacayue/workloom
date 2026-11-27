import { z } from "zod";
import type { DeepReadonly } from "./primitives.ts";

export const errorInfoSchema = z.object({
  // A stable, namespaced code when the failure has a known classification.
  code: z.string().exactOptional(),
  message: z.string(),
});

export const errorEnvelopeSchema = z.object({ error: errorInfoSchema });

export type ErrorInfo = DeepReadonly<z.infer<typeof errorInfoSchema>>;
export type ErrorEnvelope = DeepReadonly<z.infer<typeof errorEnvelopeSchema>>;
