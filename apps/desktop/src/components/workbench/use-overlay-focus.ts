import { useEffectEvent, useLayoutEffect, useSyncExternalStore, type RefObject } from "react";

export function useBreakpoint(query: MediaQueryList) {
  return useSyncExternalStore(callback => {
    query.addEventListener("change", callback);
    return () => query.removeEventListener("change", callback);
  }, () => query.matches);
}

export function useOverlayFocus(id: string | null, dismiss: () => void, focusClose = false, companion?: RefObject<HTMLElement | null>) {
  const close = useEffectEvent(dismiss);
  const companionRegion = useEffectEvent(() => companion?.current);
  useLayoutEffect(() => {
    if (!id) return;
    const panel = document.getElementById(id);
    if (!panel) return;
    const controls = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(
      'button, input, textarea, select, summary, a[href], [tabindex="0"]',
    )).filter(el => !el.matches(":disabled") && el.tabIndex >= 0 && el.getClientRects().length && !el.closest("[inert]"));
    const panelControls = () => controls(panel);
    const initialTarget =
      Array.from(panel.querySelectorAll<HTMLElement>("[data-overlay-initial-focus]")).find(el => el.getClientRects().length)
      ?? (!focusClose && panel.tabIndex === -1 ? panel : null)
      ?? panel.querySelector<HTMLElement>("[data-overlay-close]")
      ?? panelControls()[0];
    initialTarget?.focus({ preventScroll: true });
    const handles = (event: KeyboardEvent) => {
      const target = event.target as Node | null;
      const inPanel = target ? panel?.contains(target) || (event.key === "Tab" && !!companionRegion()?.contains(target)) : false;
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
      const adjacent = companionRegion();
      const elements = adjacent ? [...panelControls(), ...controls(adjacent)] : panelControls();
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (adjacent) {
        const index = active ? elements.indexOf(active) : -1;
        const next = index < 0 ? (event.shiftKey ? elements.length - 1 : 0)
          : (index + (event.shiftKey ? -1 : 1) + elements.length) % elements.length;
        event.preventDefault();
        elements[next]?.focus();
        return;
      }
      const first = elements[0], last = elements.at(-1);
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
