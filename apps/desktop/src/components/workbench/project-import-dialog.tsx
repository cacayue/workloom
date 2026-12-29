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
  const [failed, setFailed] = useState(0);
  const rows = (query.data?.sessions ?? []).map(({ instanceId, providerThreadId, title, updatedAt, imported }) => {
    const id = JSON.stringify([instanceId, providerThreadId]);
    return { id, title, source: instanceId, time: new Date(updatedAt).toLocaleString(), imported: imported || done.includes(id),
      body: { instanceId, providerThreadId } };
  });
  async function submit(ids: string[]) {
    let failures = 0;
    pause.current = false;
    setPaused(false);
    setFailed(0);
    for (const [i, row] of rows.filter(item => ids.includes(item.id)).entries()) {
      if (pause.current) {
        setProgress("");
        setPaused(true);
        return;
      }
      setProgress(t("importProgress", { n: i + 1, total: ids.length }));
      try {
        const thread = await api.projects.importSession({ params, body: row.body });
        setDone(previous => [...previous, row.id]);
        onImported(thread);
      } catch { failures++; }
    }
    setProgress("");
    setFailed(failures);
    setPaused(false);
    if (!failures) onClose();
    else void query.refetch();
  }
  const feedback = query.isError ? <div role="alert">{t("importUnavailable")}<Button onClick={() => void query.refetch()}>{t("attRetry")}</Button></div>
    : query.isPending ? <output>{t("importLoading")}</output>
    : progress ? <div className="flex items-center justify-between"><output>{progress}</output>
      <Button onClick={() => { pause.current = true; setPaused(true); }} disabled={paused}>{t("archivePause")}</Button></div>
    : paused ? <output>{t("archivePaused")}</output>
    : failed ? <p role="alert">{t("importFailed", { n: failed })}</p> : null;
  return <ProjectSessionImport project={project.name} sessions={rows} feedback={feedback}
    controls={!progress && <HistoryImport history={[]} batches={query.data?.batches}
      onChanged={() => { setDone([]); void query.refetch(); }} />}
    busy={!!progress} onClose={onClose} onImport={ids => void submit(ids)} />;
}
