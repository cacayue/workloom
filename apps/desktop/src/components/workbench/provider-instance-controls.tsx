import { useProviderLogin } from "@/features/providers/api/login";
import { Input } from "@base-ui/react/input";
import type { ProviderDriverInfo } from "@workloom/contracts";
import { RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { Select } from "@/components/ui/select";
import type { ProviderInstanceFormItem } from "./settings-types";

export interface InstanceControls {
  drivers: readonly ProviderDriverInfo[];
  add: (driver: string, name: string) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  checked?: string;
  refresh: (id?: string) => void;
  feedback: Readonly<Record<string, "pending" | "failed" | "success">>;
}

export function AddInstance({ controls, instances }: { controls: InstanceControls; instances: readonly ProviderInstanceFormItem[] }) {
  const { t } = useTranslation("settings");
  const [driver, setDriver] = useState("");
  const [name, setName] = useState("");
  const options = controls.drivers.map(info => {
    const disabled = !info.supportsMultipleInstances && instances.some(item => item.driver === info.driverKind);
    return { value: info.driverKind, label: info.displayName, disabled,
      icon: <ProviderGlyph driver={info.driverKind} className="size-4" />,
      description: disabled ? t("instanceSingle") : undefined };
  });
  const active = options.find(item => item.value === driver && !item.disabled) ?? options.find(item => !item.disabled);
  return <form className="flex flex-wrap gap-2" onSubmit={event => {
    event.preventDefault();
    if (active && name.trim()) { controls.add(active.value, name.trim()); setName(""); }
  }}>
    <div className="min-w-32 flex-1"><Select aria-label={t("instanceDriver")} options={options} value={active?.value}
      onValueChange={setDriver} placeholder={t("instanceDriver")} /></div>
    <Input aria-label={t("instanceName")} placeholder={t("instanceName")} value={name} onValueChange={setName}
      className="h-[30px] min-w-32 flex-1 rounded-md border border-hairline bg-canvas px-2 text-xs text-primary" />
    <Button type="submit" variant="outline" disabled={!active || !name.trim()}>{t("instanceAdd")}</Button>
  </form>;
}

export function InstanceActions({ controls, instance }: { controls: InstanceControls; instance: ProviderInstanceFormItem }) {
  const { t } = useTranslation("settings");
  const [confirm, setConfirm] = useState(false);
  const { instanceId: id } = instance;
  const pending = controls.feedback[id] === "pending";
  const driver = controls.drivers.find(item => item.driverKind === instance.driver);
  const removable = !instance.reserved && !(driver?.hasDefaultInstance && id === driver.driverKind);
  return <>
    <Button size="iconSm" aria-label={t("instanceRefresh")} disabled={!instance.enabled || pending}
      onClick={() => controls.refresh(id)}><RefreshCw className={pending ? "motion-safe:animate-spin" : ""} /></Button>
    {removable && <>
      {confirm && <Button size="sm" onClick={() => setConfirm(false)}>{t("instanceCancel")}</Button>}
      <Button size={confirm ? "sm" : "iconSm"} aria-label={t(confirm ? "instanceConfirm" : "instanceRemove")}
        variant={confirm ? "danger" : "ghost"} onClick={() => confirm ? controls.remove(id) : setConfirm(true)}>
        {confirm ? t("instanceConfirm") : <Trash2 />}</Button>
    </>}
  </>;
}

export function LoginGuide({ controls, instance }: { controls: InstanceControls; instance: ProviderInstanceFormItem }) {
  const { t } = useTranslation("settings");
  const [copy, setCopy] = useState<"instanceCopy" | "instanceCopied" | "instanceCopyFail">("instanceCopy");
  const { instanceId: id } = instance;
  const feedback = controls.feedback[id];
  const guide = controls.drivers.find(item => item.driverKind === instance.driver)?.authGuidance;
  const command = guide?.cliCommand;
  if (!instance.enabled) return null;
  if (instance.auth?.status === "authenticated" && instance.status !== "error" && feedback !== "failed") {
    return feedback === "success" ? <output className="px-4 text-xs text-sage">{t("instanceSuccess")}</output> : null;
  }
  return <div className="space-y-2 px-4 py-2 text-xs">
    <div className="flex flex-wrap items-center gap-2">
      {instance.providerMessage && <span className="break-words">{instance.providerMessage}</span>}
      {instance.driver === "antigravity" && instance.status !== "pending" && <LoginActions key={id} id={id} refresh={controls.refresh} />}
      {command && <><code className="break-all rounded-md bg-subtle px-2 py-1">{command}</code>
        <Button size="sm" onClick={async () => {
          try { await navigator.clipboard.writeText(command); setCopy("instanceCopied"); }
          catch { setCopy("instanceCopyFail"); }
        }}>{t(copy)}</Button></>}
      {guide?.documentationUrl && <a className="underline" target="_blank" rel="noreferrer" href={guide.documentationUrl}>{t("instanceGuide")}</a>}
      <Button variant="outline" size="sm" disabled={!instance.enabled || feedback === "pending"}
        onClick={() => controls.refresh(id)}>{t(feedback === "pending" ? "instancePending" : "instanceRefresh")}</Button>
      {feedback === "failed" && <span role="alert" className="text-danger">{t("instanceFailed")}</span>}
      {feedback === "success" && <output className="text-sage">{t("instanceSuccess")}</output>}
    </div>
  </div>;
}

function LoginActions({ id, refresh }: { id: string; refresh: InstanceControls["refresh"] }) {
  const { t } = useTranslation("settings");
  const { state, send } = useProviderLogin(id, refresh);
  const [answer, setAnswer] = useState("");
  if (!state || ["authenticated", "cancelled", "failed"].includes(state.status)) return <>
    <Button size="sm" onClick={() => { setAnswer(""); void send("url"); }}>{t("loginUrl")}</Button>
    <Button size="sm" variant="outline" onClick={() => { setAnswer(""); void send("code"); }}>{t("loginCode")}</Button>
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
