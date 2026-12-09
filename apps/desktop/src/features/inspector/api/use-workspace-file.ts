import { useQuery } from "@tanstack/react-query";
import { workspaceFileReadResponseSchema, workspaceFileErrorResponseSchema } from "@workloom/contracts";
import { inferInspectorFileFormat, workspaceAssetUrl } from "@/lib/workspace-links";
import type { InspectorFileContent } from "../types";

export function useWorkspaceFile(threadId: string, path?: string) {
  const image = !!path && inferInspectorFileFormat(path) === "image";
  const query = useQuery({
    queryKey: ["workspace-file", threadId, path],
    enabled: !image && !!path && threadId !== "__draft__",
    retry: false,
    queryFn: async ({ signal }): Promise<InspectorFileContent> => {
      const response = await fetch(`/api/threads/${encodeURIComponent(threadId)}/workspace-file?${new URLSearchParams({ path: path! })}`, { signal });
      const body: unknown = await response.json();
      if (response.ok) return { status: "ready", ...workspaceFileReadResponseSchema.parse(body) };
      const error = workspaceFileErrorResponseSchema.parse(body);
      return { status: "error", errorCode: error.code, errorMessage: error.message };
    },
  });
  const content: InspectorFileContent = query.isError || threadId === "__draft__"
    ? { status: "error", errorCode: "LOAD_FAILED" } : query.data ?? { status: "loading" };
  const payload: InspectorFileContent = path && threadId !== "__draft__"
    ? image ? { status: "ready", imageUrl: workspaceAssetUrl(threadId, path, "workspace-image") }
      : { ...content, downloadUrl: workspaceAssetUrl(threadId, path, "workspace-file/download") } : content;
  return { content: payload, retry: () => { if (path && threadId !== "__draft__") void query.refetch(); } };
}
