import { guardedChange, ChangeNotSent, OutstandingChange } from "@/api/guarded-change";
import { ChangeDialog } from "@/features/settings/operation-outcome";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Project } from "@workloom/contracts";
import { projectCommands, projectsQuery, slotsQuery } from "@/features/thread/api";
import { formatApiFailure } from "@/features/thread/thread-failure";
import { AddProjectPalette } from "./add-project-palette";

export function ProjectDialogs({
  projects,
  onSettings,
  onClose,
  onAdded,
}: {
  projects: readonly Project[];
  onSettings: (id: string) => void;
  onClose: () => void;
  onAdded: (id: string) => void;
}) {
  const { t: errors } = useTranslation("errors");
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (command: () => Promise<Project>) => command(),
    onSuccess: async (updated) => {
      client.setQueryData<readonly Project[]>(projectsQuery().queryKey, (previous) =>
        previous
          ? previous.some((item) => item.id === updated.id)
            ? previous
            : [...previous, updated]
          : [updated],
      );
      await Promise.all(
        [projectsQuery(), slotsQuery(updated.id)].map(({ queryKey }) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
  const { t } = useTranslation("workbench");
  const error = mutation.error instanceof ChangeNotSent ? t("changeNotSent") : mutation.error && !(mutation.error instanceof OutstandingChange) ? formatApiFailure(mutation.error, errors) : "";
  function close() {
    if (!mutation.isPending) onClose();
  }
  return (
    <>
      <AddProjectPalette
        initialView="sources"
        initialPath="~/"
        chooseDirectory={window.workloomDesktop ? () => window.workloomDesktop!.chooseDirectory() : undefined}
        projects={projects}
        browse={projectCommands.browseDirectories}
        close={close}
        pending={mutation.isPending}
        failure={error}
        settings={onSettings}
        submit={async request => {
          const path = request.mode === "create" ? request.parentDir.replace(/[\\/]$/, "") + "/" + request.name : request.workspaceRoot;
          try {
            await mutation.mutateAsync(() => guardedChange("add-project", { path, name: request.name }, () =>
                request.mode === "create"
                  ? projectCommands.create({ parentDir: request.parentDir, name: request.name, initGit: request.initGit })
                  : projectCommands.register({ name: request.name, workspaceRoot: request.workspaceRoot }),
              original => original.path, async original => {
                const directory = await projectCommands.browseDirectories(original.path);
                if (directory.status !== "ready") return false;
                const rows = await client.fetchQuery({ ...projectsQuery(), staleTime: 0, retry: false });
                return rows.some(row => row.workspaceRoot.replaceAll("\\", "/") === (directory.canonicalPath ?? original.path).replaceAll("\\", "/") &&
                  row.name === original.name && row.status === "active");
              }), { onSuccess: result => onAdded(result.id) });
          } catch (cause) {
            if (!(cause instanceof OutstandingChange)) throw cause;
          }
        }}
      />
      {mutation.error instanceof OutstandingChange && <ChangeDialog outcome={mutation.error} />}
    </>
  );
}
