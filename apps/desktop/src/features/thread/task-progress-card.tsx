import { MessageMore } from "./message-more";
import { Collapsible } from "@base-ui/react/collapsible";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Circle,
  CirclePause,
  LoaderCircle,
  Square,
  WifiOff,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LivePlan } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";

export type TaskRunStatus = "queued" | "running" | "finalizing" | "succeeded" | "failed" | "stopped";

function isTerminalLikeState(runStatus: TaskRunStatus, plan: LivePlan): boolean {
  const allCompleted = plan.length > 0 && plan.every((item) => item.status === "completed");
  return (
    allCompleted ||
    runStatus === "succeeded" ||
    runStatus === "stopped" ||
    runStatus === "failed"
  );
}

function PlanStepIcon({
  status,
  runActive,
}: {
  status: LivePlan[number]["status"];
  runActive: boolean;
}) {
  const { t } = useTranslation("workbench");
  if (status === "completed") {
    return (
      <>
        <Check className="mt-0.5 size-3.5 shrink-0 text-sage" aria-hidden />
        <span className="sr-only">{t("progressDone")}</span>
      </>
    );
  }
  if (status === "inProgress" && runActive) {
    return (
      <>
        <LoaderCircle
          className="mt-0.5 size-3.5 shrink-0 text-sage motion-safe:animate-spin"
          aria-hidden
        />
        <span className="sr-only">{t("progressActive")}</span>
      </>
    );
  }
  if (status === "inProgress") {
    return <CirclePause className="mt-0.5 size-3.5 shrink-0 text-amber" aria-hidden />;
  }
  return (
    <>
      <Circle className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
      <span className="sr-only">{t("progressPending")}</span>
    </>
  );
}

/**
 * Single task progress slot rendered at the end of the assistant body.
 * Collapses once when entering a terminal/completed state; if the user expands it
 * manually, duplicate terminal events or late updates must not collapse it again.
 */
export function TaskProgressCard({
  attemptId,
  plan,
  planRevision,
  runStatus,
  approvalPending,
  stopping = false,
  offline = false,
  latestActivity,
  errorReason,
  failedStepNumber,
  onStop,
  onLocateFailure,
  historicalLabel,
}: {
  attemptId: string;
  plan: LivePlan;
  planRevision?: number | undefined;
  runStatus: TaskRunStatus;
  approvalPending: boolean;
  stopping?: boolean | undefined;
  offline?: boolean | undefined;
  latestActivity: string;
  errorReason?: string | undefined;
  failedStepNumber?: number | undefined;
  onStop?: (() => void) | undefined;
  onLocateFailure?: (() => void) | undefined;
  historicalLabel?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  const hasPlan = plan.length > 0;
  const terminalLike = isTerminalLikeState(runStatus, plan);
  const [open, setOpen] = useState(() => !terminalLike);
  const autoCollapsedRef = useRef(terminalLike);

  useEffect(() => {
    if (terminalLike && !autoCollapsedRef.current) {
      autoCollapsedRef.current = true;
      setOpen(false);
    }
  }, [terminalLike]);

  const completedCount = plan.filter((item) => item.status === "completed").length;
  const allCompleted = hasPlan && completedCount === plan.length;
  const activeStep = plan.find((item) => item.status === "inProgress");
  const isQueued = runStatus === "queued";
  const isRunning = runStatus === "running";
  const isFinalizing = runStatus === "finalizing";
  const isStopped = runStatus === "stopped";
  const isFailed = runStatus === "failed";
  const showSpinner = (isRunning || isFinalizing) && !approvalPending && !stopping && !offline;

  if (!hasPlan && (runStatus === "succeeded" || isStopped || isFailed)) {
    return null;
  }

  if (hasPlan && isRunning && showSpinner && !historicalLabel) {
    return <section aria-label={t("taskProgressLabel")} data-attempt-id={attemptId} data-plan-revision={planRevision}>
      <MessageMore running plan={plan} review={onStop && <Button size="xs" variant="outline" onClick={onStop}>{t("progressStop")}</Button>} />
    </section>;
  }

  let summaryText: string;
  let collapsedAction: string | undefined;
  if (!hasPlan) {
    summaryText = offline && (isRunning || isFinalizing || isQueued)
      ? t("taskProgressOfflineNoPlan")
      : stopping
        ? t("interrupting")
        : isQueued
          ? t("queued")
          : isRunning
            ? latestActivity
            : isFinalizing
              ? t("taskProgressFinalizingNoPlan")
              : isStopped
                ? t("taskProgressStoppedNoPlan")
                : isFailed
                  ? t("taskProgressFailedNoPlan")
                  : t("taskProgressDoneNoPlan");
  } else if (offline && (isRunning || isFinalizing)) {
    summaryText = t("taskProgressOffline", { done: completedCount, total: plan.length });
  } else if (approvalPending && isRunning) {
    summaryText = t("taskProgressWaiting", { done: completedCount, total: plan.length });
  } else if (isStopped) {
    summaryText = t("taskProgressStopped", { done: completedCount, total: plan.length });
  } else if (isFailed) {
    summaryText = t("taskProgressFailed", { done: completedCount, total: plan.length });
  } else if (allCompleted && isFinalizing) {
    summaryText = t("taskProgressFinalizing", { done: completedCount, total: plan.length });
  } else if (allCompleted || runStatus === "succeeded") {
    summaryText = t("taskProgressCompletedFull", { done: completedCount, total: plan.length });
  } else {
    if (!open) collapsedAction = activeStep?.step ?? latestActivity;
    summaryText = t("taskProgressCompleted", { done: completedCount, total: plan.length });
  }

  return (
    <section
      aria-label={
        historicalLabel
          ? t("taskProgressHistoryLabel", { label: historicalLabel })
          : t("taskProgressLabel")
      }
      data-attempt-id={attemptId}
      data-plan-revision={hasPlan && planRevision !== undefined ? planRevision : undefined}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-sm text-secondary",
        isFailed
          ? "border-danger/30 bg-danger-soft/30"
          : offline && (isRunning || isFinalizing)
            ? "border-amber/35 bg-amber-soft/30"
            : approvalPending && isRunning
              ? "border-amber/35 bg-amber-soft/30"
              : "border-hairline bg-subtle/50",
      )}
    >
      <Collapsible.Root open={hasPlan && open} onOpenChange={setOpen}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {showSpinner ? (
            <LoaderCircle
              aria-hidden
              className="size-3.5 shrink-0 text-sage motion-safe:animate-spin"
            />
          ) : offline && (isRunning || isFinalizing) ? (
            <WifiOff aria-hidden className="size-3.5 shrink-0 text-amber" />
          ) : isFailed ? (
            <AlertCircle aria-hidden className="size-3.5 shrink-0 text-danger" />
          ) : isStopped ? (
            <Square aria-hidden className="size-3 shrink-0 text-muted" />
          ) : approvalPending && isRunning ? (
            <CirclePause aria-hidden className="size-3.5 shrink-0 text-amber" />
          ) : allCompleted ? (
            <Check aria-hidden className="size-3.5 shrink-0 text-sage" />
          ) : (
            <Circle aria-hidden className="size-3 shrink-0 text-muted" />
          )}

          {hasPlan ? (
            <Collapsible.Trigger
              data-live-tasks=""
              className="group flex min-w-0 flex-1 items-center gap-2 rounded-sm py-0.5 text-left hover:text-primary focus-visible:outline-1 focus-visible:outline-offset-2"
            >
              {historicalLabel && (
                <span className="shrink-0 text-xs text-muted">{historicalLabel}</span>
              )}
              {collapsedAction && (
                <span className="min-w-0 truncate" title={collapsedAction}>
                  {collapsedAction}
                </span>
              )}
              <span
                className={cn(
                  "min-w-0 tabular-nums", isFailed ? "text-danger" : "text-primary",
                  collapsedAction && "shrink-0",
                )}
              >
                {summaryText}
              </span>
              <ChevronDown
                aria-hidden
                className="size-3.5 shrink-0 text-muted transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
              />
            </Collapsible.Trigger>
          ) : (
            <output className="min-w-0 flex-1 truncate text-primary">
              {historicalLabel ? `${historicalLabel} · ` : ""}
              {summaryText}
            </output>
          )}

          {/* Stop button lives strictly outside the collapse trigger */}
          {onStop && !offline && (isQueued || isRunning || isFinalizing) && !stopping && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={onStop}
              className="shrink-0"
            >
              {t("progressStop")}
            </Button>
          )}
        </div>

        {(isFailed || isStopped) && (errorReason || (onLocateFailure && failedStepNumber !== undefined)) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-5 text-xs">
            {errorReason && <span data-i18n-preserve className="text-danger">{errorReason}</span>}
            {onLocateFailure && failedStepNumber !== undefined && (
              <button
                type="button"
                onClick={onLocateFailure}
                className="rounded-sm text-danger underline underline-offset-2 hover:text-primary focus-visible:outline-1 focus-visible:outline-offset-1"
              >
                {t("taskProgressLocateStep", { step: failedStepNumber })}
              </button>
            )}
          </div>
        )}

        {hasPlan && (
          <CollapsiblePanel keepMounted>
            <ol className="mt-1.5 space-y-1 border-t border-hairline pt-1.5 pl-5 text-xs">
              {plan.map((item, idx) => (
                <li
                  key={`${planRevision ?? 0}-${idx}-${item.step}`}
                  className="flex items-start gap-2 break-words"
                >
                  <PlanStepIcon status={item.status} runActive={showSpinner} />
                  <span
                    data-i18n-preserve
                    className={cn(
                      "min-w-0 flex-1",
                      item.status === "completed" ? "text-secondary" : "text-primary",
                    )}
                  >
                    {item.step}
                  </span>
                  {item.status === "inProgress" && !showSpinner && (
                    <span
                      className={
                        isStopped || isFailed
                          ? "shrink-0 text-[11px] text-amber"
                          : "sr-only"
                      }
                    >
                      {approvalPending && isRunning
                        ? t("taskProgressWaitingStep")
                        : t("taskProgressIncompleteStep")}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </CollapsiblePanel>
        )}
      </Collapsible.Root>
    </section>
  );
}
