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

const name = z.string().refine(value => {
  const length = [...value.trim()].length;
  return length > 0 && length <= 80;
});

export const projectsContract = {
  searchFiles: procedure.route({ method: "GET", path: "/api/projects/{projectId}/files" })
    .input(z.object({ params, query: z.object({ worktreeId: z.string().min(1).exactOptional(),
      query: z.string().exactOptional(), limit: z.string().regex(/^[1-9]\d*$/).exactOptional() }) }))
    .output(z.object({ items: z.array(z.object({ path: z.string(), directory: z.string().exactOptional() })) })),
  list: procedure.route({ method: "GET", path: "/api/projects" }).output(z.array(projectSchema)),
  register: procedure.route({ method: "POST", path: "/api/projects" }).input(z.object({
    body: z.object({ name: z.string().regex(/\S/), workspaceRoot: z.string() }),
  })).output(projectSchema),
  create: procedure.route({ method: "POST", path: "/api/projects/create" })
    .input(z.object({ body: z.object({ name: name.refine(value => !/[\\/\0]/.test(value) && ![".", "..", ".git"].includes(value.trim().toLowerCase())),
      parentDir: z.string(), initGit: z.boolean() }) })).output(projectSchema),
  update: procedure.route({ method: "PATCH", path: "/api/projects/{projectId}" })
    .input(z.object({ params, body: z.object({ name }) })).output(projectSchema),
  archive: procedure.route({ method: "POST", path: "/api/projects/{projectId}/archive" })
    .input(z.object({ params })).output(projectSchema),
  restore: procedure.route({ method: "POST", path: "/api/projects/{projectId}/restore" })
    .input(z.object({ params })).output(projectSchema),
  listWorktreeSlots: procedure.route({ method: "GET", path: "/api/projects/{projectId}/worktree-slots" })
    .input(z.object({ params })).output(z.array(worktreeSlotViewSchema)),
  registerWorktreeSlot: procedure.route({ method: "POST", path: "/api/projects/{projectId}/worktree-slots" })
    .input(z.object({ params, body: z.object({ checkoutPath: z.string(), readonly: z.boolean() }) })).output(worktreeSlotViewSchema),
};
