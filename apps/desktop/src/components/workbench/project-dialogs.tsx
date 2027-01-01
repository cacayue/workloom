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
  const error = mutation.error ? formatApiFailure(mutation.error, errors) : "";
  function close() {
    if (!mutation.isPending) onClose();
  }
  return (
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
      submit={async (request) => {
        await mutation.mutateAsync(
          () =>
            request.mode === "create"
              ? projectCommands.create({
                  parentDir: request.parentDir,
                  name: request.name,
                  initGit: request.initGit,
                })
              : projectCommands.register({
                  name: request.name,
                  workspaceRoot: request.workspaceRoot,
                }),
          { onSuccess: (result) => onAdded(result.id) },
        );
      }}
    />
  );
}
