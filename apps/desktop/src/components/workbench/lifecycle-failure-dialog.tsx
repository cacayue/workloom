import { ApiClientError } from "@/api/orpc-client";
import { formatPreflightError } from "@/features/thread/thread-failure";
import { useTranslation } from "react-i18next";
import { RUNTIME_ERROR_CODES } from "@workloom/contracts";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { readDiagnosticError } from "@/api/error-message";
import { FinishJobs } from "./finish-jobs";
import type { ThreadLifecycleError } from "@/features/thread/thread-index";

interface Props {
  title: string;
  failure: ThreadLifecycleError;
  onClose: () => void;
  onFinish: (id: string, action: "archive" | "settle", seq: number) => Promise<unknown>;
  onRefresh: () => void;
}

export function LifecycleFailureDialog({ title, failure, onClose, onFinish, onRefresh }: Props) {
  const { t } = useTranslation("errors");
  const { t: workbench } = useTranslation("workbench");
  const { action, beforeWrite, error } = failure;
  const { code, details } = readDiagnosticError(error);
  if (!beforeWrite && (action === "settle" || action === "archive") &&
    code === RUNTIME_ERROR_CODES.WorkspaceBusy && failure.throughSeq !== undefined) {
    return <FinishJobs key={failure.threadId} threadId={failure.threadId} title={title} action={action}
      seq={failure.throughSeq} onCancel={onClose} onFinish={onFinish} />;
  }
  if (beforeWrite || action !== "archive") {
    return <MessageDialog open title={t(action)} description={workbench(beforeWrite ? "threadNotSent" : "threadRejected", { title })}
      onClose={onClose} closeLabel={workbench("outcomeClose")} />;
  }
  if (code === RUNTIME_ERROR_CODES.ThreadBusyCannotArchive) {
    return <MessageDialog open title={t("archiveTarget", { title })} onClose={onClose}
      description={t("archiveRunning")} closeLabel={t("dialogClose")} />;
  }
  if (error instanceof ApiClientError && code === RUNTIME_ERROR_CODES.ThreadLifecycleConflict) {
    return <MessageDialog open title={t("archiveTarget", { title })} description={t("archive")}
      closeLabel={t("dialogClose")} onClose={onClose} />;
  }
  if (error instanceof ApiClientError && code && [RUNTIME_ERROR_CODES.ThreadNotFound,
    RUNTIME_ERROR_CODES.ThreadReadOnly, RUNTIME_ERROR_CODES.ThreadArchived, RUNTIME_ERROR_CODES.PolicyNotAllowed,
    RUNTIME_ERROR_CODES.ProjectArchived].some(known => known === code)) {
    return <MessageDialog open title={t("archiveTarget", { title })}
      description={formatPreflightError(error.errorInfo, t) ?? t("archive")}
      closeLabel={t("dialogClose")} onClose={onClose} />;
  }
  return <MessageDialog open {...(details && { details })} title={t("archiveUnknown", { title })} description={t("archiveCheck")}
    closeLabel={t("dialogClose")} onClose={onClose}
    primaryAction={{ label: t("refreshList"), onClick: onRefresh }} />;
}
