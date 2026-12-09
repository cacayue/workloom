import { useQuery } from "@tanstack/react-query";
import { workspaceFileReadResponseSchema, workspaceFileErrorResponseSchema } from "@workloom/contracts";
import type { InspectorFileContent } from "../types";

export function useWorkspaceFile(threadId: string, path?: string) {
  const query = useQuery({
    queryKey: ["workspace-file", threadId, path],
    enabled: !!path && threadId !== "__draft__",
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
  return { content, retry: () => { if (path && threadId !== "__draft__") void query.refetch(); } };
}
