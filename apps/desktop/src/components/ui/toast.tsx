import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/lib/feedback-toast";
import { Button } from "./button";

export function Toast() {
  const notice = useToast(state => state.current);
  const ref = useRef<HTMLOutputElement>(null);
  const { t } = useTranslation("errors");
  useLayoutEffect(() => {
    const node = ref.current;
    if (!notice || !node) return;
    node.showPopover();
    const rect = notice.bounds;
    const left = rect?.left ?? 12;
    const top = rect && rect.top > node.offsetHeight + 16 ? rect.top - node.offsetHeight - 8 : (rect?.bottom ?? innerHeight) + 8;
    node.style.left = Math.max(8, Math.min(left, innerWidth - node.offsetWidth - 8)) + "px";
    node.style.top = Math.max(8, Math.min(top, innerHeight - node.offsetHeight - 8)) + "px";
  }, [notice]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      if (useToast.getState().current === notice) useToast.setState({ current: null });
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  if (!notice) return null;
  const parent = notice.origin?.isConnected && notice.origin.closest('[role="dialog"]');
  return createPortal(<output ref={ref} popover="manual" className="fixed inset-auto m-0 max-w-[calc(100vw-16px)] items-center gap-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-primary shadow-popover [&:popover-open]:flex">
    {t(notice.message)}
    <Button size="icon" aria-label={t("dismissNotice")} onClick={() => {
      useToast.setState({ current: null });
      if (notice.origin instanceof HTMLElement && notice.origin.isConnected) notice.origin.focus({ preventScroll: true });
    }}><X /></Button>
  </output>, parent || document.body);
}
