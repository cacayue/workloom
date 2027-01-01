import { DiagnosticAction } from "@/components/ui/action-dialogs";
import { diagnosticText } from "@/api/error-message";
import { useTranslation } from "react-i18next";
import { formatThreadFailure, type ThreadFailure } from "./thread-failure";

export function ThreadFailureMessage({ failure }: { failure: ThreadFailure }) {
  const { t } = useTranslation("errors");
  const details = diagnosticText(failure.code);
  return <span>{formatThreadFailure(failure, t)}{details && <DiagnosticAction text={details} />}</span>;
}
