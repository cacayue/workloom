import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { locationHints } from "@/lib/location-hints";
import type { InspectorTab } from "./types";

export function useTabLabels(tabs: readonly InspectorTab[]) {
  const { t } = useTranslation("workbench");
  return useMemo(() => {
    const files = tabs.filter(tab => tab.kind === "file");
    const paths = new Map(files.map(tab => [tab.path, tab]));
    const directories = locationHints([...paths.values()].map(({ path, title }) => {
      const parents = path.split(/[\\/]/);
      if (parents.at(-1) === title) parents.pop();
      return { id: path, name: title, parents };
    }), true);
    const labels = new Map<string, string>();
    for (const tab of tabs) {
      if (tab.kind === "member" && tab.subtitle && tabs.some(other =>
        other !== tab && other.kind === "member" && other.title === tab.title)) {
        labels.set(tab.id, `${tab.title} · ${tab.subtitle}`);
      }
      if (tab.kind !== "file") continue;
      const dir = directories.get(tab.path);
      let title = dir ? `${dir.replace(/\/$/, "")}/${tab.title}` : tab.title;
      if (files.some(other => other !== tab && other.path === tab.path && other.title === tab.title)) {
        const source = tabs.find(other => other.id === tab.originTabId);
        const context = source?.kind === "member" ? source.subtitle ?? source.title
          : source?.kind === "diff" && source.turnNumber ? t("diffTurnNumber", { number: source.turnNumber })
          : tab.originRunId ? t("diffTurn") : tab.sourceThreadId ? undefined : t("diffWorking");
        if (context) title = `${context} · ${title}`;
      }
      labels.set(tab.id, title);
    }
    return labels;
  }, [tabs, t]);
}
