import { z } from "zod";

export const acpRegistryUrlAuthActionSchema = z.object({
  elicitationId: z.string(),
  url: z.string(),
  message: z.string(),
  createdAt: z.string().exactOptional(),
  expiresAt: z.string().exactOptional(),
});
