import { ArrowUpRight, Check, ChevronRight } from "lucide-react";
import { MessageMore } from "./message-more";
import type { LivePlan, Run } from "@workloom/contracts";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { TurnFooterFiles } from "./turn-diff-tree-card";

export function ReplyRunSummary({ run, duration, onOpen }: {
  run: Run; duration: string | null; onOpen: () => void;
}) {
  const { t } = useTranslation("workbench");
  if (!("finishedAt" in run)) return null;
  const label = t(run.status === "failed" ? "runFailed" : run.status === "cancelled" ? "cancelled" : "reviewRunDone");
  return <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
    <span className="inline-flex items-center gap-1.5">
      <StatusDot tone={run.status === "failed" ? "danger" : run.status === "succeeded" ? "sage" : "muted"} />
      {label}
    </span>
    {duration && <span className="tabular-nums">· {duration}</span>}
    <Button data-review="" size="xs" variant="ghost" className="min-h-8 px-2" onClick={onOpen}>
      {t("runDetails")}<ArrowUpRight aria-hidden="true" className="size-3.5 text-secondary" />
    </Button>
  </div>;
}

export function ReplyCompletionLine({ bodyAction, plan, finishedAt, actions, files, duration, compactDuration, onOpen }: {
  bodyAction?: ReactNode; plan?: LivePlan | undefined; finishedAt?: string;
  actions: (diffShortcut?: TurnFooterFiles["onOpenDiff"]) => ReactNode;
  files?: TurnFooterFiles | undefined;
  duration: string | null; compactDuration: string | null; onOpen: () => void;
}) {
  const { t } = useTranslation("workbench");
  const row = useRef<HTMLDivElement>(null);
  const [diffInMenu, setDiffInMenu] = useState(false);
  useLayoutEffect(() => {
    const node = row.current!;
    if (!files?.onOpenDiff && !files?.viewDiff) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setDiffInMenu(entry.contentRect.width < 260);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [files?.onOpenDiff, files?.viewDiff]);
  const label = [t("runDetails"), t("reviewRunDone"), duration].filter(Boolean).join(" · ");
  return <div className="@container/turn-footer">
    <div ref={row} data-reply-completion="" className="min-w-0">
      <MessageMore bodyAction={bodyAction} finishedAt={finishedAt} plan={plan}
        actions={actions(diffInMenu ? files?.onOpenDiff : undefined)} review={<>
          {files?.toggle}
          {!diffInMenu && files?.viewDiff}
          <Button native data-review="" size="xs" aria-label={label} title={label} onClick={onOpen}
            className="min-h-8 gap-1 whitespace-nowrap px-1.5 tabular-nums @max-[340px]/turn-footer:px-1">
            <Check aria-hidden className="size-3 shrink-0 text-sage" />
            {compactDuration ?? t("runDetails")}
            <ChevronRight aria-hidden className="size-3 shrink-0 @max-[340px]/turn-footer:hidden" />
          </Button>
      </>} />
    </div>
    {files?.panel}
  </div>;
}
