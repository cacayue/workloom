import { z } from "zod";

const fileStatus = z.enum(["added", "modified", "deleted", "renamed", "untracked"]);
const count = z.number().int().nonnegative();
export const diffQuerySchema = z.object({
  scope: z.enum(["turn", "working", "branch"]),
  runId: z.string().min(1).exactOptional(),
  path: z.string().min(1).max(4096).exactOptional(),
});
const fileStat = z.object({
  path: z.string(), oldPath: z.string().exactOptional(), status: fileStatus,
  additions: count.exactOptional(), deletions: count.exactOptional(), isBinary: z.boolean().exactOptional(),
});
export const runDiffSummarySchema = z.object({
  source: z.enum(["checkpoint", "git-working", "tool-report"]),
  runId: z.string().exactOptional(), baseRef: z.string().exactOptional(), headRef: z.string().exactOptional(),
  files: z.array(fileStat),
  total: z.object({ fileCount: count, additions: count.exactOptional(), deletions: count.exactOptional(), truncated: z.boolean() }),
});
export const diffSummaryResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ready"), summary: runDiffSummarySchema }),
  z.object({ kind: z.enum(["not_git", "unavailable"]) }),
]);
export const diffPatchResponseSchema = z.object({
  path: z.string(), status: fileStatus.exactOptional(), patch: z.string().exactOptional(),
  truncated: z.boolean().exactOptional(), skipReason: z.enum(["binary", "too_large", "not_found", "not_git"]).exactOptional(),
});
export type DiffFileStat = z.infer<typeof fileStat>;
export type RunDiffSummary = z.infer<typeof runDiffSummarySchema>;
export type DiffQuery = z.infer<typeof diffQuerySchema>;
export type DiffPatchResponse = z.infer<typeof diffPatchResponseSchema>;
