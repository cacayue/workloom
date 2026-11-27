import { oc } from "@orpc/contract";
import { z } from "zod";
import { errorEnvelopeSchema } from "../shared/error.ts";
import { projectSchema } from "./project.ts";
import { worktreeSlotViewSchema } from "./worktree-slot.ts";

const procedure = oc.errors({
  BAD_REQUEST: { data: errorEnvelopeSchema },
  FORBIDDEN: { data: errorEnvelopeSchema },
  NOT_FOUND: { data: errorEnvelopeSchema },
  CONFLICT: { data: errorEnvelopeSchema },
  INTERNAL_SERVER_ERROR: { data: errorEnvelopeSchema },
}).route({ inputStructure: "detailed" });

const params = z.object({ projectId: z.string().min(1) });

export const projectsContract = {
  list: procedure.route({ method: "GET", path: "/api/projects" }).output(z.array(projectSchema)),
  register: procedure.route({ method: "POST", path: "/api/projects" }).input(z.object({
    body: z.object({ name: z.string().regex(/\S/), workspaceRoot: z.string() }),
  })).output(projectSchema),
  listWorktreeSlots: procedure.route({ method: "GET", path: "/api/projects/{projectId}/worktree-slots" })
    .input(z.object({ params })).output(z.array(worktreeSlotViewSchema)),
  registerWorktreeSlot: procedure.route({ method: "POST", path: "/api/projects/{projectId}/worktree-slots" })
    .input(z.object({ params, body: z.object({ checkoutPath: z.string(), readonly: z.boolean() }) })).output(worktreeSlotViewSchema),
};
