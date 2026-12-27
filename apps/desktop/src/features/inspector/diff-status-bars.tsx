import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { RunDiffSummary } from "@/lib/diff-tree";

export function DiffStatusBars({
  turnScope,
  summaryStatus,
  summary,
  switchTurn,
}: {
  readonly turnScope: boolean;
  readonly summaryStatus: "loading" | "ready" | "error" | "not_git";
  readonly summary?: RunDiffSummary | undefined;
  readonly switchTurn?: { readonly label: string; readonly onSwitch: () => void } | undefined;
}) {
  const { t } = useTranslation("workbench");
  return (
    <>
      {turnScope && (summary?.baseRef || summary?.headRef || switchTurn) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-hairline bg-subtle/60 px-2.5 py-1 text-[11px] text-secondary">
          <span className="font-mono text-muted">
            {summary?.baseRef && summary?.headRef
              ? `${summary.baseRef.slice(0, 7)}..${summary.headRef.slice(0, 7)}`
              : t("diffTurnLabel")}
          </span>
          {switchTurn && (
            <Button type="button" size="xs" variant="outline" className="ml-auto" onClick={switchTurn.onSwitch}>
              {t("diffSwitchTurn", { label: switchTurn.label })}
            </Button>
          )}
        </div>
      )}
      {summaryStatus === "ready" && summary?.total.truncated && (
        <div
          role="note"
          className="flex flex-wrap items-center gap-2 border-b border-hairline bg-amber-soft/35 px-2.5 py-1 text-[11px] text-amber"
        >
          <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />
          <span>{t("diffTruncatedBanner", { shown: summary.files.length, total: summary.total.fileCount })}</span>
        </div>
      )}
    </>
  );
}
