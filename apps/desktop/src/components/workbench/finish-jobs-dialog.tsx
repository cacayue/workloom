import type { BackgroundJob } from "@workloom/contracts";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useJobStatusLabels } from "./job-status-labels";

interface Props {
  open: boolean;
  action: "archive" | "settle";
  title: string;
  jobs: readonly BackgroundJob[];
  pending: boolean;
  replaced?: boolean;
  failures: ReadonlySet<string>;
  onCancel: () => void;
  onConfirm: () => void;
}

export function FinishJobsDialog({ open, action, title, jobs, pending, replaced, failures, onCancel, onConfirm }: Props) {
  const { t } = useTranslation("workbench");
  const labels = useJobStatusLabels();
  const cancel = useRef<HTMLButtonElement>(null);
  const archive = action === "archive";
  const retry = failures.size > 0;
  useEffect(() => {
    if (open && (retry || replaced) && !pending) cancel.current?.focus();
  }, [open, retry, replaced, pending]);
  return <Dialog open={open} chrome="action" initialFocus={cancel} dismissDisabled={pending}
    onOpenChange={next => { if (!next) onCancel(); }} title={t(archive ? "finishArchive" : "finishSettle")}
    description={t(pending || retry ? "finishProgress" : replaced ? "finishReplaced" : "finishServices", { title })}>
    <ul className="max-h-[32dvh] space-y-2 overflow-y-auto text-sm">
      {jobs.map(job => <li key={job.id} className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 font-medium">{job.name}</span>
        <span className={failures.has(job.id) ? "shrink-0 text-danger" : "shrink-0 text-secondary"}>
          {failures.has(job.id) ? t("finishStopFailed") : labels[job.status]}
        </span>
      </li>)}
    </ul>
    <output className="block text-sm leading-relaxed text-secondary">
      {t(pending ? "finishPending" : retry ? "finishRetry" : archive ? "finishStopArchive" : "finishStopSettle")}
    </output>
    <footer className="flex justify-end gap-3">
      <Button ref={cancel} variant="ghost" className="h-9 text-sm" disabled={pending} onClick={onCancel}>
        {t(retry ? "finishBack" : "jobsCancel")}
      </Button>
      <Button variant="ink" className="h-9 text-sm" disabled={pending} aria-busy={pending} onClick={onConfirm}>
        {t(retry ? "jobsRetry" : "finishClose")}
      </Button>
    </footer>
  </Dialog>;
}
