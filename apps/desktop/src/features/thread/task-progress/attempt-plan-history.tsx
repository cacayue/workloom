import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { deriveTaskProgress, type HistoryAttemptRecord } from "./derive-task-progress";
import { TaskPlanPanel } from "./task-plan-panel";

/**
 * Shared read-only per-attempt plan history used by both the formal Run execution details
 * panel (`ConversationInsightRun`) and the signed Storybook `HistoryAttemptsDialog`.
 * Always defaults to collapsed per attempt and never triggers any new execution.
 */
export function AttemptPlanHistory({
  attempts,
  showTabs,
  showMeta = true,
  showEmptyWhenSingle = true,
}: {
  attempts: readonly HistoryAttemptRecord[];
  showTabs?: boolean | undefined;
  showMeta?: boolean | undefined;
  showEmptyWhenSingle?: boolean | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [selectedAttemptId, setSelectedAttemptId] = useState(attempts[0]?.id ?? "");
  // History ALWAYS defaults to collapsed per attempt.
  const [openPlans, setOpenPlans] = useState<ReadonlySet<string>>(() => new Set());

  const activeAttempt = attempts.find(item => item.id === selectedAttemptId) ?? attempts[0];
  const historyProjection = activeAttempt
    ? deriveTaskProgress({
        runStatus: activeAttempt.runStatus,
        attemptId: activeAttempt.id,
        snapshot: activeAttempt.snapshot,
        connected: true,
        target: "history",
      })
    : undefined;

  if (!activeAttempt) return null;
  const renderTabs = showTabs ?? attempts.length > 0;
  const showEmpty = historyProjection && !historyProjection.hasPlan && (renderTabs || showEmptyWhenSingle);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t("taskPlanAttemptReadonly")}</p>
      {renderTabs && (
        <div role="tablist" aria-label={t("attemptIdLabel")} className="flex flex-wrap gap-1.5">
          {attempts.map(attempt => {
            const selected = attempt.id === activeAttempt.id;
            const statusKey =
              attempt.runStatus === "succeeded"
                ? "taskPlanEndedShortSucceeded"
                : attempt.runStatus === "failed"
                  ? "taskPlanEndedShortFailed"
                  : attempt.runStatus === "interrupted"
                    ? "taskPlanEndedShortInterrupted"
                    : attempt.runStatus === "unknown" ? "taskPlanEndedShortUnknown" : "taskPlanEndedShortCancelled";
            return (
              <button
                key={attempt.id}
                role="tab"
                type="button"
                aria-selected={selected}
                data-attempt-tab={attempt.id}
                onClick={() => setSelectedAttemptId(attempt.id)}
                className={cn(
                  "motion-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium",
                  selected
                    ? "border-strong bg-elevated text-primary"
                    : "border-hairline bg-transparent text-secondary hover:bg-hover hover:text-primary",
                )}
              >
                <span>{t("taskPlanAttemptTab", { index: attempt.labelIndex })}</span>
                <span className="text-muted">·</span>
                <span>{t(statusKey)}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="space-y-3">
        {showMeta && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
            <StatusDot
              tone={
                activeAttempt.runStatus === "succeeded"
                  ? "sage"
                  : activeAttempt.runStatus === "failed"
                    ? "danger"
                    : activeAttempt.runStatus === "interrupted" || activeAttempt.runStatus === "unknown"
                      ? "amber"
                      : "muted"
              }
            />
            <span className="font-mono tabular-nums">{activeAttempt.id}</span>
            {activeAttempt.duration && <span className="tabular-nums">· {activeAttempt.duration}</span>}
          </div>
        )}
        {historyProjection?.hasPlan ? (
          <TaskPlanPanel
            variant="history"
            projection={historyProjection}
            open={openPlans.has(activeAttempt.id)}
            onOpenChange={next => {
              setOpenPlans(prev => {
                const copy = new Set(prev);
                if (next) copy.add(activeAttempt.id);
                else copy.delete(activeAttempt.id);
                return copy;
              });
            }}
          />
        ) : showEmpty ? (
          <p
            data-attempt-empty-plan=""
            className="rounded-lg border border-hairline bg-subtle/50 px-3.5 py-3 text-xs text-secondary"
          >
            {t("taskPlanAttemptNoPlan")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
