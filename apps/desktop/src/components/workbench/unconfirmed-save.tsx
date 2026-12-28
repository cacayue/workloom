import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AgentPresetSummary, CrewSummary, Project, SaveAgentPresetBody, SaveCrewBody } from "@workloom/contracts";
import { presetsApi } from "@/features/thread/api";
import { Button } from "@/components/ui/button";

export function UnconfirmedSave({ body, scope, projects }: {
  body: SaveAgentPresetBody | SaveCrewBody;
  scope: string | null;
  projects: readonly Project[];
}) {
  const { t } = useTranslation("workbench");
  const crew = "presetIds" in body;
  const [matches, setMatches] = useState<(AgentPresetSummary | CrewSummary)[]>();
  const [status, setStatus] = useState<"idle" | "reading" | "failed">("idle");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function check() {
    const controller = new AbortController();
    request.current = controller;
    setStatus("reading");
    setMatches(undefined);
    try {
      const catalog = await presetsApi.getCatalog(scope, controller.signal);
      const rows = crew ? catalog.crews : catalog.presetSummaries;
      setMatches(rows.filter(item => body.id ? item.id === body.id :
        item.name === body.name && (item.projectId ?? null) === (body.projectId ?? null)));
      setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    }
  }
  return <div className="space-y-2 rounded-md border border-hairline p-3 text-xs">
    <p role="alert">{t("saveUnknown")}</p>
    <Button size="sm" variant="outline" disabled={status === "reading"} onClick={() => void check()}>
      {t(crew ? "checkCrewList" : "checkPresetList")}
    </Button>
    <div className="space-y-2" aria-live="polite" aria-busy={status === "reading"}>
      {status === "failed" && t("saveCheckFailed")}
      {matches && <p>{t(!matches.length ? "saveNotFound" : body.id ? "saveMatch" : "saveSameName")}</p>}
      {matches?.map(item => <p key={item.id} className="break-words">{item.name} · {item.description} · {item.projectId
        ? projects.find(project => project.id === item.projectId)?.name ?? item.projectId : t("saveGlobal")}</p>)}
    </div>
  </div>;
}
