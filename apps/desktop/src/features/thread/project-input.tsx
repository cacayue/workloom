import { useEffect, useRef } from "react";
import { DEFAULT_THREAD_TITLE, type AttachmentRef, type ModelSelection, type RuntimeMode, type ServerProvider } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useUiStore } from "@/stores/ui-store";
import { reviewDraftLabel } from "./composer-review";
import { draftTitle, type DraftSession } from "./draft-store";

export function useDraftLabel() {
  const { t } = useTranslation("workbench");
  const formatMore = (name: string, count: number) => t("draftTitleMoreRefs", { name, count });
  return (draft: DraftSession | undefined) => {
    if (!draft) return t("untitled");
    const rawPrompt = draft.pending ? draft.pending.prompt : draft.prompt;
    if (/^\s*\/[^\s/]*$/.test(rawPrompt)) return t("untitled");
    const refined = reviewDraftLabel(draft, formatMore);
    if (refined) return refined;
    const fallback = draftTitle(draft);
    return fallback === DEFAULT_THREAD_TITLE ? t("untitled") : fallback;
  };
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
  }}>{instance?.enabled && !instance.installed
    ? t(instance.status === "error" ? "inputCliFailed" : "inputLocate", { name: instance.displayName ?? instance.instanceId })
    : t("inputProvider")}</Button>;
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
