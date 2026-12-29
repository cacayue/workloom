import { formatApiFailure } from "@/features/thread/thread-failure";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { readDiagnosticError } from "@/api/error-message";
import { Button } from "../ui/button";

export function DiagnosticError({ error, action }: { error: unknown; action: "host" | "providers" | "threads" | "settle" | "unsettle" | "archive" | "restore" | "delete" | "reconnect" | "providerList" | "providerRefresh" | "providerCheck" | "providerLaunch" | "providerModels" }) {
  const { t } = useTranslation("errors");
  const [copy, setCopy] = useState<{ text: string; status: "copied" | "copyFailed" }>();
  const { code, raw } = readDiagnosticError(error);
  const internal = code === "Server:InternalError";
  const key = internal && (action === "host" || action === "providers" || action === "reconnect" || action === "providerList" || action === "providerRefresh")
    ? (`${action}Internal` as const)
    : action;
  return <><span>{code && !internal && error instanceof Error ? formatApiFailure(error, t) : t(key)}</span>
    {raw && <details><summary>{t("details")}</summary><pre className="whitespace-pre-wrap break-words">{raw}</pre>
      <Button size="xs" onClick={async () => {
        try { await navigator.clipboard.writeText(raw); setCopy({ text: raw, status: "copied" }); }
        catch { setCopy({ text: raw, status: "copyFailed" }); }
      }}>{t("copy")}</Button>
      <output>{copy?.text === raw ? t(copy.status) : null}</output>
    </details>}</>;
}
