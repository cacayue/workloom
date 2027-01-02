import { notifyFailure } from "@/lib/feedback-toast";
import { Input } from "@base-ui/react/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@workloom/contracts";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DirectoryReview } from "./directory-review";
import { useTranslation } from "react-i18next";
import { apiQuery } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { projectCommands } from "./api";
import { formatApiFailure, isSendRejected } from "./thread-failure";

export function ProjectDirectoryAction({ project, recovery = false }: {
  project: Project; recovery?: boolean;
}) {
  return useProjectDirectory(project, recovery).control;
}

// The native picker can blur the popover and restart the overview query. Its owner
// must live with the composer, not with the transient popup content.
export function useProjectDirectory(project: Project | undefined, recovery: boolean, locked = false) {
  const { t: errors } = useTranslation("errors");
  const client = useQueryClient();
  const review = useContext(DirectoryReview);
  const owner = useMemo(() => ({ id: project?.id, root: project?.workspaceRoot }), [project?.id, project?.workspaceRoot]);
  const current = useRef<typeof owner | null>(null);
  useLayoutEffect(() => {
    current.current = owner;
    return () => { current.current = null; };
  }, [owner]);
  const [choice, setChoice] = useState<{ owner: typeof owner; path: string | null }>();
  const active = choice?.owner === owner;
  const path = active ? choice.path : null;
  const save = useMutation({
    mutationFn: ({ source, next }: { source: Project; next: string; token: typeof owner; review: typeof review }) =>
      projectCommands.relocate(source.id, source.workspaceRoot, next),
    onError: (error, request) => {
      if (recovery && request.review && !isSendRejected(error)) {
        request.review.review(request.source, request.next);
        if (current.current === request.token) setChoice(undefined);
      }
    },
    onSuccess: async (_, request) => {
      // Refreshing the project list can itself replace the owner by changing the root.
      const sameTarget = current.current === request.token;
      await Promise.all([apiQuery.projects.key(), ["composer-target"]].map(queryKey =>
        client.invalidateQueries({ queryKey })));
      if (current.current === request.token) setChoice(undefined);
      if (recovery && sameTarget) request.review?.relocated();
    },
  });
  function setPath(next: string | null) {
    if (current.current === owner) setChoice(next === null ? undefined : { owner, path: next });
  }
  async function choose() {
    save.reset();
    setChoice({ owner, path: null });
    try {
      setPath(window.workloomDesktop ? await window.workloomDesktop.chooseDirectory() : "");
    } catch {
      if (current.current !== owner) return;
      notifyFailure("directoryFailed");
      setPath("");
    }
  }
  const saving = save.variables?.token === owner && save.isPending;
  const control = project && !(recovery && review?.pending) && <ProjectDirectoryControl project={project} recovery={recovery}
    path={path} setPath={setPath} choose={choose} pending={locked || saving || (active && path === null)}
    confirm={next => {
      if (!locked && current.current === owner && !saving) save.mutate({ source: project, next, token: owner, review });
    }}
    error={save.variables?.token === owner && save.error ? formatApiFailure(save.error, errors) : undefined} />;
  return { active, control };
}

export function ProjectDirectoryControl({ project, recovery, path, setPath, choose, pending, confirm, error }: {
  project: Project; recovery: boolean; path: string | null; setPath: (path: string | null) => void;
  choose: () => void; pending: boolean; confirm: (path: string) => void; error?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  if (path === null) {
    return <Button size="xs" variant="outline" disabled={pending} onClick={() => void choose()}>
      {t(recovery ? "recoverProjectRoot" : "changeProjectRoot")}
    </Button>;
  }
  return <span className="flex min-w-0 basis-full flex-wrap items-center gap-2 text-xs text-secondary">
    {recovery && <span className="w-full break-all">{t("changeRootFrom", { path: project.workspaceRoot })}</span>}
    <Input aria-label={t("newProjectRoot")} placeholder={t("newProjectRoot")} value={path}
      className="w-full min-w-0 rounded border border-hairline bg-surface px-2 py-1 text-primary"
      disabled={pending} onChange={event => setPath(event.target.value)} />
    <Button size="xs" disabled={!path.trim() || pending} onClick={() => confirm(path)}>{t("confirmRoot")}</Button>
    <Button size="xs" disabled={pending} onClick={() => setPath(null)}>{t("cancelRoot")}</Button>
    {error && <span role="alert" className="w-full break-words text-danger">{error}</span>}
  </span>;
}
