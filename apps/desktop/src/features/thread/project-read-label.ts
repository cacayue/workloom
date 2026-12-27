import type { Project } from "@workloom/contracts";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { locationHints } from "@/lib/location-hints";

// A long shared prefix can hide the only difference before the row ellipsis.
// Keep the full hint in menus/search; shorten only narrow display surfaces.
function compactHints(projects: readonly Project[], hints: Map<string, string>) {
  const compact = new Map(hints);
  const groups = new Map<string, string[]>();
  for (const { id, name } of projects) {
    if (!hints.has(id)) continue;
    const ids = groups.get(name) ?? [];
    ids.push(id);
    groups.set(name, ids);
  }
  for (const ids of groups.values()) {
    const parts = ids.map(id => Array.from(hints.get(id)!));
    const shortened = ids.map((id, i) => {
      const part = parts[i]!;
      const full = { id, name: hints.get(id)!, parents: [] };
      if (part.length <= 10) return full;
      let peers = parts.filter((_, j) => j !== i);
      let prefix = 0;
      while (prefix < part.length) {
        peers = peers.filter(other => other[prefix] === part[prefix]);
        if (!peers.length) break;
        prefix++;
      }
      if (prefix < 5 || prefix === part.length) return full;
      const parents = part.slice(0, prefix).join("").split(/[\\/._\s-]+/).filter(Boolean);
      return { id, name: "…" + part.slice(prefix).join(""), parents };
    });
    // Two different branches can both end in “…west”. Resolve just those
    // collisions using the distinguishing words before the shared ending.
    const qualifiers = locationHints(shortened);
    const resolved = shortened.map(({ id, name }) => {
      const qualifier = qualifiers.get(id);
      return qualifier ? name + "·" + qualifier : name;
    });
    ids.forEach((id, i) => {
      const label = resolved[i]!;
      if (resolved.indexOf(label) === resolved.lastIndexOf(label)) compact.set(id, label);
    });
  }
  return compact;
}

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
    return { hints: compactHints(projects, hints), labels };
  }, [projects]);
}

export function useUnknownProjectLabel(read: boolean, failed: boolean, waiting: boolean) {
  const { t } = useTranslation("workbench");
  if (read) return t("projectMissing");
  if (failed) return t("projectsReadError");
  return waiting ? t("projectsLoading") : "";
}
