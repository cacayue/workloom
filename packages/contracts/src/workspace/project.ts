import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(["active", "archived"]),
  // Canonical absolute path and Git common directory on the Host.
  workspaceRoot: z.string(),
  repositoryIdentity: z.string().nullable(),
});

export type ProjectStatus = z.infer<typeof projectSchema>["status"];
export type Project = DeepReadonly<z.infer<typeof projectSchema>>;
