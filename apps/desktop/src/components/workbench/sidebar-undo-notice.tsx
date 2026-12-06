import { useTranslation } from "react-i18next";
import { AnimatePresence, m } from "motion/react";
import { Undo2 } from "lucide-react";
import { useEffect, useEffectEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { MOTION_FAST } from "@/components/ui/motion";

export interface SidebarUndo { threadId: string; title: string; action: "settle" | "archive" }
export function SidebarUndoNotice({ notice, onUndo, onExpire, pending = false, children }: {
  notice: SidebarUndo | null; onUndo: (notice: SidebarUndo) => void; onExpire: () => void; pending?: boolean; children?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const expire = useEffectEvent(onExpire);
  useEffect(() => {
    if (!notice || pending) return;
    const timer = window.setTimeout(() => expire(), 6000);
    return () => window.clearTimeout(timer);
  }, [notice, pending]);
  return <div className="relative h-9 shrink-0 border-t border-hairline text-xs">
    {!notice && children}
    <AnimatePresence initial={false}>{notice && <m.div key={notice.threadId + notice.action} exit={{ opacity: 0 }} transition={MOTION_FAST}
      className="motion-pop absolute inset-0 flex items-center gap-1 bg-surface px-2">
      <output className="min-w-0 flex-1 truncate text-secondary" title={notice.title}>{t(notice.action === "settle" ? "settled" : "archivedProject")} · {notice.title}</output>
      <Button size="xs" disabled={pending} onClick={() => onUndo(notice)}><Undo2 className="size-3" />{t("undoThread")}</Button>
    </m.div>}</AnimatePresence>
  </div>;
}
