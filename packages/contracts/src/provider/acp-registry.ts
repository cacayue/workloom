import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

export const acpRegistryUrlAuthActionSchema = z.object({
  elicitationId: z.string(),
  url: z.string(),
  message: z.string(),
  createdAt: z.string().exactOptional(),
  expiresAt: z.string().exactOptional(),
});

export type AcpRegistryUrlAuthAction = DeepReadonly<z.infer<typeof acpRegistryUrlAuthActionSchema>>;
