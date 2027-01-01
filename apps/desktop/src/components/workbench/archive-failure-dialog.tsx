import { ApiClientError } from "@/api/orpc-client";
import { formatPreflightError } from "@/features/thread/thread-failure";
import { useTranslation } from "react-i18next";
import { RUNTIME_ERROR_CODES } from "@workloom/contracts";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { readDiagnosticError } from "@/api/error-message";

interface Props {
  title: string;
  error: unknown;
  onClose: () => void;
  onJobs: () => void;
  onRefresh: () => void;
}

export function ArchiveFailureDialog({ title, error, onClose, onJobs, onRefresh }: Props) {
  const { t } = useTranslation("errors");
  const { code, details } = readDiagnosticError(error);
  const jobs = code === RUNTIME_ERROR_CODES.WorkspaceBusy;
  const running = code === RUNTIME_ERROR_CODES.ThreadBusyCannotArchive;
  if (jobs || running) {
    return <MessageDialog open title={t("archiveTarget", { title })} onClose={onClose}
      description={t(jobs ? "archiveJobs" : "archiveRunning")}
      closeLabel={t(jobs ? "dialogCancel" : "dialogClose")}
      {...(jobs && { primaryAction: { label: t("viewJobs"), onClick: onJobs } })} />;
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
