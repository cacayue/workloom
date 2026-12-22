import { useEffect, useRef } from "react";
import type { AttachmentRef, ModelSelection, RuntimeMode, ServerProvider } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useUiStore } from "@/stores/ui-store";
import { draftTitle, type DraftSession } from "./draft-store";
import { useThreadSettings } from "./thread-settings";

export function useDraftLabel() {
  const { t } = useTranslation("workbench");
  return (draft: DraftSession | undefined) =>
    draft && /^\s*\/[^\s/]*$/.test(draft.prompt) ? t("untitled") : draftTitle(draft);
}

export function ProviderSetup({ instance, onConfigure }: { instance?: ServerProvider | undefined; onConfigure?: (() => void) | undefined }) {
  const { t } = useTranslation("workbench");
  const open = useUiStore(state => state.settingsOpen);
  const origin = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (open || !origin.current) return;
    const button = origin.current;
    origin.current = null;
    const frame = requestAnimationFrame(() => button.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return <Button size="sm" variant="outline" onClick={event => {
    if (onConfigure) return onConfigure();
    origin.current = event.currentTarget;
    useUiStore.getState().openSettings({ section: "providers" });
  }}>{instance?.enabled && !instance.installed ? t("inputLocate", { name: instance.displayName ?? instance.instanceId }) : t("inputProvider")}</Button>;
}

export function InputTarget({ directory, base }: {
  directory?: string | undefined; base?: string | null | undefined;
}) {
  const { t } = useTranslation("workbench");
  if (!directory && !base) return null;
  return <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-2 text-xs text-secondary">
    {directory && <span data-i18n-preserve title={directory} dir="rtl" className="min-w-0 flex-1 truncate text-left font-mono-code"><bdi>{directory}</bdi></span>}
    {base && <span className="break-all">{t("inputIsolate")}</span>}
  </div>;
}

const labels = { "read-only": "runtimeRead", "approval-required": "runtimeAsk", "auto-accept-edits": "runtimeEdit", auto: "runtimeAuto", "full-access": "runtimeFull" } as const;
export function FrozenTarget({ selection, mode, attachments }: {
  selection: ModelSelection | undefined;
  mode: RuntimeMode | undefined;
  attachments: readonly AttachmentRef[] | undefined;
}) {
  const { t } = useTranslation("workbench");
  return <div className="my-1 break-all text-primary">
    {selection && <span data-i18n-preserve>{selection.instanceId} / {selection.model}</span>}
    {mode && <span> · {t("inputRequest")} · {t(labels[mode])}</span>}
    {attachments?.map(file => <p key={file.id} data-i18n-preserve>{file.name} · {file.sizeBytes} B</p>)}
  </div>;
}

export function RequestedPolicy({ projectId, mode, previous, available }: {
  projectId: string | null | undefined; mode: RuntimeMode; previous?: RuntimeMode | undefined; available: boolean;
}) {
  const { t } = useTranslation("workbench");
  const settings = useThreadSettings();
  const override = projectId && settings?.projectOverrides[projectId]?.defaultRuntimeMode;
  const baseline = override || settings?.defaultRuntimeMode;
  return <div className="space-y-1 border-b border-hairline px-2 pb-2 text-xs text-secondary">
    {baseline && <p>{t(override ? "inputProjectDefault" : "inputDefault")} · {t(labels[baseline])}</p>}
    <p>{t("inputRequest")} · {t(labels[mode])}</p>
    {previous && <p>{t("inputPrevious")} · {t(labels[previous])}</p>}
    <p>{t(available ? "inputConfirm" : "inputNoModes")}</p>
  </div>;
}
