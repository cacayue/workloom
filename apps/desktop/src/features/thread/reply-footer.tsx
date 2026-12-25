import { createContext } from "react";
import { ArrowUpRight } from "lucide-react";
import type { Run } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// Only the review Story opts in until a specific candidate is approved.
export const ReplyFooterCandidate = createContext(false);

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
