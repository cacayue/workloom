import { useCopiedValue } from "@/lib/use-copied-value";
import { Copy } from "lucide-react";
import { useRef, useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./button";
import { Dialog } from "./dialog";

interface Shared {
  open: boolean;
  title: string;
  description: string;
  pending?: boolean;
  error?: string;
  finalFocus?: NonNullable<ComponentProps<typeof Dialog>["finalFocus"]>;
}

interface Action {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

interface MessageProps extends Shared {
  closeLabel: string;
  onClose: () => void;
  primaryAction?: Action;
  /** Public fields only, never an exception or response body. */
  details?: string;
  writeDiagnostic?: (text: string) => Promise<void>;
  startInDetails?: boolean;
}

interface ConfirmProps extends Shared {
  cancelLabel: string;
  confirmLabel: string;
  confirmDisabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  intent?: "danger" | "normal";
  emphasizeCancel?: boolean;
}

function ActionDialog({ pending = false, error, primaryAction, onClose, closeLabel, details, writeDiagnostic, startInDetails,
  danger = false, emphasizeCancel = false, ...dialog }: MessageProps & { danger?: boolean; emphasizeCancel?: boolean }) {
  const safe = useRef<HTMLButtonElement>(null);
  const { t } = useTranslation("errors");
  const [view, setView] = useState(!!startInDetails);
  const [manual, setManual] = useState(false);
  const [previous, setPrevious] = useState(details);
  if (previous !== details || (!dialog.open && (manual || view !== !!startInDetails))) {
    setPrevious(details);
    setManual(false);
    setView(!!startInDetails);
  }
  const detail = view && details;
  const { copied, copy } = useCopiedValue(detail || false, "manual");
  function switchPage(show: boolean) {
    setManual(false);
    setView(show);
    requestAnimationFrame(() => safe.current?.focus());
  }
  return <Dialog {...dialog} title={detail ? t("details") : dialog.title}
    description={detail ? t("diagnosticScope") : dialog.description} chrome="action" dismissDisabled={pending} initialFocus={safe}
    onOpenChange={open => { if (!open) onClose(); }}>
    {detail ? <>
      <pre className="max-h-60 select-text overflow-auto whitespace-pre-wrap rounded-md bg-subtle p-3 text-xs [overflow-wrap:anywhere]">{detail}</pre>
      {manual && <p role="alert" className="text-sm text-amber">{t("copyFailed")}</p>}
      <footer className="flex flex-wrap justify-end gap-2">
        <Button ref={safe} onClick={onClose} disabled={pending}>{t("dialogClose")}</Button>
        <Button onClick={async () => {
          const ok = await copy(detail, writeDiagnostic && (() => writeDiagnostic(detail)));
          if (ok !== undefined) setManual(!ok);
        }}><Copy />{t(copied === detail ? "copied" : "copyDiagnostic")}</Button>
        {!startInDetails && <Button variant="ink" onClick={() => switchPage(false)}>{t("diagnosticBack")}</Button>}
      </footer>
    </> : <>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <footer className="flex flex-wrap items-center justify-end gap-3">
      {details && <Button disabled={pending} className="mr-auto" onClick={() => switchPage(true)}>{t("viewDiagnostic")}</Button>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button ref={safe} className={emphasizeCancel ? "order-last h-9 text-sm" : "h-9 text-sm"} variant={primaryAction && !emphasizeCancel ? "ghost" : "ink"}
          disabled={pending} onClick={onClose}>{closeLabel}</Button>
        {primaryAction && <Button variant={danger ? "danger" : emphasizeCancel ? "ghost" : "ink"}
          className="h-9 text-sm" disabled={pending || primaryAction.disabled} aria-busy={pending} onClick={primaryAction.onClick}>{primaryAction.label}</Button>}
      </div>
    </footer>
    </>}
  </Dialog>;
}

export function MessageDialog(props: MessageProps) {
  return <ActionDialog {...props} />;
}

export function ConfirmDialog({ intent, emphasizeCancel, onCancel, onConfirm, confirmDisabled = false, cancelLabel, confirmLabel, ...props }: ConfirmProps) {
  return <ActionDialog {...props} danger={intent === "danger"} emphasizeCancel={intent !== "danger" && !!emphasizeCancel}
    closeLabel={cancelLabel} onClose={onCancel} primaryAction={{ label: confirmLabel, onClick: onConfirm, disabled: confirmDisabled }} />;
}

export function DiagnosticAction({ text }: { text: string }) {
  const { t } = useTranslation("errors");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <Button ref={trigger} size="xs" onClick={() => setOpen(true)}>{t("viewDiagnostic")}</Button>
    <MessageDialog open={open} finalFocus={() => trigger.current} startInDetails details={text} title={t("details")} description={t("diagnosticScope")}
      closeLabel={t("dialogClose")} onClose={() => setOpen(false)} />
  </>;
}
