import { useQueryClient } from "@tanstack/react-query";
import { ChangeDialog } from "@/features/settings/operation-outcome";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { comparison, guardedChange, type OutstandingChange } from "@/api/guarded-change";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AgentPresetSummary, CrewSummary, Project, SaveAgentPresetBody, SaveCrewBody } from "@workloom/contracts";
import { presetsApi } from "@/features/thread/api";
import { Button } from "@/components/ui/button";

type Body = SaveAgentPresetBody | SaveCrewBody;

type Target = {
  id: string | undefined;
  scope: string | null;
  name: string;
  save?: { previous: string | undefined; token: string; fields: string[] };
};

function configurationChange<R>(kind: "crew" | "preset", target: Target, write: () => Promise<R>) {
  return guardedChange(JSON.stringify([kind, target.id ?? [target.scope, target.name]]), target, write,
    original => original.name, async ({ id, scope, save }) => {
      if (!id) return false;
      const catalog = await presetsApi.getCatalog(scope);
      if (!save) {
        const entries = kind === "crew" ? catalog.crews : catalog.presetSummaries;
        return !entries.some(item => item.id === id);
      }
      const row = kind === "crew" ? await presetsApi.getCrew(id, scope)
        : catalog.presets.find(item => item.id === id);
      if (!row || row.id !== id || !save.previous || row.updatedAt <= save.previous) return false;
      const values = Object.fromEntries(Object.entries({ ...row, projectId: row.projectId ?? null })
        .filter(([key]) => save.fields.includes(key)));
      return await comparison(values) === save.token;
    });
}

export async function saveConfiguration<R>(body: Body, previous: string | undefined, write: () => Promise<R>) {
  return configurationChange("presetIds" in body ? "crew" : "preset", {
    id: body.id, scope: body.projectId ?? null, name: body.name,
    save: { previous, fields: Object.keys(body), token: await comparison(body) },
  }, write);
}

export function deleteConfiguration(kind: "crew" | "preset", id: string, name: string, scope: string | null, write: () => Promise<void> | void) {
  return configurationChange(kind, { id, scope, name }, async () => write());
}

export function ConfigurationDeleteCheck({ outcome, dismiss }: { outcome: OutstandingChange; dismiss: () => void }) {
  const client = useQueryClient();
  return <ChangeDialog outcome={outcome} onDismiss={dismiss}
    onMatch={() => void client.invalidateQueries({ queryKey: ["execution-presets"] })} />;
}

export function UnconfirmedSave({ body, projects, outcome, onVerified }: {
  onVerified: () => void;
  outcome: OutstandingChange;
  body: Body;
  projects: readonly Project[];
}) {
  const client = useQueryClient();
  const { t } = useTranslation("workbench");
  const [open, show] = useState(true);
  const [matched, confirm] = useState(false);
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
      if (body.id && await outcome.check()) {
        void client.invalidateQueries({ queryKey: ["execution-presets"] });
        confirm(true);
        setStatus("idle");
        return;
      }
      const catalog = await presetsApi.getCatalog(body.projectId ?? null, controller.signal);
      const rows = crew ? catalog.crews : catalog.presetSummaries;
      setMatches(rows.filter(item => body.id ? item.id === body.id :
        item.name === body.name && (item.projectId ?? null) === (body.projectId ?? null)));
      setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    }
  }
  const label = t(crew ? "checkCrewList" : "checkPresetList");
  const description = matched ? t("operationMatched") : !matches ? t("saveUnknown")
    : [t(!matches.length ? "saveNotFound" : body.id ? "saveMatch" : "saveSameName"),
      ...matches.map(item => [item.name, item.description, item.projectId
        ? projects.find(project => project.id === item.projectId)?.name ?? item.projectId : t("saveGlobal")].join(" · "))].join("\n");
  return <>
    <Button size="sm" variant="outline" onClick={() => show(true)}>{label}</Button>
    <MessageDialog open={open} title={outcome.subject} description={description} pending={status === "reading"}
      closeLabel={t("outcomeClose")} onClose={() => { show(false); if (matched) onVerified(); }}
      {...(!matched && { primaryAction: { label, onClick: () => void check() } })}
      {...(status === "failed" && { error: t("saveCheckFailed") })} />
  </>;
}
