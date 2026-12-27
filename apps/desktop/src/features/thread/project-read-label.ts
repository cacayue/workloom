import type { Project } from "@workloom/contracts";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { locationHints } from "@/lib/location-hints";

// Labels are for selection and reading only. Never put a directory hint in a
// copied reference, project name, thread title or command payload.
export function useProjectLabels(projects: readonly Project[]) {
  return useMemo(() => {
    const hints = locationHints(projects.map(({ id, name, workspaceRoot }) => {
      const parents = workspaceRoot.split(/[\\/]/).filter(Boolean);
      if (parents.at(-1) === name) parents.pop();
      return { id, name, parents };
    }));
    const labels = new Map(projects.map(({ id, name }) => {
      const hint = hints.get(id);
      return [id, hint ? `${name} · ${hint}` : name];
    }));
    return { hints, labels };
  }, [projects]);
}

export function useUnknownProjectLabel(read: boolean, failed: boolean, waiting: boolean) {
  const { t } = useTranslation("workbench");
  if (read) return t("projectMissing");
  if (failed) return t("projectsReadError");
  return waiting ? t("projectsLoading") : "";
}
