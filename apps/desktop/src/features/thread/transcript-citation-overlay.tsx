import { useCallback, useEffect, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { CitationFragment } from "@workloom/contracts";
import {
  captureSelectionCitation,
  createCitationFragment,
  type CapturedSelection,
  type CitationBodyEntry,
} from "./citation-anchor";
import { SelectionFloatingPopup } from "./citation-primitives";
import { useCitationLabels } from "./composer-citation-node";

type PopupState = {
  readonly captured: CapturedSelection;
  readonly mode: "bar" | "menu" | "edit";
  readonly note: string;
  readonly avoidBottom: number;
};

export function TranscriptCitationOverlay({
  viewportRef,
  threadId,
  citationSupported,
  readOnly,
  lookupBody,
  onInsertCitation,
  onInsertPlainQuote,
  onNotice,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  threadId: string | undefined;
  citationSupported: boolean;
  readOnly: boolean;
  lookupBody: (key: string) => CitationBodyEntry | undefined;
  onInsertCitation: (fragment: CitationFragment, options: { focus: boolean }) => boolean;
  onInsertPlainQuote: (text: string) => boolean;
  onNotice?: ((text: string) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const labels = useCitationLabels();
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [ownerThread, setOwnerThread] = useState(threadId);
  if (ownerThread !== threadId) {
    setOwnerThread(threadId);
    setPopup(null);
  }

  const close = useCallback(() => {
    setPopup(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  const pick = useCallback(
    (mode: "bar" | "menu"): boolean => {
      const view = viewportRef.current;
      const selection = window.getSelection();
      if (!view || !selection) return false;
      const captured = captureSelectionCitation(selection, view, lookupBody);
      if (!captured) return false;
      const composer = document.getElementById("message-input")?.closest("[data-composer-shell]") ?? document.getElementById("message-input");
      const avoidBottom = composer?.getBoundingClientRect().top ?? window.innerHeight - 12;
      setPopup({ captured, mode, note: "", avoidBottom: avoidBottom - 8 });
      return true;
    },
    [lookupBody, viewportRef],
  );

  useEffect(() => {
    const view = viewportRef.current;
    if (!view) return;
    const onScroll = () => {
      setPopup(prev => (prev && prev.mode !== "edit" ? null : prev));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && popup) {
        e.preventDefault();
        close();
        return;
      }
      if (e.shiftKey && e.key === "F10") {
        if (pick("menu")) e.preventDefault();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || e.target.closest("[data-citation-popup]")) return;
      if (popup && popup.mode !== "edit") setPopup(null);
    };
    const onContextMenu = (e: MouseEvent) => {
      if (popup?.mode === "edit") return;
      if (e.target instanceof Element && view.contains(e.target) && pick("menu")) {
        e.preventDefault();
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (popup?.mode === "edit" || e.button !== 0) return;
      if (e.target instanceof Element && e.target.closest("[data-citation-popup]")) return;
      if (e.target instanceof Element && view.contains(e.target)) {
        pick("bar");
      }
    };
    view.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("mouseup", onMouseUp);
    return () => {
      view.removeEventListener("scroll", onScroll);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, [close, pick, popup, viewportRef]);

  if (!popup) return null;

  const { captured } = popup;
  const canQuote = !readOnly;
  const canComment = !readOnly && citationSupported && captured.kind === "citation";
  const blockedReason = readOnly
    ? t("citationReadOnlyHint")
    : !citationSupported
      ? t("citationUnsupportedHost")
      : captured.kind === "plain"
        ? captured.reason === "streaming"
          ? t("citationStreamingHint")
          : captured.reason === "cross"
            ? t("citationCrossHint")
            : captured.reason === "unmapped"
              ? t("citationUnmappedHint")
              : t("citationUnavailableHint")
        : undefined;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(captured.plainQuote);
      onNotice?.(t("citationCopied"));
    } catch {
      onNotice?.(t("citationCopyFailed"));
    }
    close();
  };

  const handleQuote = () => {
    if (readOnly) return;
    if (canComment && captured.kind === "citation") {
      const ok = onInsertCitation(createCitationFragment(captured), { focus: true });
      if (ok) onNotice?.(t("citationQuoted"));
    } else {
      const ok = onInsertPlainQuote(captured.plainQuote);
      if (ok) onNotice?.(t("citationPlainQuoted"));
    }
    close();
  };

  const handleSave = () => {
    if (!canComment || captured.kind !== "citation") return;
    const trimmed = popup.note.trim();
    if (!trimmed) return;
    const ok = onInsertCitation(createCitationFragment(captured, trimmed), { focus: false });
    if (ok) onNotice?.(t("citationAdded"));
    close();
  };

  return (
    <SelectionFloatingPopup
      mode={popup.mode}
      rect={{
        left: captured.rect.left,
        top: captured.rect.top,
        bottom: captured.rect.bottom,
        avoidBottom: popup.avoidBottom,
      }}
      excerpt={captured.kind === "citation" ? captured.excerpt : captured.plainQuote}
      note={popup.note}
      canQuote={canQuote}
      canComment={canComment}
      blockedReason={blockedReason}
      isEditingExisting={false}
      onNoteChange={note => setPopup(prev => (prev ? { ...prev, note } : null))}
      onCopy={() => void handleCopy()}
      onQuote={handleQuote}
      onOpenEdit={() => setPopup(prev => (prev ? { ...prev, mode: "edit" } : null))}
      onSave={handleSave}
      onCancel={close}
      labels={labels.popup}
    />
  );
}
