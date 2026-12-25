import { useLayoutEffect, useRef, useState, type RefObject } from "react";

const dockSelector = "[data-pending-approval-dock]";

// The original dock owns its height, including wrapping, scrolling and composer growth.
export function useApprovalClearance(mainRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const [height, setHeight] = useState<number>();
  const dock = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!enabled || !main) {
      setHeight(undefined);
      return;
    }
    const measure = () => {
      const next = main.querySelector<HTMLElement>(dockSelector);
      if (dock.current !== next) {
        resize.disconnect();
        resize.observe(main);
        if (next) {
          resize.observe(next);
          if (next.parentElement) resize.observe(next.parentElement);
        }
        dock.current = next;
      }
      setHeight(next?.getClientRects().length
        ? Math.max(0, Math.floor(next.getBoundingClientRect().top - main.getBoundingClientRect().top))
        : undefined);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(main);
    const changes = new MutationObserver(records => {
      if (records.some(record => record.type === "attributes" ||
        [...record.addedNodes, ...record.removedNodes].some(node =>
          node instanceof Element && (node.matches(dockSelector) || node.querySelector(dockSelector))))) measure();
    });
    changes.observe(main, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-pending-approval-dock"] });
    measure();
    return () => { resize.disconnect(); changes.disconnect(); dock.current = null; };
  }, [enabled, mainRef]);
  return { height: enabled ? height : undefined, dock };
}
