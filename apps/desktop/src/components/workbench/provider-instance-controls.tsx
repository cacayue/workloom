import { useProviderLogin } from "@/features/providers/api/login";
import { Input } from "@base-ui/react/input";
import type { ProviderDriverInfo } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DiagnosticError } from "./diagnostic-error";
import type { ProviderInstanceFormItem } from "./settings-types";

export interface InstanceControls {
  detectionFailureBanner?: boolean;
  drivers: readonly ProviderDriverInfo[];
  refresh: (id?: string) => void;
  feedback: Readonly<Record<string, "pending" | "failed" | "success">>;
}

export function LoginGuide({ controls, instance }: { controls: InstanceControls; instance: ProviderInstanceFormItem }) {
  const { t } = useTranslation("settings");
  const [copy, setCopy] = useState<"instanceCopy" | "instanceCopied" | "instanceCopyFail">("instanceCopy");
  const { instanceId: id } = instance;
  const feedback = controls.feedback[id];
  const ready = feedback === "success" && instance.status === "ready";
  const guide = controls.drivers.find(item => item.driverKind === instance.driver)?.authGuidance;
  const command = instance.auth?.status === "unauthenticated" ? guide?.cliCommand : undefined;
  if (!instance.enabled || (instance.status === "ready" && instance.auth?.status !== "unauthenticated" && !feedback)) return null;
  if (controls.detectionFailureBanner && feedback === "failed") return <Banner role="alert" tone="amber">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <p>{t("instanceDetectionNotUpdated", { name: instance.displayName })}</p>
      <Button variant="outline" size="xs" onClick={() => controls.refresh(id)}>{t("instanceRefresh")}</Button>
    </div>
  </Banner>;
  if (instance.status === "pending" || (instance.status === "warning" && instance.installed === false && !instance.providerMessage))
    return <output className="px-4">{t("instancePending")}</output>;
  return <div className="space-y-2 py-2 text-xs">
    <div className="flex flex-wrap items-center gap-2">
      {instance.auth?.status === "unauthenticated" ? <span>{t("notAuthenticated")}</span>
        : instance.status === "warning" && instance.auth?.status === "unknown" ? <span>{t("noDiscoveredModels")}</span>
        : instance.status === "warning" ? <DiagnosticError action="providerModels" error={instance.providerMessage} />
        : instance.status === "error" && <DiagnosticError action={instance.installed === false ? "providerLaunch" : "providerCheck"} error={instance.providerMessage} />}
      {instance.driver === "antigravity" && instance.auth?.status === "unauthenticated" && <LoginActions key={id} id={id} refresh={controls.refresh} />}
      {command && <><code className="break-all rounded-md bg-subtle px-2 py-1">{command}</code>
        <Button size="sm" onClick={async () => {
          try { await navigator.clipboard.writeText(command); setCopy("instanceCopied"); }
          catch { setCopy("instanceCopyFail"); }
        }}>{t(copy)}</Button></>}
      {instance.auth?.status === "unauthenticated" && guide?.documentationUrl && <a className="underline" target="_blank" rel="noreferrer" href={guide.documentationUrl}>{t("instanceGuide")}</a>}
      <Button variant="outline" size="sm" disabled={!instance.enabled || feedback === "pending"}
        onClick={() => controls.refresh(id)}>{t(feedback === "pending" ? "instancePending" : "instanceRefresh")}</Button>
      {feedback === "failed" && <span role="alert" className="text-danger">{t("instanceFailed")}</span>}
      {ready && <output className="text-sage">{t("instanceSuccess")}</output>}
    </div>
  </div>;
}

function LoginActions({ id, refresh }: { id: string; refresh: InstanceControls["refresh"] }) {
  const { t } = useTranslation("settings");
  const { state, send } = useProviderLogin(id, refresh);
  const [answer, setAnswer] = useState("");
  if (!state || ["authenticated", "cancelled", "failed"].includes(state.status)) return <>
    <Button size="sm" onClick={() => { setAnswer(""); void send("url"); }}>{t("loginUrl")}</Button>
    {state?.status === "failed" && <span role="alert">{t("loginFailed")}</span>}
  </>;
  return <>
    <output>{t(state.status === "checking" ? "loginChecking" : "loginWaiting")}</output>
    {state.url && <>
      <a className="underline" target="_blank" rel="noreferrer" href={state.url}>{t("loginOpen")}</a>
      <Input type="password" autoComplete="off" aria-label={t("loginAnswer")} placeholder={t("loginAnswer")}
        value={answer} onChange={e => setAnswer(e.target.value)} />
      <Button size="sm" disabled={!answer} onClick={() => { void send("submit", answer); setAnswer(""); }}>{t("loginSubmit")}</Button>
    </>}
    <Button variant="outline" size="sm" onClick={() => { setAnswer(""); void send("cancel"); }}>{t("loginCancel")}</Button>
  </>;
}
