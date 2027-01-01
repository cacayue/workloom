import { Input } from "@base-ui/react/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { apiQuery } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { projectCommands } from "./api";
import { formatApiFailure } from "./thread-failure";

export function ProjectDirectoryAction({ project, recovery = false, visible = true, collapsed = false }: {
  project: Project; recovery?: boolean; visible?: boolean; collapsed?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const { t: errors } = useTranslation("errors");
  const client = useQueryClient();
  const [path, setPath] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (next: string) => projectCommands.relocate(project.id, project.workspaceRoot, next),
    onSuccess: async () => {
      setPath(null);
      await Promise.all([apiQuery.projects.key(), ["composer-target"]].map(queryKey =>
        client.invalidateQueries({ queryKey })));
    },
  });
  async function choose() {
    save.reset();
    try {
      setPath(window.workloomDesktop ? await window.workloomDesktop.chooseDirectory() : "");
    } catch {
      setPath("");
    }
  }
  if (path === null) {
    if (!visible) return null;
    const button = <Button size="xs" variant="outline" disabled={save.isPending} onClick={() => void choose()}>
      {t(recovery ? "recoverProjectRoot" : "changeProjectRoot")}
    </Button>;
    return collapsed ? <details className="mt-1 text-xs text-secondary">
      <summary className="cursor-pointer">{t("inputRecovery")}</summary>
      {button}
    </details> : button;
  }
  return <span className="flex min-w-0 basis-full flex-wrap items-center gap-2 text-xs text-secondary">
    {recovery && <span className="w-full break-all">{t("changeRootFrom", { path: project.workspaceRoot })}</span>}
    <Input aria-label={t("newProjectRoot")} placeholder={t("newProjectRoot")} value={path}
      className="w-full min-w-0 rounded border border-hairline bg-surface px-2 py-1 text-primary"
      disabled={save.isPending} onChange={event => setPath(event.target.value)} />
    <Button size="xs" disabled={!path.trim() || save.isPending} onClick={() => save.mutate(path)}>{t("confirmRoot")}</Button>
    <Button size="xs" disabled={save.isPending} onClick={() => setPath(null)}>{t("cancelRoot")}</Button>
    {save.error && <span role="alert" className="w-full break-words text-danger">{formatApiFailure(save.error, errors)}</span>}
  </span>;
}
