import { useQueries } from "@tanstack/react-query";
import type { Project, ThreadBinding, ThreadSummary } from "@workloom/contracts";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { apiQuery } from "@/api/orpc-client";
import type { ComposerIssue } from "./composer-inline-recovery";
import { slotLabel, usableSlot } from "./composer-options";
import { slotsQuery } from "./api";
import { useProjectLabels } from "./project-read-label";
import { useProjectDirectory } from "./project-directory-action";
import { ProjectRecoveryNotice } from "./project-recovery-notice";
import { isWorkspaceUnavailable } from "./thread-failure";
import { useGitAdoption } from "./use-git-adoption";
import type { useWorkspaceBranches } from "./use-workspace-branches";

type Reads = ReturnType<typeof useWorkspaceBranches>;
export interface RecoveryInput {
  overview: Reads["overview"];
  branches: Reads["branches"];
  slotsRead: Reads["slots"];
  slotUnknown: boolean;
  original: ThreadSummary["sidebarMeta"] | undefined;
  receiptLocked: boolean;
  reviewKey: string | undefined;
  reviewing: boolean;
  reviewFailed: boolean;
  verifyCheckout: (cwd: string) => Promise<void>;
  canRebind: boolean;
  bindingPending: boolean;
  bindingError: ReactNode;
  bind: (binding: ThreadBinding, recheck: boolean) => Promise<boolean>;
  folderFailure: boolean;
  clearFolderFailure: () => void;
  retryPolicy: () => void;
  snapshotFailed: boolean;
  checkReceipt: (() => void) | undefined;
}

function useRecoveryTargets(projects: readonly Project[], recovery: RecoveryInput) {
  const [open, setOpen] = useState(false);
  const { labels } = useProjectLabels(projects);
  const available = open && recovery.canRebind ? projects.filter(item => item.status === "active") : [];
  const roots = useQueries({ queries: available.map(item =>
    apiQuery.projects.gitOverview.queryOptions({ input: { params: { projectId: item.id } }, retry: false })) });
  const slots = useQueries({ queries: available.map(item => ({ ...slotsQuery(item.id), retry: false })) });
  const targets = available.flatMap((item, index) => {
    const root = roots[index];
    const list = slots[index];
    const choice = (worktreeId: string | null, path: string, branch: string | null) => ({
      id: JSON.stringify([item.id, worktreeId, path, branch]), project: labels.get(item.id) ?? item.name,
      path, branch, binding: { projectId: item.id, worktreeId },
    });
    return [
      ...(root?.isSuccess ? [choice(null, item.workspaceRoot, root.data.branch)] : []),
      ...(list?.isSuccess ? list.data.filter(slot => usableSlot(slot, item))
        .map(slot => choice(slot.id, slot.checkoutPath, slot.git?.branch ?? null)) : []),
    ];
  });
  const reads = [...roots, ...slots];
  const failed = reads.filter(read => read.isError && !isWorkspaceUnavailable(read.error));
  return {
    targets, targetsLoading: reads.some(read => read.isFetching),
    retryTargets: failed.length ? () => { for (const read of failed) void read.refetch(); } : undefined,
    onChoose: () => setOpen(true), onCancel: () => setOpen(false),
    pending: recovery.bindingPending, error: recovery.bindingError,
    onConfirm: async (choice: typeof targets[number]) => recovery.canRebind && !recovery.bindingPending && recovery.bind(choice.binding, true),
  };
}

export function useComposerRecovery(recovery: RecoveryInput, projects: readonly Project[], project: Project | undefined,
  binding: ThreadBinding | undefined, projectsRead: boolean, projectsFailed: boolean, retryProjects: () => void,
  invalid: boolean, targetFailure: string | undefined, retryTarget: () => void, isolated: boolean, base: string | null | undefined) {
  const { t } = useTranslation("workbench");
  const { overview, slotsRead, canRebind, folderFailure, original } = recovery;
  const workspace = useRecoveryTargets(projects, recovery);
  const issues: ComposerIssue[] = [];
  const slotId = binding?.worktreeId;
  const slot = slotsRead.data?.find(item => item.id === slotId);
  const rootLost = !slotId && (isWorkspaceUnavailable(overview.error) || (!isolated && (folderFailure || !!targetFailure)));
  const directory = useProjectDirectory(slotId ? undefined : project, true, !canRebind || !projectsRead);
  const adoption = useGitAdoption(project, rootLost && !recovery.receiptLocked && !directory.active);
  const projectLost = projectsRead && (!project || project.status !== "active");
  const read = slotId ? slotsRead : overview;
  const retry = async () => {
    if (slotId) {
      const result = await slotsRead.refetch();
      const fresh = result.isSuccess && result.data.find(item => item.id === slotId);
      if (!fresh || !project || !usableSlot(fresh, project)) return;
      if (invalid && !folderFailure) return recovery.verifyCheckout(fresh.checkoutPath);
    } else {
      if (!(await overview.refetch()).isSuccess) return;
      if (invalid && project && !folderFailure) return recovery.verifyCheckout(project.workspaceRoot);
    }
    if (folderFailure) {
      if (isolated) {
        const branches = await recovery.branches.refetch();
        if (!branches.isSuccess || !branches.data.items.some(item => item.name === base)) return;
      }
      recovery.clearFolderFailure();
    }
    if (targetFailure) retryTarget();
  };
  if (binding?.projectId && (!projectsRead || projectLost || rootLost || directory.active)) {
    const checking = !projectsRead && !projectsFailed && !directory.active;
    issues.push({
      object: "project", source: "projects", label: project?.name ?? binding.projectId,
      detail: project?.workspaceRoot ?? original?.path ?? binding.projectId, checking,
      reason: t(checking ? "inlineDelayed" : projectsFailed ? "inlineRetryList" : projectLost ? "projectMissing" : "inlineMoved"),
      keepOpen: directory.active,
      ...(!directory.active && { retry: !projectsRead || projectLost ? retryProjects : retry }),
      canRebind: projectsRead && canRebind && !directory.active && !adoption?.pending,
      relocate: directory.active ? directory.control : projectsRead && !projectLost && project && (adoption
        ? <ProjectRecoveryNotice message={adoption} path={project.workspaceRoot} />
        : canRebind && directory.control),
    });
  }
  if (binding?.projectId && projectsRead && !projectLost && !rootLost && !directory.active &&
    (invalid || recovery.slotUnknown || folderFailure || targetFailure)) {
    const checking = !invalid && read.isPending;
    issues.push({
      object: "workspace", source: slotId ? "slots" : "overview", checking,
      label: slot ? slotLabel(slot, t) : slotId ? original?.branch ?? slotId : isolated && base ? base : t("mainDirectory"),
      detail: slotId ? slot?.checkoutPath ?? original?.path ?? slotId : project?.workspaceRoot ?? binding.projectId,
      reason: targetFailure ?? t(checking ? "inlineChecking" : read.isError && !isWorkspaceUnavailable(read.error)
        ? slotId ? "gitSlotsFailed" : "gitOverviewFailed" : slotId ? "inlineMissing" : "projectMissing"),
      canRebind: canRebind && (invalid || folderFailure || !!targetFailure || isWorkspaceUnavailable(read.error)),
      retry,
    });
  }
  return { issues, workspace };
}
