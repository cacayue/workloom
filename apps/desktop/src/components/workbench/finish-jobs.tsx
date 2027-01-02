import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RUNTIME_ERROR_CODES, type BackgroundJob } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { readDiagnosticError } from "@/api/error-message";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { threads } from "@/features/thread/api";
import { FinishJobsDialog } from "./finish-jobs-dialog";

interface Props {
  threadId: string;
  title: string;
  seq: number;
  action: "archive" | "settle";
  onCancel: () => void;
  onFinish: (id: string, action: "archive" | "settle", seq: number) => Promise<unknown>;
}

function live(job: BackgroundJob) {
  return ["running", "ready", "starting", "unknown"].includes(job.status);
}

export function FinishJobs({ threadId, title, seq, action, onCancel, onFinish }: Props) {
  const { t } = useTranslation("workbench");
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [attempted, setAttempted] = useState<string[]>([]);
  const [changed, setChanged] = useState(false);
  const [replaced, setReplaced] = useState(false);
  // Keep the displayed set stable until the user acts. The Host checks it before stopping.
  const query = useQuery({
    queryKey: ["finish-jobs", threadId, seq], gcTime: 0, retry: false, refetchOnWindowFocus: false,
    refetchOnReconnect: false, queryFn: ({ signal }) => threads.jobs(threadId, signal),
  });
  const current = query.data?.jobs.filter(live) ?? [];
  const heading = t(action === "archive" ? "finishArchive" : "finishSettle");
  async function confirm() {
    if (pending) return;
    setPending(true);
    try {
      const ids = current.map(job => job.id);
      try {
        await threads.controlJob(threadId, { action: "stopForFinish", ids, expectedThroughSeq: seq });
      } catch (error) {
        const { code } = readDiagnosticError(error);
        if (code && code !== RUNTIME_ERROR_CODES.WorkspaceBusy && !code.startsWith("Client:")) {
          setChanged(true);
          return;
        }
      } finally {
        void client.invalidateQueries({ queryKey: ["background-jobs", threadId] });
      }
      // A lost response or partial failure requires a read, never a repeated stop.
      const result = await query.refetch();
      if (!result.isSuccess) return;
      const remaining = result.data.jobs.filter(live);
      if (remaining.length) {
        const newServices = remaining.some(job => !ids.includes(job.id));
        setReplaced(newServices);
        setAttempted(newServices ? [] : [...new Set([...attempted, ...ids])]);
        return;
      }
      await onFinish(threadId, action, seq);
    } finally {
      setPending(false);
    }
  }
  if (changed || query.isError || !query.data || !current.length) {
    const message = changed ? "finishChanged" : query.isError ? "jobsError" : !query.data ? "jobsLoading" : "finishEmpty";
    return <MessageDialog open title={heading} description={t(message, { title })} pending={pending}
      closeLabel={t("finishBack")} onClose={onCancel}
      {...(!changed && query.isError && { primaryAction: { label: t("jobsReload"), onClick: () => void query.refetch() } })}
      {...(!changed && query.isSuccess && !current.length && {
        primaryAction: { label: heading, onClick: () => void onFinish(threadId, action, seq) },
      })} />;
  }
  const failures = new Set(current.filter(job => attempted.includes(job.id)).map(job => job.id));
  return <FinishJobsDialog open action={action} title={title} replaced={replaced} pending={pending} failures={failures}
    jobs={query.data.jobs.filter(job => live(job) || attempted.includes(job.id))}
    onCancel={onCancel} onConfirm={() => void confirm()} />;
}
