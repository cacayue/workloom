import { Banner } from "@/components/ui/banner";
import { createPortal } from "react-dom";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Clock3 } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";

type Action = () => Promise<boolean>;

export function PendingOutcome({ requested, dismiss, first, target, focus, children, check, continueOriginal, legacy, folderLost, queuePaused = true, resumeQueue = false, initialOpen = true }: {
  requested?: boolean;
  dismiss?: () => void;
  first: boolean;
  target: HTMLElement | null;
  focus: HTMLElement | null;
  children?: ReactNode;
  check: Action;
  continueOriginal?: Action | undefined;
  legacy: boolean;
  folderLost?: boolean;
  queuePaused?: boolean;
  resumeQueue?: boolean;
  initialOpen?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const risk = first ? t("inputFrozen") : resumeQueue ? t("queueReplayRisk")
    : t(queuePaused ? "resumeRisk" : "resumeTurnRisk");
  return <OutcomeDialog {...(requested && { requested, dismiss })} target={target} focus={focus} initialOpen={initialOpen} check={check}
    label={t(first ? "deliveryClock" : "resumeClock")}
    title={t(first ? "deliveryUnknown" : resumeQueue ? "queueOutcomeUnknown" : "resumeUnknown")}
    description={t(first && folderLost ? "deliveryFolderLost" : legacy ? "outcomeLegacy" : "outcomeReadOnly")}
    acceptedTitle={t(first ? "deliveryAcceptedTitle" : "resumeAccepted")}
    acceptedDescription={t(!first && !resumeQueue && queuePaused ? "resumeWaiting" : "resumeReceiptOnly")}
    replay={continueOriginal && { run: continueOriginal, risk,
      label: t(first ? "inputReplay" : resumeQueue ? "resumeQueue" : "outcomeContinue"),
      title: t(first ? "inputReplay" : resumeQueue ? "resumeQueue" : "outcomeConfirmTitle"),
      confirm: t(first ? "inputReplay" : "outcomeConfirm") }}>{children}</OutcomeDialog>;
}

export function OutcomeDialog({ target, focus, initialOpen, check, label, title, description, children,
  replay, disabled, requested, dismiss, acceptedTitle, acceptedDescription }: {
  target?: HTMLElement | null; focus?: HTMLElement | null; initialOpen: boolean;
  check: () => unknown; label: string; title: string; description: string; children?: ReactNode;
  replay?: { run: () => unknown; risk: string; label: string; title: string; confirm: string } | undefined;
  disabled?: boolean | undefined; requested?: boolean; dismiss?: () => void;
  acceptedTitle?: string; acceptedDescription?: string;
}) {
  const { t } = useTranslation("workbench");
  const [visible, show] = useState(initialOpen);
  const [confirm, ask] = useState(false);
  const [phase, set] = useState<"unknown" | "reading" | "writing" | "checked" | "failed" | "done">("unknown");
  const busy = phase === "reading" || phase === "writing";
  const trigger = useRef<HTMLButtonElement>(null);

  const closeButton = useRef<HTMLButtonElement>(null);
  async function resolve(write: boolean) {
    const action = write ? replay?.run : check;
    if (!action || busy || phase === "done") return;
    set(write ? "writing" : "reading");
    try {
      const result = await action();
      set(acceptedTitle && result === true ? "done" : "checked");
    } catch {
      set(write ? "checked" : "failed");
    } finally {
      ask(false);
    }
  }
  const done = phase === "done";
  const confirming = confirm && replay;
  function close() {
    if (busy) return;
    ask(false);
    show(false);
    if (requested) dismiss?.();
  }
  const clock = (
      <Tooltip content={title} side="bottom">
        <Button ref={trigger} size="sm" className="h-7 gap-1.5 px-1.5 text-secondary" aria-label={requested === undefined ? label : title}
          aria-haspopup="dialog" onClick={() => show(true)}>
          <Clock3 aria-hidden="true" className="size-4 text-amber" />
          <span className="hidden @[520px]/thread-header:inline">{label}</span>
        </Button>
      </Tooltip>
  );
  return <>
    {!done && (target === undefined ? clock : target && createPortal(clock, target))}
    <Dialog chrome="action" initialFocus={closeButton} open={visible || !!requested}
      title={done && acceptedTitle ? acceptedTitle : confirming ? confirming.title : title}
      description={done && acceptedDescription ? acceptedDescription : confirming ? confirming.risk : description}
      finalFocus={() => trigger.current ?? focus ?? null} dismissDisabled={busy} onOpenChange={next => { if (!next) close(); }}>
      {!confirming && !done && children}
      {phase === "failed" && !confirming && <output>{t("outcomeCheckFailed")}</output>}
      {!confirming && phase === "checked" && <output className="block text-sm text-secondary">{t(requested === undefined ? "outcomeNoUpdate" : "stillPending")}</output>}
      <footer className="flex flex-wrap justify-end gap-2">
        <Button ref={closeButton} disabled={busy} onClick={() => confirming ? ask(false) : close()}>{confirming ? t("outcomeBack") : t("outcomeClose")}</Button>
        {!done && !confirming && replay && <Button variant="outline" disabled={busy} onClick={() => ask(true)}>{replay.label}</Button>}
        {!done && <Button key={confirming ? "write" : "read"} variant="ink" disabled={busy || (!confirming && disabled)} onClick={() => void resolve(!!confirming)}>
          {confirming ? confirming.confirm : busy ? t("outcomeChecking") : t("outcomeCheck")}
        </Button>}
      </footer>
    </Dialog>
  </>;
}


export function PersistentFeedback({ title, children, retry, retryLabel, disabled }: {
  title: string; children?: ReactNode; retry: () => void; retryLabel: string; disabled?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const [folded, fold] = useState(false);
  return <Banner tone="amber">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span>{title}</span>
      <div className="flex flex-wrap gap-1">
        {!folded && <Button variant="outline" disabled={disabled} onClick={retry}>{retryLabel}</Button>}
        <Button aria-expanded={!folded} onClick={() => fold(!folded)}>{t(folded ? "feedbackExpand" : "feedbackFold")}</Button>
      </div>
    </div>
    {!folded && children}
  </Banner>;
}
