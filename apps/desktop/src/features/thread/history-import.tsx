import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { HistoryImportCommand, HistoryImportStatus, ThreadSnapshotWithHistory, ThreadHistoryEntry } from "@workloom/contracts";
import { api } from "@/api/orpc-client";

const labels = {
  reading: "archiveReading",
  pending: "archivePending",
  failed: "archiveFailed",
  paused: "archivePaused",
  completed: "archiveCompleted",
  rolled_back: "archiveRolledBack",
} as const;

export function HistoryImport({ threadId, history, batches = [], onChanged }: {
  threadId?: string;
  onChanged?: () => void;
  batches: readonly (NonNullable<ThreadSnapshotWithHistory["importBatches"]>[number] & { threadId?: string; title?: string })[] | undefined;
  history: readonly ThreadHistoryEntry[];
}) {
  const { t } = useTranslation("workbench");
  const [batch, setBatch] = useState<(HistoryImportStatus & Pick<HistoryImportCommand, "instanceId" | "providerThreadId">)>();
  const [pending, setPending] = useState<HistoryImportCommand>();
  const request = useRef(0);
  const [failed, setFailed] = useState(false);
  async function submit(body: HistoryImportCommand) {
    const target = threadId ?? batches.find(item => item.id === body.batchId)?.threadId;
    if (!target) return;
    const seq = ++request.current;
    setPending(body);
    setFailed(false);
    try {
      const status = await api.threads.historyImport({ params: { threadId: target }, body });
      if (body.action !== "status") onChanged?.();
      if (seq === request.current) setBatch({ ...status, instanceId: body.instanceId, providerThreadId: body.providerThreadId });
    } catch { if (seq === request.current) setFailed(true); }
    finally { if (seq === request.current) setPending(undefined); }
  }
  const bindings = new Map(history.filter(entry => entry.status === "unavailable" && entry.message === "Local history unavailable")
    .map(({ binding }) => [JSON.stringify(binding), binding]));
  const action = (kind: HistoryImportCommand["action"]) => {
    if (batch) void submit({ action: kind, instanceId: batch.instanceId, providerThreadId: batch.providerThreadId, batchId: batch.id });
  };
  if (!bindings.size && !batches.length && (!threadId || !batch)) return null;
  return <details className="text-xs text-secondary [&_button]:min-h-6">
    <summary className="cursor-pointer py-1 hover:text-primary">{t(bindings.size ? "archiveFill" : "archiveBatch")}</summary>
    {pending && ["start", "resume", "external"].includes(pending.action) && <div className="mt-2 flex flex-wrap gap-2">
      <output>{t("archiveReading")}</output>
      <button className="underline" onClick={() => void submit({ ...pending, action: "pause" })}>{t("archivePause")}</button>
    </div>}
    <fieldset disabled={!!pending} className="mt-2 min-w-0 space-y-2">
      {batches.length > 0 && <select className="max-w-full bg-transparent" aria-label={t("archiveBatch")}
        value={batch && batches.some(item => item.id === batch.id) ? batch.id : ""}
        onChange={event => {
          setFailed(false);
          setBatch(batches.find(item => item.id === event.currentTarget.value));
        }}>
        <option value="">{t("archiveBatch")}</option>
        {batches.map(item => <option key={item.id} value={item.id}>
          {item.title ?? item.providerThreadId} · {item.instanceId} · {t(labels[item.state])} · {item.id.slice(0, 8)}
        </option>)}
      </select>}
      {[...bindings].map(([key, binding]) => <div key={key} className="flex flex-wrap items-center gap-2">
        <span className="max-w-full break-all" title={binding.providerThreadId}>{binding.instanceId} · {binding.providerThreadId}</span>
        <button className="max-w-full underline" onClick={() => void submit({ ...binding, action: "start" })}>{t("archiveFill")}</button>
        <button className="max-w-full underline" onClick={() => void submit({ ...binding, action: "status" })}>{t("archiveStatus")}</button>
      </div>)}
      {batch && !pending && <div className="flex flex-wrap items-center gap-2">
        {threadId && !batches.some(item => item.id === batch.id) && <span className="break-all">{batch.instanceId} · {batch.providerThreadId} · {batch.id}</span>}
        <output>{t("archiveResult", { state: t(labels[batch.state]), n: batch.imported, conflicts: batch.conflicts })}</output>
        {batch.issue && <span className="text-amber">{batch.issue}</span>}
        {batch.state !== "rolled_back" && <button className="underline" onClick={() => action("status")}>{t("archiveStatus")}</button>}
        {(batch.state === "pending" || batch.state === "reading") && <button className="underline" onClick={() => action("pause")}>{t("archivePause")}</button>}
        {(batch.state === "failed" || batch.state === "paused") && <button className="underline" onClick={() => action("resume")}>{t("archiveResume")}</button>}
        {batch.state !== "rolled_back" && <button className="underline" onClick={() => action("rollback")}>{t("archiveRollback")}</button>}
      </div>}
      {failed && <p role="alert" className="text-danger">{t("archiveError")}</p>}
    </fieldset>
  </details>;
}
