import { useQuery } from "@tanstack/react-query";
import { type ThreadBinding, workspaceFileReadResponseSchema, workspaceFileErrorResponseSchema } from "@workloom/contracts";
import { inferInspectorFileFormat, workspaceAssetUrl } from "@/lib/workspace-links";
import type { InspectorFileContent } from "../types";

export function useWorkspaceFile(threadId: string, binding: ThreadBinding, path?: string) {
  const image = !!path && inferInspectorFileFormat(path) === "image";
  const query = useQuery({
    queryKey: ["workspace-file", threadId, binding.projectId, binding.worktreeId, path],
    enabled: !image && !!path && threadId !== "__draft__",
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 30 * 60 * 1000,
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
    ? image ? { status: "ready", imageUrl: workspaceAssetUrl(threadId, path, "workspace-image") + "&" + new URLSearchParams({ project: binding.projectId ?? "", worktree: binding.worktreeId ?? "" }) }
      : { ...content, downloadUrl: workspaceAssetUrl(threadId, path, "workspace-file/download") } : content;
  return {
    content: payload,
    retry: () => {
      if (path && threadId !== "__draft__") return query.refetch();
      return Promise.resolve(undefined);
    },
  };
}
