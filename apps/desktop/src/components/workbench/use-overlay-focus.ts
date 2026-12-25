import { useEffectEvent, useLayoutEffect, useSyncExternalStore } from "react";

export function useBreakpoint(query: MediaQueryList) {
  return useSyncExternalStore(callback => {
    query.addEventListener("change", callback);
    return () => query.removeEventListener("change", callback);
  }, () => query.matches);
}

export function useOverlayFocus(id: string | null, dismiss: () => void, focusClose = false) {
  const close = useEffectEvent(dismiss);
  useLayoutEffect(() => {
    if (!id) return;
    const panel = document.getElementById(id);
    if (!panel) return;
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
    )).filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.closest("[inert]"));
    const initialTarget =
      Array.from(panel.querySelectorAll<HTMLElement>("[data-overlay-initial-focus]")).find(el => el.getClientRects().length)
      ?? (!focusClose && panel.tabIndex === -1 ? panel : null)
      ?? panel.querySelector<HTMLElement>("[data-overlay-close]")
      ?? controls()[0];
    initialTarget?.focus({ preventScroll: true });
    const handles = (event: KeyboardEvent) => {
      const target = event.target as Node | null;
      const inPanel = target ? Boolean(panel?.contains(target)) : false;
      const droppedToBody = target === document.body || target === document.documentElement;
      return !event.defaultPrevented
        && (inPanel || (event.key === "Escape" && droppedToBody))
        && !document.querySelector('[role="menu"], [role="listbox"], [aria-expanded="true"][role="combobox"]');
    };
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !handles(event)) return;
      event.preventDefault();
      close();
    }
    function onTab(event: KeyboardEvent) {
      if (event.key !== "Tab" || !handles(event)) return;
      const elements = controls();
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }
      const first = elements[0], last = elements.at(-1);
      const active = document.activeElement as HTMLElement | null;
      if (!active || !elements.includes(active) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    // A nested control can consume Escape before it dismisses the surface.
    document.addEventListener("keydown", onEscape);
    document.addEventListener("keydown", onTab, true);
    return () => {
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("keydown", onTab, true);
    };
  }, [id, focusClose]);
}
