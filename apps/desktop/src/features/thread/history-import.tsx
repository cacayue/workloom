import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { HistoryImportCommand, HistoryImportStatus, ServerProvider, ThreadHistoryEntry } from "@workloom/contracts";
import { api } from "@/api/orpc-client";

const labels = {
  reading: "archiveReading",
  pending: "archivePending",
  failed: "archiveFailed",
  paused: "archivePaused",
  completed: "archiveCompleted",
  rolled_back: "archiveRolledBack",
} as const;

export function HistoryImport({ threadId, history, providers }: {
  threadId: string;
  history: readonly ThreadHistoryEntry[];
  providers: readonly ServerProvider[];
}) {
  const { t } = useTranslation("workbench");
  const [batch, setBatch] = useState<(HistoryImportStatus & Pick<HistoryImportCommand, "instanceId" | "providerThreadId">)>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function submit(body: HistoryImportCommand) {
    setBusy(true);
    setFailed(false);
    try {
      const status = await api.threads.historyImport({ params: { threadId }, body });
      setBatch({ ...status, instanceId: body.instanceId, providerThreadId: body.providerThreadId });
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  const action = (kind: HistoryImportCommand["action"]) => {
    if (batch) void submit({ action: kind, instanceId: batch.instanceId, providerThreadId: batch.providerThreadId, batchId: batch.id });
  };
  return <details className="text-xs text-secondary">
    <summary className="cursor-pointer hover:text-primary">{t("archiveImport")}</summary>
    <fieldset disabled={busy} className="mt-2 space-y-2">
      {history.map(({ binding }) => <div key={JSON.stringify(binding)} className="flex items-center gap-2">
        <span className="truncate" title={binding.providerThreadId}>{binding.instanceId} · {binding.providerThreadId}</span>
        <button className="shrink-0 underline" onClick={() => void submit({ ...binding, action: "start" })}>{t("archiveFill")}</button>
        <button className="shrink-0 underline" onClick={() => void submit({ ...binding, action: "status" })}>{t("archiveStatus")}</button>
      </div>)}
      <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const providerThreadId = String(fields.get("native") ?? "").trim();
        if (providerThreadId) void submit({ action: "external", instanceId: String(fields.get("provider")), providerThreadId });
      }}>
        <select required name="provider" className="max-w-40 bg-transparent" aria-label={t("archiveProvider")}>
          {providers.filter(p => p.enabled).map(p => <option key={p.instanceId} value={p.instanceId}>{p.displayName ?? p.instanceId}</option>)}
        </select>
        <input name="native" required aria-label={t("archiveNative")} placeholder={t("archiveNative")} className="min-w-0 grow border-b border-hairline p-1" />
        <button disabled={!providers.some(p => p.enabled)} className="underline">{t("archiveExternal")}</button>
      </form>
      {batch && <div className="flex flex-wrap items-center gap-2">
        <output>{t("archiveResult", { state: t(labels[batch.state]), n: batch.imported, conflicts: batch.conflicts })}</output>
        {batch.issue && <span className="text-amber">{batch.issue}</span>}
        <button className="underline" onClick={() => action("status")}>{t("archiveStatus")}</button>
        {(batch.state === "pending" || batch.state === "reading") && <button className="underline" onClick={() => action("pause")}>{t("archivePause")}</button>}
        {(batch.state === "failed" || batch.state === "paused") && <button className="underline" onClick={() => action("resume")}>{t("archiveResume")}</button>}
        {batch.state !== "rolled_back" && <button className="underline" onClick={() => action("rollback")}>{t("archiveRollback")}</button>}
      </div>}
      {failed && <p role="alert" className="text-danger">{t("archiveError")}</p>}
    </fieldset>
  </details>;
}
