import { create } from "zustand";
import { ChangeNotSent, OutstandingChange, comparison, guardedChange, pendingChange } from "@/api/guarded-change";
import { useThreadSettings } from "./thread-settings";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { CleanWorktreeRequest, Project } from "@workloom/contracts";
import { api, apiQuery } from "@/api/orpc-client";
import { slotsQuery } from "./api";
import { usableSlot } from "./composer-options";
import { editDraft, useDraftStore, type DraftSession } from "./draft-store";
import { formatApiFailure, isWorkspaceUnavailable } from "./thread-failure";

type CheckoutTarget = { branch: string; checkout: string; create: boolean; head: string | null };
type Switch = { branch: string; owner: string; status: "sending" | "unknown" | "closed" | "rejected"; reason?: string };
const useSwitches = create<Record<string, Switch | undefined>>(() => ({}));

export function useWorkspaceBranches(project?: Project, draft?: DraftSession, active = true, deferBranches = false) {
  const client = useQueryClient();
  const { t } = useTranslation("errors");
  const { t: label } = useTranslation("workbench");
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
  const key = "checkout:" + projectId;
  const current = useSwitches(state => state[key]);
  const describe = (target: CheckoutTarget) => target.branch;
  const checkoutIdentity = (item: Project) => comparison([item.workspaceRoot, item.repositoryIdentity]);
  async function readCheckout(target: CheckoutTarget) {
    const original = (await api.projects.list()).find(item => item.id === projectId);
    if (!original || await checkoutIdentity(original) !== target.checkout) return false;
    const [state, list] = await Promise.all([api.projects.gitOverview({ params }), api.projects.listBranches({ params })]);
    if (!state.head || state.branch !== target.branch || (target.create && state.head !== target.head) ||
        list.currentBranch !== target.branch || !list.items.some(item => item.name === target.branch && item.isCurrent)) return false;
    client.setQueryData(apiQuery.projects.gitOverview.queryKey({ input: { params } }), state);
    client.setQueryData(apiQuery.projects.syncBranches.queryKey({ input: { params } }), list);
    return true;
  }
  function restored() {
    if (!project || !draft) return;
    try { return pendingChange(key, describe, readCheckout); }
    catch { return undefined; } // guardedChange refuses to write without readable storage.
  }
  const prior = restored();
  const switching = current ?? (prior && { status: "closed" as const, branch: prior.subject, owner: draft?.id, reason: undefined });
  async function checkout(branch: string, create = false) {
    if (!draft || !project || prior || useSwitches.getState()[key]) return;
    const operation = { branch, owner: draft.id };
    useSwitches.setState({ [key]: { ...operation, status: "sending" } });
    try {
      const target = { branch, create, checkout: await checkoutIdentity(project), head: overview.data?.head ?? null };
      await guardedChange(key, target, async () => {
        const result = await api.projects.checkoutBranch({ params, body: { branch, create } });
        if (result.branch !== branch || !result.head) throw new Error("Checkout not confirmed");
      }, describe, readCheckout);
      useSwitches.setState({ [key]: undefined });
      void refresh(projectId);
    } catch (error) {
      useSwitches.setState({ [key]: error instanceof OutstandingChange
        ? { ...operation, branch: error.subject, status: "unknown" }
        : { ...operation, status: "rejected", reason: error instanceof ChangeNotSent || !(error instanceof Error)
          ? label("operationNotSaved") : formatApiFailure(error, t) } });
    }
  }
  const branchReview = switching && draft && switching.status !== "sending" ? {
    ...switching, open: switching.status === "unknown" && switching.owner === draft.id,
    dismiss: () => useSwitches.setState({ [key]: undefined }),
    check: async () => {
      if (await prior?.check()) useSwitches.setState({ [key]: undefined });
    },
  } : undefined;
  const remove = useMutation({ mutationKey: ["remove-worktree", projectId], mutationFn: async ({ projectId, ...request }: CleanWorktreeRequest & { projectId: string }) => {
    if ("staleIds" in request) return api.projects.forgetMissingWorktrees({ params: { projectId }, body: request });
    const { slotId, ...body } = request;
    return api.projects.removeWorktree({ params: { projectId, worktreeId: slotId }, body });
  },
    onSuccess: (_result, operation) => { void refresh(operation.projectId); } });
  return { overview, slots, remove, branchReview, switching: !!switching, branchControl: {
    bindOnly: !draft,
    retryOverview: overview.isError && !isWorkspaceUnavailable(overview.error) ? () => void overview.refetch() : undefined,
    retrySlots: slots.isError && !isWorkspaceUnavailable(slots.error) ? () => void slots.refetch() : undefined,
    rootUnavailable: [overview.error, branches.error].some(isWorkspaceUnavailable),
    projectGit: overview.data ?? { isGit: !!project?.repositoryIdentity, head: null, branch: null, dirty: false },
    branches: branches.data?.items ?? [], isolateInWorktree: !!draft?.isolateInWorktree, isolateBaseBranch: draft?.isolateBaseBranch ?? preferredBase ?? null,
    loading: branches.isFetching || !!switching, error: branches.error ? formatApiFailure(branches.error, t) : undefined,
    onOpenChange: setDirectoryOpen,
    onSetIsolate: (isolated: boolean, base?: string) => {
      if (draft && project) editDraft(draft.id, { environmentInitialized: true, isolateInWorktree: isolated, isolateBaseBranch: isolated ? base ?? null : null,
        ...(isolated && { binding: { projectId, worktreeId: null } }) });
    },
    onSelectBranch: (branch: string) => void checkout(branch),
    onCreateBranch: (branch: string) => void checkout(branch, true),
    onRetry: () => { void branches.refetch(); },
    async onCheckWorktree() {
      if (!draft || !project || !draft.failure || draft.pending) return false;
      const [root, candidates] = await Promise.all([overview.refetch(), slots.refetch()]);
      if (!root.isSuccess || !candidates.isSuccess) return false;
      if (draft.binding.worktreeId) {
        if (!candidates.data.some(item => item.id === draft.binding.worktreeId && usableSlot(item, project))) return false;
      } else {
        const bases = await branches.refetch();
        if (!draft.isolateInWorktree || !bases.isSuccess || !bases.data.items.some(item => item.name === draft.isolateBaseBranch)) return false;
      }
      if (useDraftStore.getState().drafts[draft.id]?.failure !== draft.failure) return false;
      editDraft(draft.id, {});
      return true;
    },
  } };
}
