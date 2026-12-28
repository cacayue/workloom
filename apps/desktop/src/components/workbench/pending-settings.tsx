import { useLayoutEffect } from "react";
import { useUiStore } from "@/stores/ui-store";

// The dialog can clear a native transcript selection while moving focus.
// Keep the original endpoints only while the same text and return target survive.
function captureReadingSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return;
  const { anchorNode, anchorOffset, focusNode } = selection;
  const view = anchorNode?.parentElement?.closest("[data-reading-viewport]");
  if (!view || !anchorNode || !focusNode || !view.contains(focusNode)) return;
  const origin = document.activeElement;
  const range = selection.getRangeAt(0).cloneRange();
  const text = range.toString();
  return () => {
    if (document.activeElement !== origin || !document.hasFocus() || !selection.isCollapsed ||
        !view.isConnected || !view.contains(anchorNode) || !view.contains(focusNode) ||
        range.toString() !== text) return;
    const backwards = range.startContainer !== anchorNode || range.startOffset !== anchorOffset;
    const { startContainer, startOffset, endContainer, endOffset } = range;
    if (backwards) selection.setBaseAndExtent(endContainer, endOffset, startContainer, startOffset);
    else selection.setBaseAndExtent(startContainer, startOffset, endContainer, endOffset);
  };
}

export function useSettingsReadingSelection() {
  useLayoutEffect(() => {
    let restore: (() => void) | undefined;
    let frame = 0;
    const unsubscribe = useUiStore.subscribe((state, previous) => {
      if (state.settingsOpen === previous.settingsOpen) return;
      cancelAnimationFrame(frame);
      if (state.settingsOpen) {
        restore = captureReadingSelection();
      } else if (restore) {
        const resume = restore;
        restore = undefined;
        frame = requestAnimationFrame(resume);
      }
    });
    return () => { unsubscribe(); cancelAnimationFrame(frame); };
  }, []);
}

// Own Escape only while the lazy settings module has no dialog to handle it.
export function PendingSettings() {
  useLayoutEffect(() => {
    function cancel(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
          !document.hasFocus() || !useUiStore.getState().settingsOpen) return;
      if (event.target instanceof Element && event.target.closest('[role="listbox"], [role="menu"], [aria-haspopup="listbox"][aria-expanded="true"], [aria-haspopup="menu"][aria-expanded="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      useUiStore.getState().setSettingsOpen(false);
    }
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, []);
  return null;
}
