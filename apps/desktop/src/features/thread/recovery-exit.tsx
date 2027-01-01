import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { composerChips } from "./composer-ergonomics";
import { useDraftSaveError } from "./draft-persistence";
import { exchangeDraft, type DraftContent } from "./send-draft";
import { FrozenTarget } from "./project-input";
import { pruneLegacyFrozenCommand } from "./legacy-draft-migration";
import { discardPendingRetry, updateThreadInput, useDraftStore, withoutCommand } from "./draft-store";
import {
  clearRewindNotice,
  onRewindDraftRecovered,
  openSavedDrafts,
  useDraftsReveal,
  useRewindNotice,
} from "./rewind-notice";

export function DraftSaveWarning() {
  const { t } = useTranslation("workbench");
  const error = useDraftSaveError();
  if (!error) return null;
  return <div role="alert" className="flex flex-wrap items-center gap-2 text-amber">
    {t(error === "notSent" ? "inputNotSent" : "inputNotSaved")}
    {error === "unsaved" && <Button size="sm" onClick={() => useDraftStore.setState({})}>{t("inputRetrySave")}</Button>}
  </div>;
}

export function RewindNoticeBar({ threadId, hasSavedDrafts }: { threadId: string; hasSavedDrafts: boolean }) {
  const { t } = useTranslation("workbench");
  const notice = useRewindNotice(threadId);
  if (!notice || notice.kind === "unknown") return null;
  if (notice.kind !== "saved") {
    return (
      <div role="alert" className="mb-1 flex flex-wrap items-center gap-2 rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs text-amber">
        <span>{t("rewindPartial")}</span>
        {notice.saved && hasSavedDrafts && (
          <>
            <span>{t("rewindSavedNotice")}</span>
            <Button size="xs" variant="outline" onClick={() => openSavedDrafts(threadId, notice.sourceInputId)}>
              {t("rewindViewDraft")}
            </Button>
          </>
        )}
        <Button size="xs" variant="ghost" className="ml-auto" onClick={() => clearRewindNotice(threadId)}>
          {t("rewindClose")}
        </Button>
      </div>
    );
  }
  if (!hasSavedDrafts) return null;
  return (
    <output className="mb-1 flex flex-wrap items-center gap-2 rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs text-primary">
      <span>{t("rewindSavedNotice")}</span>
      <Button size="xs" variant="outline" onClick={() => openSavedDrafts(threadId, notice.sourceInputId)}>
        {t("rewindViewDraft")}
      </Button>
      <Button size="xs" variant="ghost" className="ml-auto" onClick={() => clearRewindNotice(threadId)}>
        {t("rewindClose")}
      </Button>
    </output>
  );
}

export function OtherDrafts({ drafts, draftId, threadId, disabled }: {
  drafts: DraftContent[]; draftId: string | undefined; threadId: string | undefined; disabled: boolean;
}) {
  const { t } = useTranslation("workbench");
  const reveal = useDraftsReveal(threadId);
  const [open, setOpen] = useState(false);
  const lastRevealToken = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!reveal || reveal.token === lastRevealToken.current) return;
    lastRevealToken.current = reveal.token;
    setOpen(true);
    requestAnimationFrame(() => {
      const container = listRef.current;
      if (!container) return;
      const selector = reveal.sourceInputId
        ? `[data-source-input-id="${CSS.escape(reveal.sourceInputId)}"]`
        : "[data-saved-draft-item]";
      const item = container.querySelector<HTMLElement>(selector) ?? container;
      item.scrollIntoView({ block: "nearest", behavior: "smooth" });
      const btn = item.querySelector<HTMLButtonElement>("button:not([disabled])");
      if (btn) btn.focus({ preventScroll: true });
      else container.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
    });
  }, [reveal]);

  function exchange(saved: DraftContent) {
    if (draftId) {
      const { drafts } = useDraftStore.getState();
      const current = drafts[draftId];
      if (!current || current.pending) return;
      useDraftStore.setState({ drafts: { ...drafts, [draftId]: exchangeDraft(current, saved) } });
    } else if (threadId) {
      updateThreadInput(threadId, current => current.pendingCommand || current.commandId ? current : exchangeDraft(current, saved));
      onRewindDraftRecovered(threadId, saved.sourceInputId);
    }
  }

  return <details ref={listRef} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-primary">{t("inputSavedDrafts", { count: drafts.length })}</summary>
    {drafts.map((saved, index) => {
      const chips = composerChips(saved.chipDoc);
      return <div className="my-1 rounded-md border border-hairline bg-surface/60 p-2" key={saved.sourceInputId ?? index}
        data-saved-draft-item="" data-source-input-id={saved.sourceInputId}>
        <p className="max-h-24 overflow-auto whitespace-pre-wrap break-all text-primary" data-i18n-preserve>{saved.prompt}</p>
        {chips.length > 0 && (
          <p className="mt-1 flex flex-wrap gap-1 text-xs text-secondary">
            <span>{t("rewindSavedRefs")}:</span>
            {chips.map((chip, chipIdx) => (
              <span key={`${chip.kind}:${chip.value}:${chipIdx}`} data-i18n-preserve className="rounded bg-hover px-1.5 py-0.5 text-primary">
                {String(chip.label || chip.value)}
              </span>
            ))}
          </p>
        )}
        <FrozenTarget selection={saved.selection} mode={saved.runtimeMode} attachments={saved.attachments} />
        <Button size="sm" disabled={disabled} onClick={event => {
          const editor = event.currentTarget.closest("article")?.querySelector<HTMLElement>("#message-input");
          exchange(saved);
          editor?.focus();
        }}>{t("inputSwitchDraft")}</Button>
      </div>;
    })}
  </details>;
}

interface RecoveryExitProps {
  threadId: string | undefined;
  draftId: string | undefined;
  commandId: string;
  retryInputId?: string | undefined;
  disabled: boolean;
  onDiscarded?: (() => void) | undefined;
}

export function LeaveRecovery({ threadId, draftId, commandId, retryInputId, disabled, onDiscarded }: RecoveryExitProps) {
  const { t } = useTranslation("workbench");
  return <details>
    <summary className="cursor-pointer">{t("inputLeaveRecovery")}</summary>
    <p>{t("inputLeaveWarning")}</p>
    <Button size="sm" disabled={disabled} onClick={event => {
      const editor = event.currentTarget.closest("article")?.querySelector<HTMLElement>("#message-input");
      if (draftId) {
        const { drafts, legacyFrozenCommands } = useDraftStore.getState();
        const current = drafts[draftId];
        if (current?.phase !== "editing" || current.pending?.commandId !== commandId) return;
        // The former reservation might already belong to an accepted launch.
        const next = { ...current, reservedThreadId: crypto.randomUUID() };
        delete next.pending;
        delete next.submitted;
        delete next.editedSinceSend;
        delete next.failure;
        flushSync(() => useDraftStore.setState({
          drafts: { ...drafts, [draftId]: next },
          legacyFrozenCommands: pruneLegacyFrozenCommand(legacyFrozenCommands, "draft_pending", draftId, commandId),
        }));
      } else if (threadId && retryInputId) {
        if (!discardPendingRetry(threadId, retryInputId, commandId)) return;
        onDiscarded?.();
      } else if (threadId) {
        const pruned = pruneLegacyFrozenCommand(useDraftStore.getState().legacyFrozenCommands, "thread_pending_command", threadId, commandId);
        updateThreadInput(threadId, input =>
          (input.pendingCommand?.commandId ?? input.commandId) === commandId ? withoutCommand(input) : input);
        useDraftStore.setState({ legacyFrozenCommands: pruned });
        onDiscarded?.();
      }
      if (editor?.isConnected) editor.focus();
      else if (draftId && document.activeElement === document.body) document.getElementById("message-input")?.focus();
    }}>{t("inputKeepDraft")}</Button>
  </details>;
}
