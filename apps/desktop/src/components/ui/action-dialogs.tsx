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
  details?: string;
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

function Diagnostics({ text }: { text: string }) {
  const { t } = useTranslation("errors");
  const [result, setResult] = useState<"copied" | "copyFailed">();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("copyFailed");
    }
  }
  return <div className="mr-auto min-w-0">
    <Button onClick={copy} className="h-9 px-0"><Copy />{t(result === "copied" ? "copied" : "copyDiagnostic")}</Button>
    <output className="sr-only">{result && t(result)}</output>
    {result === "copyFailed" && <><p className="text-xs">{t(result)}</p><pre className="max-h-32 select-all overflow-auto whitespace-pre-wrap text-xs">{text}</pre></>}
  </div>;
}

function ActionDialog({ pending = false, error, primaryAction, onClose, closeLabel, details,
  danger = false, emphasizeCancel = false, ...dialog }: MessageProps & { danger?: boolean; emphasizeCancel?: boolean }) {
  const safe = useRef<HTMLButtonElement>(null);
  return <Dialog {...dialog} chrome="action" dismissDisabled={pending} initialFocus={safe}
    onOpenChange={open => { if (!open) onClose(); }}>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <footer className="flex flex-wrap items-center justify-end gap-3">
      {details && <Diagnostics key={details} text={details} />}
      <div className="flex flex-wrap justify-end gap-3">
        <Button ref={safe} className={emphasizeCancel ? "order-last h-9 text-sm" : "h-9 text-sm"} variant={primaryAction && !emphasizeCancel ? "ghost" : "ink"}
          disabled={pending} onClick={onClose}>{closeLabel}</Button>
        {primaryAction && <Button variant={danger ? "danger" : emphasizeCancel ? "ghost" : "ink"}
          className="h-9 text-sm" disabled={pending || primaryAction.disabled} aria-busy={pending} onClick={primaryAction.onClick}>{primaryAction.label}</Button>}
      </div>
    </footer>
  </Dialog>;
}

export function MessageDialog(props: MessageProps) {
  return <ActionDialog {...props} />;
}

export function ConfirmDialog({ intent, emphasizeCancel, onCancel, onConfirm, confirmDisabled = false, cancelLabel, confirmLabel, ...props }: ConfirmProps) {
  return <ActionDialog {...props} danger={intent === "danger"} emphasizeCancel={intent !== "danger" && !!emphasizeCancel}
    closeLabel={cancelLabel} onClose={onCancel} primaryAction={{ label: confirmLabel, onClick: onConfirm, disabled: confirmDisabled }} />;
}
