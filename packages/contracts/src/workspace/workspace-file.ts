import { z } from "zod";

export const WORKSPACE_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const workspaceFileErrorCodeSchema = z.enum(["OUT_OF_SCOPE", "TOO_LARGE", "BINARY", "NOT_FOUND"]);
export type WorkspaceFileErrorCode = z.infer<typeof workspaceFileErrorCodeSchema>;
export const workspaceFileErrorResponseSchema = z.object({ code: workspaceFileErrorCodeSchema, message: z.string() });
export type WorkspaceFileErrorResponse = z.infer<typeof workspaceFileErrorResponseSchema>;
export const workspaceFileReadResponseSchema = z.object({
  path: z.string(),
  content: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  mimeType: z.string(),
  previewUrl: z.string().exactOptional(),
  snapshotRunId: z.string().exactOptional(),
});
export type WorkspaceFileReadResponse = z.infer<typeof workspaceFileReadResponseSchema>;
