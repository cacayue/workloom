import { MessageDialog } from "@/components/ui/action-dialogs";
import { ChangeNotSent, guardedChange, OutstandingChange } from "@/api/guarded-change";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { HistoryImportCommand, HistoryImportStatus, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { api } from "@/api/orpc-client";

const labels = {
  reading: "archiveReading",
  pending: "archivePending",
  failed: "archiveFailed",
  paused: "archivePaused",
  completed: "archiveCompleted",
  rolled_back: "archiveRolledBack",
} as const;

export function HistoryImport({ threadId, batches = [], onChanged }: {
  threadId?: string;
  onChanged?: () => void;
  batches: readonly (NonNullable<ThreadSnapshotWithHistory["importBatches"]>[number] & { threadId?: string; title?: string })[] | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [batch, setBatch] = useState<(HistoryImportStatus & Pick<HistoryImportCommand, "instanceId" | "providerThreadId">)>();
  const [pending, setPending] = useState<HistoryImportCommand>();
  const request = useRef(0);
  const [failed, setFailed] = useState<"archiveReadFailed" | "archiveError" | "changeNotSent">();
  const [outcome, setOutcome] = useState<OutstandingChange>();
  const [checking, setChecking] = useState(false);
  const [issue, setIssue] = useState<"operationReadFailed" | "outcomeNoUpdate">();
  async function submit(body: HistoryImportCommand) {
    const target = threadId ?? batches.find(item => item.id === body.batchId)?.threadId;
    if (!target || (pending && !(pending.action === "resume" && body.action === "pause"))) return;
    const seq = ++request.current;
    setPending(body);
    setFailed(undefined); setOutcome(undefined); setIssue(undefined);
    try {
      const run = (command: HistoryImportCommand) => api.threads.historyImport({ params: { threadId: target }, body: command });
      const status = body.action === "status" ? await run(body) :
        await guardedChange("history:" + JSON.stringify([target, body.instanceId, body.providerThreadId, body.batchId, body.action]), body,
          () => run(body), original => original.providerThreadId, async original => {
            const latest = await run({ ...original, action: "status" });
            if (latest.id !== original.batchId) return false;
            if (seq === request.current) setBatch({ ...latest, instanceId: original.instanceId, providerThreadId: original.providerThreadId });
            onChanged?.();
            return original.action === "rollback" ? latest.state === "rolled_back"
              : original.action === "pause" ? latest.state === "paused" : latest.state === "completed" || latest.state === "reading";
          });
      if (body.batchId && status.id !== body.batchId) throw new Error("Batch mismatch");
      if (body.action !== "status") onChanged?.();
      if (seq === request.current) setBatch({ ...status, instanceId: body.instanceId, providerThreadId: body.providerThreadId });
    } catch (error) {
      if (seq === request.current) {
        if (error instanceof OutstandingChange) setOutcome(error);
        else setFailed(error instanceof ChangeNotSent ? "changeNotSent" : body.action === "status" ? "archiveReadFailed" : "archiveError");
      }
    }
    finally { if (seq === request.current) setPending(undefined); }
  }
  const action = (kind: HistoryImportCommand["action"]) => {
    if (batch) void submit({ action: kind, instanceId: batch.instanceId, providerThreadId: batch.providerThreadId, batchId: batch.id });
  };
  if (!batches.length && (!threadId || !batch)) return null;
  return <details className="text-xs text-secondary [&_button]:min-h-6">
    <summary className="cursor-pointer py-1 hover:text-primary">{t("archiveBatch")}</summary>
    {pending?.action === "resume" && <div className="mt-2 flex flex-wrap gap-2">
      <output>{t("archiveReading")}</output>
      <button className="underline" onClick={() => void submit({ ...pending, action: "pause" })}>{t("archivePause")}</button>
    </div>}
    <fieldset disabled={!!pending} className="mt-2 min-w-0 space-y-2">
      {batches.length > 0 && <select className="max-w-full bg-transparent" aria-label={t("archiveBatch")}
        value={batch && batches.some(item => item.id === batch.id) ? batch.id : ""}
        onChange={event => {
          setFailed(undefined); setOutcome(undefined);
          setBatch(batches.find(item => item.id === event.currentTarget.value));
        }}>
        <option value="">{t("archiveBatch")}</option>
        {batches.map(item => <option key={item.id} value={item.id}>
          {item.title ?? item.providerThreadId} · {item.instanceId} · {t(labels[batch?.id === item.id ? batch.state : item.state])} · {item.id.slice(0, 8)}
        </option>)}
      </select>}
      {batch && !pending && <div className="flex flex-wrap items-center gap-2">
        {threadId && !batches.some(item => item.id === batch.id) && <span className="break-all">{batch.instanceId} · {batch.providerThreadId} · {batch.id}</span>}
        <output>{t("archiveResult", { state: t(labels[batch.state]), n: batch.imported, conflicts: batch.conflicts })}</output>
        {batch.issue && <span className="text-amber">{t("archiveError")}</span>}
        {batch.state !== "rolled_back" && <button className="underline" onClick={() => action("status")}>{t("archiveStatus")}</button>}
        {(batch.state === "pending" || batch.state === "reading") && <button className="underline" onClick={() => action("pause")}>{t("archivePause")}</button>}
        {(batch.state === "failed" || batch.state === "paused") && <button className="underline" onClick={() => action("resume")}>{t("archiveResume")}</button>}
        {batch.state !== "rolled_back" && <button className="underline" onClick={() => action("rollback")}>{t("archiveRollback")}</button>}
      </div>}
      {failed && <p role="alert" className="text-danger">{t(failed)}</p>}
    </fieldset>
    {outcome && <MessageDialog open title={t("operationPending")} description={outcome.subject + " · " + t("operationCheck")}
      closeLabel={t("outcomeClose")} onClose={() => setOutcome(undefined)} pending={checking}
      {...(issue && { error: t(issue) })}
      primaryAction={{ label: t("outcomeCheck"), onClick: async () => {
        setChecking(true);
        try {
          if (await outcome.check()) setOutcome(undefined);
          else setIssue("outcomeNoUpdate");
        } catch { setIssue("operationReadFailed"); }
        finally { setChecking(false); }
      } }} />}
  </details>;
}
