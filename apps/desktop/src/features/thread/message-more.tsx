import type { LivePlan } from "@workloom/contracts";
import { AlertCircle, Check, ChevronDown, Circle, LoaderCircle } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export const MessageTimes = createContext<{ full: Intl.DateTimeFormat; divider: Intl.DateTimeFormat; clock: Intl.DateTimeFormat } | null>(null);

export function MessageMore({ actions, bodyAction, plan = [], running = false, failure, finishedAt, review }: {
  actions?: ReactNode; bodyAction?: ReactNode; plan?: LivePlan | undefined; running?: boolean; failure?: string;
  finishedAt?: string | undefined; review?: ReactNode;
}) {
  const { t, i18n } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const done = plan.filter(item => item.status === "completed").length;
  const times = useContext(MessageTimes);
  const at = finishedAt && new Date(finishedAt);
  const complete = done === plan.length;
  const tone = failure ? "text-danger" : running ? "text-blue" : complete ? "text-sage" : "text-secondary";
  const Icon = failure ? AlertCircle : running ? LoaderCircle : complete ? Check : Circle;
  return <div className="space-y-1 text-xs text-secondary">
    <div className="flex h-8 flex-wrap items-center justify-between gap-x-2">
      <div className="flex items-center whitespace-nowrap">
        {bodyAction}
        {actions}
        {at && <time className="ml-2 text-muted tabular-nums" dateTime={finishedAt} title={times?.full.format(at) ?? at.toLocaleString(i18n.language)}>
          {times?.clock.format(at) ?? at.toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit", hour12: false })}
        </time>}
      </div>
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
        {plan.length > 0 && <Button data-live-tasks="" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}
          className={`min-h-8 tabular-nums ${tone}`}>
          <Icon aria-hidden className={running ? "size-3.5 motion-safe:animate-spin" : "size-3.5"} />
          {running ? t("turnWorking") + " " + done + "/" + plan.length : t("taskProgressCompleted", { done, total: plan.length })}
          <ChevronDown aria-hidden className={open ? "size-3 rotate-180" : "size-3"} />
        </Button>}
        {review}
      </div>
    </div>
    {failure && <p className="break-words text-danger">{t("runFailed")} · {failure}</p>}
    {open && plan.length > 0 && <ol className="space-y-2 border-l border-hairline py-1 pl-3">
      {plan.map(({ step, status }, index) => <li className="flex items-start gap-2" key={index}>
        {status === "completed" ? <Check aria-label={t("progressDone")} className="size-4 shrink-0 text-sage" /> :
          running && status === "inProgress" ? <LoaderCircle aria-label={t("progressActive")} className="size-4 shrink-0 text-blue motion-safe:animate-spin" /> :
          <Circle aria-label={t("progressPending")} className="size-4 shrink-0 text-muted" />}
        <span data-i18n-preserve className="min-w-0 break-words">{step}</span>
      </li>)}
    </ol>}
  </div>;
}
