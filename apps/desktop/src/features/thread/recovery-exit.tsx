import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useDraftSaveError } from "./draft-persistence";
import { exchangeDraft, type DraftContent } from "./send-draft";
import { FrozenTarget } from "./project-input";
import { updateThreadInput, useDraftStore, withoutCommand } from "./draft-store";

export function DraftSaveWarning() {
  const { t } = useTranslation("workbench");
  const error = useDraftSaveError();
  if (!error) return null;
  return <div role="alert" className="flex flex-wrap items-center gap-2 text-amber">
    {t(error === "notSent" ? "inputNotSent" : "inputNotSaved")}
    {error === "unsaved" && <Button size="sm" onClick={() => useDraftStore.setState({})}>{t("inputRetrySave")}</Button>}
  </div>;
}

export function OtherDrafts({ drafts, draftId, threadId, disabled }: {
  drafts: DraftContent[]; draftId: string | undefined; threadId: string | undefined; disabled: boolean;
}) {
  const { t } = useTranslation("workbench");
  function exchange(saved: DraftContent) {
    if (draftId) {
      const { drafts } = useDraftStore.getState();
      const current = drafts[draftId];
      if (!current || current.pending) return;
      useDraftStore.setState({ drafts: { ...drafts, [draftId]: exchangeDraft(current, saved) } });
    } else if (threadId) {
      updateThreadInput(threadId, current => current.pendingCommand || current.commandId ? current : exchangeDraft(current, saved));
    }
  }

  return <details>
    <summary className="cursor-pointer text-primary">{t("inputSavedDrafts", { count: drafts.length })}</summary>
    {drafts.map((saved, index) => <div className="my-1" key={index}>
      <p className="max-h-24 overflow-auto whitespace-pre-wrap break-all" data-i18n-preserve>{saved.prompt}</p>
      <FrozenTarget selection={saved.selection} mode={saved.runtimeMode} attachments={saved.attachments} />
      <Button size="sm" disabled={disabled} onClick={event => {
        const editor = event.currentTarget.closest("article")?.querySelector<HTMLElement>("#message-input");
        exchange(saved);
        editor?.focus();
      }}>{t("inputSwitchDraft")}</Button>
    </div>)}
  </details>;
}

interface RecoveryExitProps {
  threadId: string | undefined;
  draftId: string | undefined;
  commandId: string;
  disabled: boolean;
}

export function LeaveRecovery({ threadId, draftId, commandId, disabled }: RecoveryExitProps) {
  const { t } = useTranslation("workbench");
  return <details>
    <summary className="cursor-pointer">{t("inputLeaveRecovery")}</summary>
    <p>{t("inputLeaveWarning")}</p>
    <Button size="sm" disabled={disabled} onClick={event => {
      const editor = event.currentTarget.closest("article")?.querySelector<HTMLElement>("#message-input");
      if (draftId) {
        const { drafts } = useDraftStore.getState();
        const current = drafts[draftId];
        if (current?.phase !== "editing" || current.pending?.commandId !== commandId) return;
        // The former reservation might already belong to an accepted launch.
        const next = { ...current, reservedThreadId: crypto.randomUUID() };
        delete next.pending;
        delete next.submitted;
        delete next.editedSinceSend;
        delete next.failure;
        flushSync(() => useDraftStore.setState({ drafts: { ...drafts, [draftId]: next } }));
      } else if (threadId) {
        updateThreadInput(threadId, input =>
          (input.pendingCommand?.commandId ?? input.commandId) === commandId ? withoutCommand(input) : input);
      }
      if (editor?.isConnected) editor.focus();
      else if (draftId && document.activeElement === document.body) document.getElementById("message-input")?.focus();
    }}>{t("inputKeepDraft")}</Button>
  </details>;
}
