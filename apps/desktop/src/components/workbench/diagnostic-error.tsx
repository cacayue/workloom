import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "../ui/button";

export function DiagnosticError({ error, action }: { error: unknown; action: "host" | "providers" | "threads" | "settle" | "unsettle" }) {
  const { t } = useTranslation("errors");
  const [copy, setCopy] = useState<{ text: string; status: "copied" | "copyFailed" }>();
  const info = error instanceof ApiClientError ? error.errorInfo : undefined;
  const raw = info ? [info.code, info.message].filter(Boolean).join("\n") : error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const internal = info?.code === "Server:InternalError";
  return <><span>{t(internal && action === "host" ? "hostInternal" : internal && action === "providers" ? "providersInternal" : action)}</span>
    {raw && <details><summary>{t("details")}</summary><pre className="whitespace-pre-wrap break-words">{raw}</pre>
      <Button size="xs" onClick={async () => {
        try { await navigator.clipboard.writeText(raw); setCopy({ text: raw, status: "copied" }); }
        catch { setCopy({ text: raw, status: "copyFailed" }); }
      }}>{t("copy")}</Button>
      <output>{copy?.text === raw ? t(copy.status) : null}</output>
    </details>}</>;
}
