import { MessageDialog } from "@/components/ui/action-dialogs";
import { MaterialPortal } from "@/components/ui/material-portal";
import { Popover } from "@base-ui/react/popover";
import { Pencil, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";

type RewindTarget =
  | { readonly kind: "unsent" }
  | { readonly kind: "executed"; readonly count: number; readonly files: readonly string[]; readonly conflict?: string };

export interface RewindBlockerInfo {
  readonly kind: "sending" | "unknown" | "retry";
  readonly reason: string;
  readonly onLocate?: (() => void) | undefined;
  readonly locateLabel?: string | undefined;
}

interface Props {
  editLabel?: string | undefined;
  target: RewindTarget;
  prompt: string;
  hasDraft: boolean;
  pending: boolean;
  error?: string;
  outcomeUnknown?: boolean;
  blocker?: RewindBlockerInfo | undefined;
  confirmDisabled?: boolean;
  retryPreview?: boolean;
  onDismissError?: () => void;
  onPreview?: () => void;
  onConfirm: (restoreFiles: boolean) => void | Promise<boolean | void>;
}

function BlockedButton({
  blocker,
  openOnClick,
  onLocate,
  onActivate,
  buttonProps,
}: {
  blocker: RewindBlockerInfo;
  openOnClick: boolean;
  onLocate?: (() => void) | undefined;
  onActivate?: (() => void) | undefined;
  buttonProps: ComponentProps<typeof Button>;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedAtRef = useRef(0);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const reasonId = useId();

  function cancelClose() {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }
  function openHint() {
    cancelClose();
    if (!open) openedAtRef.current = Date.now();
    setOpen(true);
  }
  function scheduleClose() {
    cancelClose();
    timer.current = setTimeout(() => {
      const active = document.activeElement;
      if (popupRef.current?.contains(active) || triggerRef.current?.contains(active)) return;
      setOpen(false);
    }, 180);
  }
  useEffect(() => () => cancelClose(), []);

  return (
    <Popover.Root open={open} modal={false} onOpenChange={(next, details) => {
      if (!next && (details.reason === "outside-press" || details.reason === "escape-key")) {
        cancelClose();
        setOpen(false);
      }
    }}>
      <Popover.Trigger
        ref={triggerRef}
        render={
          <Button
            {...buttonProps}
            aria-disabled={true}
            aria-describedby={reasonId}
            onPointerEnter={openHint}
            onPointerLeave={scheduleClose}
            onFocus={openHint}
            onBlur={scheduleClose}
            onClick={() => {
              cancelClose();
              if (openOnClick) {
                if (open && Date.now() - openedAtRef.current > 400) setOpen(false);
                else {
                  openedAtRef.current = Date.now();
                  setOpen(true);
                }
              } else {
                setOpen(false);
              }
              onActivate?.();
            }}
          />
        }
      />
      <MaterialPortal as={Popover.Portal}>
        <Popover.Positioner side="top" align="end" sideOffset={6} collisionPadding={8} className="z-50">
          <Popover.Popup
            ref={popupRef}
            initialFocus={false}
            finalFocus={false}
            onPointerEnter={cancelClose}
            onPointerLeave={scheduleClose}
            onFocus={cancelClose}
            onBlur={scheduleClose}
            className={popoverSurfaceClass("max-w-[min(280px,calc(100vw-24px))] space-y-2 p-2.5 text-xs text-primary")}
          >
            <p id={reasonId} className="leading-relaxed">{blocker.reason}</p>
            {blocker.onLocate && blocker.locateLabel && (
              <Button size="xs" variant="outline" onClick={() => {
                cancelClose();
                setOpen(false);
                (onLocate ?? blocker.onLocate)?.();
              }}>
                {blocker.locateLabel}
              </Button>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </MaterialPortal>
    </Popover.Root>
  );
}

export function RewindAction({ editLabel, target, prompt, hasDraft, pending, error, outcomeUnknown, blocker, onPreview, retryPreview, onDismissError, confirmDisabled, onConfirm }: Props) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const [restore, setRestore] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const suppressFinalFocus = useRef(false);
  const executed = target.kind === "executed";
  const canRestore = executed && target.files.length > 0 && !target.conflict;

  function handleTriggerClick() {
    if (pending) return;
    if (!executed) {
      if (!blocker) onConfirm(false);
      return;
    }
    onPreview?.();
    setRestore(false);
    setOpen(true);
  }

  function locateFromDialog() {
    suppressFinalFocus.current = true;
    setOpen(false);
    requestAnimationFrame(() => blocker?.onLocate?.());
  }

  const effectiveEditLabel = editLabel ? (pending ? t("rewindPending") : editLabel) : undefined;
  const triggerLabel = effectiveEditLabel ? <Pencil aria-hidden /> : <><Undo2 aria-hidden />{t(pending ? "rewindPending" : "rewindAction")}</>;
  const triggerProps = effectiveEditLabel
    ? { size: "iconSm" as const, title: effectiveEditLabel, "aria-label": effectiveEditLabel }
    : { size: "sm" as const };
  const confirmBlocked = pending || !!blocker || !!confirmDisabled || (restore && !canRestore);
  const confirmLabel = t(pending ? "rewindPending" : "rewindConfirm");

  return <>
    {blocker && !pending ? (
      <BlockedButton
        blocker={blocker}
        openOnClick={!executed}
        onActivate={executed ? handleTriggerClick : undefined}
        buttonProps={{ ...triggerProps, className: "opacity-60", children: triggerLabel }}
      />
    ) : (
      <Button {...triggerProps} disabled={pending || (!executed && confirmDisabled)} onClick={handleTriggerClick}>
        {triggerLabel}
      </Button>
    )}
    {!executed && !outcomeUnknown && error && <MessageDialog open title={t("rewindAction")} description={error}
      closeLabel={t("outcomeClose")} onClose={() => onDismissError?.()} />}
    {executed && <Dialog open={open} onOpenChange={setOpen} dismissDisabled={pending}
      initialFocus={cancel}
      finalFocus={() => {
        const suppress = suppressFinalFocus.current;
        suppressFinalFocus.current = false;
        return !suppress;
      }}
      title={t("rewindTitle")} closeLabel={t("rewindClose")}
      description={t(hasDraft ? "rewindScopeWithDraft" : "rewindScope", { count: target.count })}>
      <blockquote className="max-h-24 overflow-auto whitespace-pre-wrap rounded-md bg-hover p-3 text-sm [overflow-wrap:anywhere]">{prompt}</blockquote>
      <fieldset disabled={pending} className="space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="rewind" checked={!restore} onChange={() => setRestore(false)} />
          {t("rewindKeep")}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="rewind" disabled={!canRestore} checked={restore} onChange={() => setRestore(true)} />
          {t("rewindFiles")}
        </label>
        {!canRestore && (!confirmDisabled || !error) && <p className="text-xs text-secondary">{target.conflict || t("rewindMissing")}</p>}
        {restore && canRestore && <ul className="max-h-32 overflow-auto rounded-md bg-hover p-2 font-mono text-xs">
          {target.files.map(file => <li key={file} className="[overflow-wrap:anywhere]">{file}</li>)}
        </ul>}
      </fieldset>
      {blocker && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-danger">
          <span>{blocker.reason}</span>
          {blocker.onLocate && blocker.locateLabel && (
            <Button size="xs" variant="outline" onClick={locateFromDialog}>{blocker.locateLabel}</Button>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <footer className="flex justify-end gap-2">
        <Button ref={cancel} disabled={pending} onClick={() => setOpen(false)}>{t("rewindCancel")}</Button>
        {retryPreview ? <Button variant="ink" onClick={onPreview}>{t("attRetry")}</Button> : blocker && !pending ? (
          <BlockedButton
            blocker={blocker}
            openOnClick
            onLocate={locateFromDialog}
            buttonProps={{
              variant: "danger",
              disabled: restore && !canRestore,
              className: "cursor-not-allowed opacity-50",
              children: confirmLabel,
            }}
          />
        ) : (
          <Button
            variant="danger"
            disabled={confirmBlocked}
            onClick={() => {
              if (confirmBlocked) return;
              const result = onConfirm(restore);
              if (result && typeof result.then === "function") {
                void result.then(close => { if (close) setOpen(false); });
              }
            }}
          >
            {confirmLabel}
          </Button>
        )}
      </footer>
    </Dialog>}
  </>;
}
