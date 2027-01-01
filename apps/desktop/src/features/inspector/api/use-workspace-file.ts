import { api } from "@/api/orpc-client";
import { useQuery } from "@tanstack/react-query";
import { type ThreadBinding, workspaceFileReadResponseSchema, workspaceFileErrorResponseSchema } from "@workloom/contracts";
import { isMemberDetailDenied, isMemberReadRejected } from "@/api/member-access";
import { inferInspectorFileFormat, workspaceAssetUrl } from "@/lib/workspace-links";
import type { InspectorFileContent } from "../types";

export async function readMemberBinding(parentId: string, childId: string, signal: AbortSignal): Promise<ThreadBinding | "denied" | null> {
  try {
    const detail = await api.threads.readMemberDetail({
      params: { threadId: parentId, childThreadId: childId },
    }, { signal });
    if (detail.member.parentThreadId !== parentId || detail.member.childThreadId !== childId) return null;
    if (isMemberDetailDenied(detail)) return "denied";
    const { thread } = await api.threads.snapshot({
      params: { threadId: childId },
      query: { includeHistory: "false", includeInputs: "false" },
    }, { signal });
    if (thread.id !== childId || thread.parentThreadId !== parentId) return null;
    const { projectId, worktreeId } = thread;
    if (projectId === null) return worktreeId === null ? { projectId: null, worktreeId: null } : null;
    return { projectId, worktreeId };
  } catch (error) {
    if (isMemberReadRejected(error)) return "denied";
    throw error;
  }
}

const loadFailed = { status: "error", errorCode: "LOAD_FAILED" } as const;
class WorkspaceFileNetworkError extends Error {}

export function useWorkspaceFile(threadId: string, binding: ThreadBinding | undefined, path?: string, runId?: string, memberVisitKey?: string) {
  const canFetch = !!binding && !!path && threadId !== "__draft__";
  const image = canFetch && inferInspectorFileFormat(path) === "image";
  const snapshotQuery = runId ? `&${new URLSearchParams({ runId })}` : "";
  const query = useQuery({
    queryKey: ["workspace-file", threadId, binding?.projectId, binding?.worktreeId, runId ?? null, path, ...(memberVisitKey ? [memberVisitKey] : [])],
    enabled: canFetch && !image,
    networkMode: "always",
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: memberVisitKey ? 0 : 30 * 60 * 1000,
    queryFn: async ({ signal }): Promise<InspectorFileContent> => {
      const params = new URLSearchParams({ path: path!, ...(runId && { runId }) });
      const response = await fetch(`/api/threads/${encodeURIComponent(threadId)}/workspace-file?${params}`, { signal }).catch((error: unknown) => {
        if (!signal.aborted && error instanceof TypeError) throw new WorkspaceFileNetworkError(error.message);
        throw error;
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) {
        const file = workspaceFileReadResponseSchema.safeParse(body);
        return file.success && file.data.snapshotRunId === runId ? { status: "ready", ...file.data } : loadFailed;
      }
      const error = workspaceFileErrorResponseSchema.safeParse(body);
      return error.success ? { status: "error", errorCode: error.data.code, errorMessage: error.data.message } : loadFailed;
    },
  });
  const content: InspectorFileContent = query.isError
    ? !memberVisitKey && query.error instanceof WorkspaceFileNetworkError && query.data?.status === "ready"
      ? { ...query.data, refreshFailed: true }
      : loadFailed
    : memberVisitKey && query.isFetching ? { status: "loading" } : query.data ?? { status: "loading" };
  let payload = content;
  if (canFetch) {
    const downloadUrl = workspaceAssetUrl(threadId, path, "workspace-file/download") + snapshotQuery;
    if (image) {
      const source = new URLSearchParams({ project: binding.projectId ?? "", worktree: binding.worktreeId ?? "" });
      const imageUrl = `${workspaceAssetUrl(threadId, path, "workspace-image")}${snapshotQuery}&${source}`;
      payload = { status: "ready", imageUrl, downloadUrl };
    } else {
      payload = { ...content, downloadUrl };
    }
  }
  return {
    content: payload,
    retry: () => {
      if (canFetch && !image) return query.refetch();
      return Promise.resolve(undefined);
    },
  };
}
