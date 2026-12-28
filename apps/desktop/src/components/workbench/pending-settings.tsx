import { useLayoutEffect } from "react";
import { useUiStore } from "@/stores/ui-store";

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
