import { oc } from "@orpc/contract";
import { z } from "zod";
import { errorEnvelopeSchema } from "../shared/error.ts";

const procedure = oc.errors({
  BAD_REQUEST: { data: errorEnvelopeSchema },
  FORBIDDEN: { data: errorEnvelopeSchema },
  INTERNAL_SERVER_ERROR: { data: errorEnvelopeSchema },
}).route({ inputStructure: "detailed" });

export const directoryBrowseEntrySchema = z.object({
  name: z.string().min(1),
  fullPath: z.string().min(1),
});

export const directoryBrowseResultSchema = z.object({
  status: z.enum(["ready", "missing", "notDirectory", "unreadable"]),
  currentPath: z.string().min(1),
  canonicalPath: z.string().min(1).exactOptional(),
  parentPath: z.string().min(1).nullable(),
  separator: z.enum(["/", "\\"]),
  defaultRoot: z.string().min(1),
  projectsRoot: z.string().min(1),
  entries: z.array(directoryBrowseEntrySchema),
  incomplete: z.boolean().exactOptional(),
});

export type DirectoryBrowseEntry = z.infer<typeof directoryBrowseEntrySchema>;
export type DirectoryBrowseResult = z.infer<typeof directoryBrowseResultSchema>;

export const filesystemContract = {
  browseDirectories: procedure
    .route({ method: "GET", path: "/api/filesystem/directories" })
    .input(z.object({
      query: z.object({
        path: z.string().max(4096).exactOptional(),
      }),
    }))
    .output(directoryBrowseResultSchema),
};
