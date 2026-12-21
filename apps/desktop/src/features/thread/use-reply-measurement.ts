import { useLayoutEffect, useRef } from "react";
import { renderReply } from "@/api/send-measurement";

export type ReplyIdentity = { runId: string; inputId: string };

// React commit and viewport exposure are separate observations. Keep the observer
// across token updates, but dispose it when folding, changing pages or unmounting.
export function useReplyMeasurement(threadId: string, reply: ReplyIdentity | undefined,
  streaming: boolean, collapsed: boolean, text: string) {
  const body = useRef<HTMLDivElement>(null);
  const inputId = reply?.inputId;
  const runId = reply?.runId;
  const hasText = !!reply && /\S/.test(text);
  useLayoutEffect(() => {
    const element = body.current;
    if (!element || !inputId || !runId || !hasText) return;
    const visible = renderReply(threadId, inputId, runId, streaming);
    if (visible && !collapsed) return watchExposure(element, visible);
  }, [threadId, inputId, runId, streaming, collapsed, hasText]);
  return body;
}

function watchExposure(element: HTMLElement, visible: () => void) {
  if (typeof IntersectionObserver === "undefined" || !element.checkVisibility) return;
  let frame = 0;
  const observer = new IntersectionObserver(entries => {
    const entry = entries.at(-1);
    cancelAnimationFrame(frame);
    if (!entry?.isIntersecting) return;
    const { x, y, width, height } = entry.intersectionRect;
    if (width <= 0 || height <= 0) return;
    // Wait for a foreground paint, then check the actual clipped area for occlusion.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (!element.isConnected || document.visibilityState !== "visible" || !document.hasFocus() ||
            element.closest('[inert],[hidden],[aria-hidden="true"]') || !element.textContent?.trim() ||
            !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            !element.contains(document.elementFromPoint(x + width / 2, y + height / 2))) return;
        visible();
        dispose();
      });
    });
  }, { threshold: [0, 0.001] });
  function refresh() {
    observer.disconnect();
    observer.observe(element);
  }
  function dispose() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  }
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  observer.observe(element);
  return dispose;
}
