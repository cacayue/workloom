import { useEffectEvent, useLayoutEffect, useSyncExternalStore } from "react";

export function useBreakpoint(query: MediaQueryList) {
  return useSyncExternalStore(callback => {
    query.addEventListener("change", callback);
    return () => query.removeEventListener("change", callback);
  }, () => query.matches);
}

export function useOverlayFocus(id: string | null, dismiss: () => void) {
  const close = useEffectEvent(dismiss);
  useLayoutEffect(() => {
    if (!id) return;
    const panel = document.getElementById(id);
    if (!panel) return;
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]',
    )).filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.closest("[inert]"));
    (panel.querySelector<HTMLElement>("[data-overlay-close]") ?? controls()[0])?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || !panel?.contains(event.target as Node) || document.querySelector('[role="menu"]')) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "Tab") {
        const elements = controls();
        const first = elements[0], last = elements.at(-1);
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [id]);
}
