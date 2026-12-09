import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Project, ThreadSummary } from "@workloom/contracts";
import { projectCommands, projectsQuery, slotsQuery } from "@/features/thread/api";
import { useWorkspaceBranches } from "@/features/thread/use-workspace-branches";
import { formatApiFailure } from "@/features/thread/thread-failure";
import { useUiStore } from "@/stores/ui-store";
import { AddProjectPalette } from "./add-project-palette";
import { ProjectSettingsDialog } from "./project-settings-dialog";

export type ProjectDialogTarget = { kind: "add" } | { kind: "settings"; projectId: string };

export function ProjectDialogs({ target, projects, rows, onSettings, onClose, onAdded }: {
  target: ProjectDialogTarget; projects: readonly Project[]; rows: readonly ThreadSummary[];
  onSettings: (id: string) => void; onClose: () => void; onAdded: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const { t: errors } = useTranslation("errors");
  const client = useQueryClient();
  const project = target.kind === "settings" ? projects.find(p => p.id === target.projectId) : undefined;
  const { slots, overview, remove } = useWorkspaceBranches(project);
  const pinned = useUiStore(state => !!project && state.pinnedProjectIds.includes(project.id));
  const setPinned = useUiStore(state => state.setProjectPinned);
  const [copyError, setCopyError] = useState(false);
  const mutation = useMutation({
    mutationFn: (command: () => Promise<Project>) => command(),
    onSuccess: async updated => {
      await Promise.all([projectsQuery(), slotsQuery(updated.id)].map(({ queryKey }) => client.invalidateQueries({ queryKey })));
    },
  });
  const error = mutation.error ? formatApiFailure(mutation.error, errors) : copyError ? t("attCopyFailed") : "";
  function close() { if (!mutation.isPending && !remove.isPending) onClose(); }
  if (target.kind === "add") {
    return <AddProjectPalette open projects={projects} onBrowse={projectCommands.browseDirectories} onClose={close} pending={mutation.isPending} error={error}
      onSettings={onSettings}
      onSubmit={request => mutation.mutate(() => request.mode === "create"
        ? projectCommands.create({ parentDir: request.parentDir, name: request.name, initGit: request.initGit })
        : projectCommands.register({ name: request.name, workspaceRoot: request.workspaceRoot }), { onSuccess: result => onAdded(result.id) })} />;
  }
  if (!project) return null;
  const running = rows.filter(row => row.projectId === project.id && row.activeRun);
  return <ProjectSettingsDialog project={project} slots={slots.data ?? []} pinned={pinned} busy={!!running.length}
    {...(overview.data && { projectGit: overview.data })} dirtySlots={new Set(slots.data?.filter(slot => slot.dirty).map(slot => slot.id))}
    onCleanWorktree={request => remove.mutate(request)} worktreeActionError={remove.error ? formatApiFailure(remove.error, errors) : ""}
    pending={mutation.isPending || remove.isPending} slotsStatus={slots.isPending ? t("worktreesLoading") : slots.isError ? formatApiFailure(slots.error, errors) : remove.data?.branchPreservedReason === "unmerged" ? t("workspaceKeptBranch") : ""}
    busySlots={new Set(running.flatMap(row => row.worktreeId ?? []))}
    onClose={close} onRename={name => mutation.mutate(() => projectCommands.rename(project.id, name))}
    onPin={value => setPinned(project.id, value)} onCopy={async path => {
      try { await navigator.clipboard.writeText(path); setCopyError(false); }
      catch { setCopyError(true); }
    }} onArchive={() => mutation.mutate(() => projectCommands.archive(project.id))}
    onRestore={() => mutation.mutate(() => projectCommands.restore(project.id), { onSuccess: result => onAdded(result.id) })}
    error={error} />;
}
