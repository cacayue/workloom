import { Collapsible } from "@base-ui/react/collapsible";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Circle,
  CirclePause,
  LoaderCircle,
  Square,
} from "lucide-react";
import type { LivePlan } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";

export type TaskRunStatus = "running" | "finalizing" | "succeeded" | "failed" | "stopped";

function PlanStepIcon({
  status,
  runActive,
}: {
  status: LivePlan[number]["status"];
  runActive: boolean;
}) {
  if (status === "completed") {
    return (
      <>
        <Check className="mt-0.5 size-3.5 shrink-0 text-sage" aria-hidden />
        <span className="sr-only">已完成</span>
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
        <span className="sr-only">进行中</span>
      </>
    );
  }
  if (status === "inProgress") {
    return <CirclePause className="mt-0.5 size-3.5 shrink-0 text-amber" aria-hidden />;
  }
  return (
    <>
      <Circle className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
      <span className="sr-only">待处理</span>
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
  latestActivity,
  errorReason,
  open,
  onOpenChange,
  onStop,
  onLocateFailure,
  historicalLabel,
}: {
  attemptId: string;
  plan: LivePlan;
  planRevision: number;
  runStatus: TaskRunStatus;
  approvalPending: boolean;
  latestActivity: string;
  errorReason?: string | undefined;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  onStop?: (() => void) | undefined;
  onLocateFailure?: (() => void) | undefined;
  historicalLabel?: string | undefined;
}) {
  const hasPlan = plan.length > 0;
  const completedCount = plan.filter((item) => item.status === "completed").length;
  const allCompleted = hasPlan && completedCount === plan.length;
  const activeStep = plan.find((item) => item.status === "inProgress");
  const isRunning = runStatus === "running";
  const isFinalizing = runStatus === "finalizing";
  const isStopped = runStatus === "stopped";
  const isFailed = runStatus === "failed";
  const showSpinner = (isRunning || isFinalizing) && !approvalPending;

  let summaryText: string;
  let collapsedAction: string | undefined;
  if (!hasPlan) {
    summaryText = isRunning
      ? latestActivity
      : isFinalizing
        ? "正在收尾"
        : isStopped
          ? "已停止"
          : isFailed
            ? "执行失败"
            : "已完成";
  } else if (approvalPending && isRunning) {
    summaryText = `等待确认 · 已完成 ${completedCount}/${plan.length}`;
  } else if (isStopped) {
    summaryText = `已停止 · 已完成 ${completedCount}/${plan.length}`;
  } else if (isFailed) {
    summaryText = `执行失败 · 已完成 ${completedCount}/${plan.length}`;
  } else if (allCompleted && isFinalizing) {
    summaryText = `已完成 ${completedCount}/${plan.length} 项任务 · 收尾中`;
  } else if (allCompleted || runStatus === "succeeded") {
    summaryText = `已完成 ${completedCount}/${plan.length} 项任务`;
  } else {
    if (!open) collapsedAction = activeStep?.step ?? latestActivity;
    summaryText = `已完成 ${completedCount}/${plan.length}`;
  }

  return (
    <section
      aria-label={historicalLabel ? `${historicalLabel}任务清单` : "当前任务进度"}
      data-attempt-id={attemptId}
      data-plan-revision={hasPlan ? planRevision : undefined}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-sm text-secondary",
        isFailed
          ? "border-danger/30 bg-danger-soft/30"
          : approvalPending && isRunning
            ? "border-amber/35 bg-amber-soft/30"
            : "border-hairline bg-subtle/50",
      )}
    >
      <Collapsible.Root open={hasPlan && open} onOpenChange={onOpenChange}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {showSpinner ? (
            <LoaderCircle
              aria-hidden
              className="size-3.5 shrink-0 text-sage motion-safe:animate-spin"
            />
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
                <span className="shrink-0 text-xs text-muted">
                  {historicalLabel}
                </span>
              )}
              {collapsedAction && <span className="min-w-0 truncate" title={collapsedAction}>{collapsedAction}</span>}
              <span className={cn("min-w-0 tabular-nums text-primary", collapsedAction && "shrink-0")}>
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
          {onStop && (isRunning || isFinalizing) && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={onStop}
              className="shrink-0"
            >
              停止
            </Button>
          )}
        </div>

        {(isFailed || isStopped) && (errorReason || onLocateFailure) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-5 text-xs">
            {errorReason && <span className="text-danger">{errorReason}</span>}
            {onLocateFailure && (
              <button
                type="button"
                onClick={onLocateFailure}
                className="rounded-sm text-danger underline underline-offset-2 hover:text-primary focus-visible:outline-1 focus-visible:outline-offset-1"
              >
                定位第 5 步失败
              </button>
            )}
          </div>
        )}

        {hasPlan && (
          <CollapsiblePanel keepMounted>
            <ol className="mt-1.5 space-y-1 border-t border-hairline pt-1.5 pl-5 text-xs">
              {plan.map((item, idx) => (
                <li key={`${planRevision}-${idx}-${item.step}`} className="flex items-start gap-2 break-words">
                  <PlanStepIcon status={item.status} runActive={showSpinner} />
                  <span
                    className={cn(
                      "min-w-0 flex-1",
                      item.status === "completed" ? "text-secondary" : "text-primary",
                    )}
                  >
                    {item.step}
                  </span>
                  {item.status === "inProgress" && !showSpinner && (
                    <span className={isStopped || isFailed ? "shrink-0 text-[11px] text-amber" : "sr-only"}>
                      {approvalPending && isRunning ? "等待确认" : "未完成"}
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
