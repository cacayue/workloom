import { ChangeNotSent, guardedChange, OutstandingChange } from "@/api/guarded-change";
import { ChangeDialog } from "@/features/settings/operation-outcome";
import { useTranslation } from "react-i18next";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Project, ThreadSummary } from "@workloom/contracts";
import { api, apiQuery } from "@/api/orpc-client";
import { HistoryImport } from "@/features/thread/history-import";
import { Button } from "../ui/button";
import { ProjectSessionImport } from "./project-session-import";

export function ProjectImportDialog({ project, onImported, onClose }: {
  project: Project; onImported: (row: ThreadSummary) => void; onClose: () => void;
}) {
  const { t } = useTranslation("workbench");
  const params = { projectId: project.id };
  const query = useQuery({ ...apiQuery.projects.localSessions.queryOptions({ input: { params } }),
    gcTime: 0, retry: false, refetchOnWindowFocus: false });
  const [done, setDone] = useState<string[]>([]);
  const pause = useRef(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState("");
  const [failed, setFailed] = useState<string[]>([]);
  const [notSent, setNotSent] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<string>();
  const [waiting, setWaiting] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<OutstandingChange>();
  const rows = (query.data?.sessions ?? []).map(({ instanceId, providerThreadId, title, updatedAt, imported }) => {
    const id = JSON.stringify([instanceId, providerThreadId]);
    return { id, title, source: instanceId, time: new Date(updatedAt).toLocaleString(), imported: imported || done.includes(id),
      body: { instanceId, providerThreadId } };
  });
  async function submit(ids: string[]) {
    const failures: string[] = [];
    const chosen = rows.filter(item => !item.imported && ids.includes(item.id));
    setOutcome(undefined);
    setNotSent(false);
    pause.current = false;
    setPaused(false);
    setFailed([]);
    setWaiting(ids);
    for (const [i, row] of chosen.entries()) {
      if (pause.current) {
        setProgress("");
        setPaused(true);
        return;
      }
      setProgress(t("importProgress", { n: i + 1, total: ids.length }));
      setWaiting(chosen.slice(i + 1).map(item => item.id));
      try {
        const thread = await guardedChange("import:" + JSON.stringify([project.id, row.id]), row.body,
          () => api.projects.importSession({ params, body: row.body }), () => row.title, async original => {
            const result = await query.refetch({ throwOnError: true });
            return !!result.data?.sessions.some(item => item.instanceId === original.instanceId &&
              item.providerThreadId === original.providerThreadId && item.imported);
          });
        setDone(previous => [...previous, row.id]);
        onImported(thread);
      } catch (error) {
        if (error instanceof OutstandingChange) {
          setUnconfirmed(row.id);
          setOutcome(error);
          setProgress("");
          return;
        }
        if (error instanceof ChangeNotSent) {
          setWaiting(chosen.slice(i).map(item => item.id));
          setProgress("");
          setNotSent(true);
          return;
        }
        failures.push(row.id);
        setFailed([...failures]);
      }
    }
    setProgress("");

    setPaused(false);
    if (!failures.length) onClose();
    else void query.refetch();
  }
  const feedback = query.isError ? <div role="alert">{t("importUnavailable")}<Button onClick={() => void query.refetch()}>{t("attRetry")}</Button></div>
    : query.isPending ? <output>{t("importLoading")}</output>
    : progress ? <div className="flex items-center justify-between"><output>{progress}</output>
      <Button onClick={() => { pause.current = true; setPaused(true); }} disabled={paused}>{t("archivePause")}</Button></div>
    : notSent ? <p role="alert">{t("changeNotSent")}</p>
    : paused ? <output>{t("archivePaused")}</output>
    : null;
  return <><ProjectSessionImport project={project.name} sessions={rows.map(row => ({ ...row,
    status: unconfirmed === row.id ? t("operationPending") : failed.includes(row.id) ? t("importRejected") : waiting.includes(row.id) ? t("importWaiting") : undefined }))} feedback={feedback}
    controls={!progress && <HistoryImport batches={query.data?.batches}
      onChanged={() => { setDone([]); void query.refetch(); }} />}
    busy={!!progress} onClose={onClose} onImport={ids => void submit(ids)} />
    {outcome && <ChangeDialog outcome={outcome} onMatch={() => setUnconfirmed(undefined)} />}
  </>;
}
