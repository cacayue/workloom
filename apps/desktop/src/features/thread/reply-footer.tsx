import { ArrowUpRight, Check, ChevronDown, Circle } from "lucide-react";
import { ToolTimeline } from "./turn-run-details";
import { MessageMore } from "./message-more";
import type { LivePlan, Run, ThreadToolCall } from "@workloom/contracts";
import { useId, useState, type ReactNode } from "react";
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

export function ReplyCompletionLine({ bodyAction, plan = [], finishedAt, actions, files, duration, compactDuration, calls = [], onOpen }: {
  bodyAction?: ReactNode; plan?: LivePlan | undefined; finishedAt?: string;
  actions: (diffShortcut?: TurnFooterFiles["onOpenDiff"]) => ReactNode;
  calls?: ThreadToolCall[];
  files?: TurnFooterFiles | undefined;
  duration: string | null; compactDuration: string | null; onOpen: () => void;
}) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const panel = useId();
  const done = plan.filter(item => item.status === "completed").length;
  const elapsed = compactDuration ?? duration;
  return <div className="@container/turn-footer text-xs text-secondary" data-reply-completion="">
    <MessageMore actions={actions()} bodyAction={bodyAction} finishedAt={finishedAt} review={<>
      {files && <Button size="xs" variant="ghost" data-file-link="" className="min-h-8 gap-1 whitespace-nowrap px-1.5"
        onClick={event => files.onOpenDiff(event.currentTarget)}>
        {t("reviewGitDiff")}<span className="@max-[380px]/turn-footer:hidden"> · {t("replyFiles", { count: files.count })}</span>
      </Button>}
      <Button size="xs" variant="ghost" data-review="" aria-expanded={open} aria-controls={panel}
        className="min-h-8 gap-1 whitespace-nowrap px-1.5 font-normal text-secondary tabular-nums" onClick={() => setOpen(!open)}>
        {done < plan.length && <span className="text-amber">{done}/{plan.length} · </span>}
        {elapsed ? <><span className="@max-[340px]/turn-footer:hidden">{t("durationLabel")}</span>{elapsed}</> : t("runDetails")}
        <ChevronDown aria-hidden className={open ? "size-3 rotate-180" : "size-3"} />
      </Button>
    </>} />
    <div hidden={!open} id={panel} className="space-y-3 py-2">
      {plan.length > 0 && <section>
        <h4 className="mb-1 font-medium">{t("recordPlan")} · {done}/{plan.length}</h4>
        {plan.map(({ step, status }, index) => {
          const Icon = status === "completed" ? Check : Circle;
          return <div key={index} className="flex items-start gap-2 py-1">
            <Icon aria-label={t(status === "completed" ? "progressDone" : "progressPending")} className="size-3.5 shrink-0" />
            <span data-i18n-preserve>{step}</span>
          </div>;
        })}
      </section>}
      {calls.length > 0 && <section>
        <h4 className="mb-1 font-medium">{t("toolOperations")} · {calls.length}</h4>
        <ToolTimeline calls={calls} />
      </section>}
      <div className="flex items-center justify-between">
        {files?.toggle}
        <Button size="xs" variant="ghost" className="ml-auto min-h-8" onClick={onOpen}>
          {t("fullRunDetails")}<ArrowUpRight aria-hidden className="size-3.5" />
        </Button>
      </div>
      {files?.panel}
    </div>
  </div>;
}
