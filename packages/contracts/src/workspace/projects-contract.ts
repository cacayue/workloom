import { importStatus, threadSummarySchema } from "../runtime/thread-read.ts";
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

const overview = z.object({ isGit: z.boolean(), defaultBranch: z.string().exactOptional(), branch: z.string().nullable(), head: z.string().nullable(), dirty: z.boolean() });
const branchItem = z.object({ name: z.string(), isCurrent: z.boolean(), occupiedSlotId: z.string().nullable() });

const branchList = z.object({ currentBranch: z.string().nullable(), dirty: z.boolean(), items: z.array(branchItem) });
const removal = z.object({ force: z.boolean(), deleteMergedBranch: z.boolean() });
export type ProjectGitState = z.infer<typeof overview>;
export type BranchItem = z.infer<typeof branchItem>;
export type CleanWorktreeRequest = z.infer<typeof removal> & { slotId: string } | { staleIds: string[] };

export const projectsContract = {
  gitOverview: procedure.route({ method: "GET", path: "/api/projects/{projectId}/git-overview" })
    .input(z.object({ params })).output(overview),
  forgetMissingWorktrees: procedure.route({ method: "POST", path: "/api/projects/{projectId}/worktree-slots/forget-missing" })
    .input(z.object({ params, body: z.object({ staleIds: z.array(z.string().min(1)).min(1) }) }))
    .output(z.object({ removed: z.number().int().nonnegative() })),
  removeWorktree: procedure.route({ method: "POST", path: "/api/projects/{projectId}/worktree-slots/{worktreeId}/remove" })
    .input(z.object({ params: params.extend({ worktreeId: z.string().min(1) }), body: removal }))
    .output(z.object({ branchDeleted: z.boolean(), branchPreservedReason: z.literal("unmerged").exactOptional() })),
  listBranches: procedure.route({ method: "GET", path: "/api/projects/{projectId}/branches" })
    .input(z.object({ params })).output(branchList),
  syncBranches: procedure.route({ method: "POST", path: "/api/projects/{projectId}/branches/sync" })
    .input(z.object({ params })).output(branchList),
  checkoutBranch: procedure.route({ method: "POST", path: "/api/projects/{projectId}/branches/checkout" })
    .input(z.object({ params, body: z.object({ branch: z.string().min(1), create: z.boolean().exactOptional() }) })).output(overview),
  localSessions: procedure.route({ method: "GET", path: "/api/projects/{projectId}/local-sessions" })
    .input(z.object({ params })).output(z.object({ sessions: z.array(z.object({
      instanceId: z.string(), providerThreadId: z.string(), title: z.string(), updatedAt: z.string(), imported: z.boolean(),
    })), batches: z.array(importStatus.extend({
      threadId: z.string(), title: z.string(), instanceId: z.string(), providerThreadId: z.string(),
    })) })),
  importSession: procedure.route({ method: "POST", path: "/api/projects/{projectId}/local-sessions" })
    .input(z.object({ params, body: z.object({ instanceId: z.string().min(1), providerThreadId: z.string().min(1) }) }))
    .output(threadSummarySchema),
  searchFiles: procedure.route({ method: "GET", path: "/api/projects/{projectId}/files" })
    .input(z.object({ params, query: z.object({ worktreeId: z.string().min(1).exactOptional(),
      query: z.string().exactOptional(), limit: z.string().regex(/^[1-9]\d*$/).exactOptional() }) }))
    .output(z.object({ items: z.array(z.object({ path: z.string(), directory: z.string().exactOptional() })) })),
  gitAdoption: procedure.route({ method: "GET", path: "/api/projects/{projectId}/git-adoption" })
    .input(z.object({ params })).output(z.object({
      target: z.string(), state: z.enum(["automatic", "confirm", "waiting", "changed"]),
    }).nullable()),
  adoptGit: procedure.route({ method: "POST", path: "/api/projects/{projectId}/git-adoption" })
    .input(z.object({ params, body: z.strictObject({ target: z.string().min(1), action: z.enum(["automatic", "confirm", "cancel"]) }) }))
    .output(z.enum(["saved", "waiting", "cancelled"])),
  list: procedure.route({ method: "GET", path: "/api/projects" }).output(z.array(projectSchema)),
  register: procedure.route({ method: "POST", path: "/api/projects" }).input(z.object({
    body: z.object({ name: z.string().regex(/\S/), workspaceRoot: z.string() }),
  })).output(projectSchema),
  create: procedure.route({ method: "POST", path: "/api/projects/create" })
    .input(z.object({ body: z.object({ name: name.refine(value => !/[\\/\0]/.test(value) && ![".", "..", ".git"].includes(value.trim().toLowerCase())),
      parentDir: z.string(), initGit: z.boolean() }) })).output(projectSchema),
  update: procedure.route({ method: "PATCH", path: "/api/projects/{projectId}" })
    .input(z.object({ params, body: z.union([
      z.strictObject({ name }),
      z.strictObject({ expectedRoot: z.string().min(1), workspaceRoot: z.string().regex(/\S/) }),
    ]) })).output(projectSchema),
  archive: procedure.route({ method: "POST", path: "/api/projects/{projectId}/archive" })
    .input(z.object({ params })).output(projectSchema),
  restore: procedure.route({ method: "POST", path: "/api/projects/{projectId}/restore" })
    .input(z.object({ params })).output(projectSchema),
  listWorktreeSlots: procedure.route({ method: "GET", path: "/api/projects/{projectId}/worktree-slots" })
    .input(z.object({ params })).output(z.array(worktreeSlotViewSchema)),
  registerWorktreeSlot: procedure.route({ method: "POST", path: "/api/projects/{projectId}/worktree-slots" })
    .input(z.object({ params, body: z.object({ checkoutPath: z.string(), readonly: z.boolean() }) })).output(worktreeSlotViewSchema),
};
