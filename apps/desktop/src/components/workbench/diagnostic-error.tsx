import { formatApiFailure } from "@/features/thread/thread-failure";
import { useTranslation } from "react-i18next";
import { DiagnosticAction } from "@/components/ui/action-dialogs";
import { readDiagnosticError } from "@/api/error-message";

export function DiagnosticError({ error, action }: { error: unknown; action: "host" | "providers" | "threads" | "settle" | "unsettle" | "archive" | "restore" | "delete" | "reconnect" | "providerList" | "providerRefresh" | "providerCheck" | "providerLaunch" | "providerModels" }) {
  const { t } = useTranslation("errors");
  const { code, details } = readDiagnosticError(error);
  const diagnostic = details ?? (!code && error instanceof Error && (action === "threads" || action === "reconnect")
    ? "SSE · " + action : undefined);
  const internal = code === "Server:InternalError";
  const key = internal && (action === "host" || action === "providers" || action === "reconnect" || action === "providerList" || action === "providerRefresh")
    ? (`${action}Internal` as const)
    : action;
  return <span>{code && !internal && error instanceof Error ? formatApiFailure(error, t) : t(key)}{diagnostic && <DiagnosticAction text={diagnostic} />}</span>;
}
