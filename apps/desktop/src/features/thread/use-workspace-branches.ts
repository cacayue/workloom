import { useThreadSettings } from "./thread-settings";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { CleanWorktreeRequest, Project } from "@workloom/contracts";
import { RUNTIME_ERROR_CODES } from "@workloom/contracts";
import { ApiClientError, api, apiQuery } from "@/api/orpc-client";
import { slotsQuery } from "./api";
import { editDraft, type DraftSession } from "./draft-store";
import { formatApiFailure } from "./thread-failure";

export function useWorkspaceBranches(project?: Project, draft?: DraftSession, active = true, deferBranches = false) {
  const client = useQueryClient();
  const { t } = useTranslation("errors");
  const projectId = project?.id ?? "";
  const params = { projectId };
  const enabled = active && !!project;
  const [directoryOpen, setDirectoryOpen] = useState(false);
  // Opening another thread in the same checkout must not restart an in-flight poll cycle.
  // New drafts still need a fresh branch before choosing the default environment.
  const poll = { enabled, refetchInterval: 3000, staleTime: draft ? 0 : 3000 };
  const overview = useQuery({ ...apiQuery.projects.gitOverview.queryOptions({ input: { params } }), ...poll });
  const branches = useQuery({ ...apiQuery.projects.syncBranches.queryOptions({ input: { params } }),
    enabled: enabled && !!project.repositoryIdentity && (directoryOpen || !deferBranches) });
  const settings = useThreadSettings();
  useEffect(() => {
    if (!draft || draft.phase !== "editing" || draft.environmentInitialized || draft.isolateInWorktree || !settings || !project || !overview.data) return;
    const isolated = !draft.binding.worktreeId && overview.data.isGit && !!overview.data.branch &&
      (settings.projectOverrides[projectId]?.defaultThreadEnvMode ?? settings.defaultThreadEnvMode) === "worktree";
    editDraft(draft.id, { environmentInitialized: true, isolateInWorktree: isolated, isolateBaseBranch: isolated ? overview.data.branch : null });
  }, [draft, settings, project, projectId, overview.data]);
  const slots = useQuery({ ...slotsQuery(projectId), ...poll });
  async function refresh() {
    await Promise.all([apiQuery.projects.gitOverview.key({ input: { params } }), apiQuery.projects.syncBranches.key({ input: { params } }),
      slotsQuery(projectId).queryKey, apiQuery.threads.list.key()].map(queryKey => client.invalidateQueries({ queryKey })));
  }
  const checkout = useMutation({ mutationKey: ["checkout", projectId], mutationFn: (body: { branch: string; create?: boolean }) =>
    api.projects.checkoutBranch({ params, body }), onSuccess: refresh });
  const remove = useMutation({ mutationKey: ["remove-worktree", projectId], mutationFn: ({ slotId, ...body }: CleanWorktreeRequest) =>
    api.projects.removeWorktree({ params: { projectId, worktreeId: slotId }, body }), onSuccess: refresh });
  const error = checkout.error ?? branches.error ?? overview.error ?? slots.error;
  return { overview, slots, remove, branchControl: {
    bindOnly: !draft,
    rootUnavailable: [overview.error, branches.error].some(failure =>
      failure instanceof ApiClientError && failure.errorInfo.code === RUNTIME_ERROR_CODES.WorktreeUnavailable),
    projectGit: overview.data ?? { isGit: !!project?.repositoryIdentity, head: null, branch: null, dirty: false },
    branches: branches.data?.items ?? [], isolateInWorktree: !!draft?.isolateInWorktree, isolateBaseBranch: draft?.isolateBaseBranch ?? null,
    loading: branches.isFetching || checkout.isPending, error: error ? formatApiFailure(error, t) : undefined,
    onOpenChange: setDirectoryOpen,
    onSetIsolate: (isolated: boolean, base?: string) => {
      if (draft && project) editDraft(draft.id, { environmentInitialized: true, isolateInWorktree: isolated, isolateBaseBranch: isolated ? base ?? null : null,
        ...(isolated && { binding: { projectId, worktreeId: null } }) });
    },
    onSelectBranch: (branch: string) => checkout.mutate({ branch }),
    onCreateBranch: (branch: string) => checkout.mutate({ branch, create: true }),
    onRetry: () => { checkout.reset(); void refresh(); },
  } };
}
