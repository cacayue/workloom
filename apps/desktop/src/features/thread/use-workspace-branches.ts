import { useThreadSettings } from "./thread-settings";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { CleanWorktreeRequest, Project } from "@workloom/contracts";
import { api, apiQuery } from "@/api/orpc-client";
import { slotsQuery } from "./api";
import { editDraft, type DraftSession } from "./draft-store";
import { formatApiFailure, isWorkspaceUnavailable } from "./thread-failure";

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
  const preferredBase = settings?.projectOverrides[projectId]?.defaultBaseBranch ?? overview.data?.defaultBranch ?? overview.data?.branch;
  useEffect(() => {
    if (!draft || draft.phase !== "editing" || draft.environmentInitialized || draft.isolateInWorktree || !settings || !project || !overview.data) return;
    const isolated = !draft.binding.worktreeId && overview.data.isGit && !!preferredBase &&
      (settings.projectOverrides[projectId]?.defaultThreadEnvMode ?? settings.defaultThreadEnvMode) === "worktree";
    editDraft(draft.id, { environmentInitialized: true, isolateInWorktree: isolated, isolateBaseBranch: isolated ? preferredBase : null });
  }, [draft, preferredBase, settings, project, projectId, overview.data]);
  const slots = useQuery({ ...slotsQuery(projectId), ...poll });
  async function refresh(targetProjectId = projectId) {
    const input = { params: { projectId: targetProjectId } };
    await Promise.all([apiQuery.projects.gitOverview.key({ input }), apiQuery.projects.syncBranches.key({ input }),
      slotsQuery(targetProjectId).queryKey, apiQuery.threads.list.key()].map(queryKey => client.invalidateQueries({ queryKey })));
  }
  const checkout = useMutation({ mutationKey: ["checkout", projectId], mutationFn: (body: { branch: string; create?: boolean }) =>
    api.projects.checkoutBranch({ params, body }), onSuccess: () => refresh() });
  const remove = useMutation({ mutationKey: ["remove-worktree", projectId], mutationFn: async ({ projectId, ...request }: CleanWorktreeRequest & { projectId: string }) => {
    if ("staleIds" in request) return api.projects.forgetMissingWorktrees({ params: { projectId }, body: request });
    const { slotId, ...body } = request;
    return api.projects.removeWorktree({ params: { projectId, worktreeId: slotId }, body });
  },
    onSuccess: (_result, operation) => { void refresh(operation.projectId); } });
  const error = checkout.error ?? branches.error ?? overview.error ?? slots.error;
  return { overview, slots, remove, branchControl: {
    bindOnly: !draft,
    rootUnavailable: [overview.error, branches.error].some(isWorkspaceUnavailable),
    projectGit: overview.data ?? { isGit: !!project?.repositoryIdentity, head: null, branch: null, dirty: false },
    branches: branches.data?.items ?? [], isolateInWorktree: !!draft?.isolateInWorktree, isolateBaseBranch: draft?.isolateBaseBranch ?? preferredBase ?? null,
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
