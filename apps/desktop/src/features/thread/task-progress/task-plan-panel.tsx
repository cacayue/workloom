import { Collapsible } from "@base-ui/react/collapsible";
import { ArrowRight, Check, ChevronDown, Circle, CircleDot, ListChecks } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import type { TaskProgressProjection } from "./derive-task-progress";

function useStatusLabel(projection: TaskProgressProjection): {
  text: string;
  extraText?: string | undefined;
  toneClass: string;
  showBar: boolean;
} {
  const { t } = useTranslation("workbench");
  const { state, primaryActiveStep, extraActiveCount, completedCount, totalCount } = projection;
  const counts = { done: completedCount, total: totalCount };

  switch (state) {
    case "succeeded":
      return { text: t("taskPlanEndedSucceeded", counts), toneClass: "text-sage", showBar: false };
    case "failed":
      return { text: t("taskPlanEndedFailed", counts), toneClass: "text-danger", showBar: false };
    case "cancelled":
      return { text: t("taskPlanEndedCancelled", counts), toneClass: "text-muted", showBar: false };
    case "unknown":
      return { text: t("taskOutcomeUnknown", counts), toneClass: "text-amber", showBar: false };
    case "interrupted":
      return { text: t("taskPlanEndedInterrupted", counts), toneClass: "text-amber", showBar: false };
    case "offline":
      return { text: t("taskPlanOffline"), toneClass: "text-amber", showBar: false };
    case "stopping":
      return { text: t("taskPlanStopping"), toneClass: "text-muted", showBar: false };
    case "held":
      return { text: t("taskPlanPaused"), toneClass: "text-muted", showBar: false };
    case "waitingApproval":
      return { text: t("taskPlanWaitingApproval"), toneClass: "text-amber", showBar: false };
    case "waitingInput":
      return { text: t("taskPlanWaitingInput"), toneClass: "text-amber", showBar: false };
    case "waitingRequest":
      return { text: t("taskPlanWaitingRequest"), toneClass: "text-amber", showBar: false };
    case "queued":
      return { text: t("taskPlanQueued"), toneClass: "text-muted", showBar: false };
    case "finalizing":
      return { text: t("taskPlanFinalizing"), toneClass: "text-amber", showBar: false };
    case "running": {
      if (primaryActiveStep) {
        return {
          text: primaryActiveStep,
          extraText: extraActiveCount > 0 ? t("taskPlanExtraActive", { count: extraActiveCount }) : undefined,
          toneClass: "text-secondary",
          showBar: true,
        };
      }
      return { text: "", toneClass: "text-secondary", showBar: true };
    }
  }
}

/**
 * Compact count + priority alert displayed inside the single top-right Overview trigger button.
 * Alerts (issue, approval, input, offline) always sit alongside the count and are never hidden by it.
 */
export function OverviewPlanBadge({
  projection,
  jobIssueCount = 0,
}: {
  projection: TaskProgressProjection;
  jobIssueCount?: number | undefined;
}) {
  const { t } = useTranslation("workbench");
  const showCount = projection.placement === "current" && projection.hasPlan;

  let alertText = "";
  let alertClass = "text-amber";
  if (jobIssueCount > 0) {
    alertText = t("taskPlanAlertIssue");
    alertClass = "text-danger";
  } else if (projection.priorityAlertKind === "approval") {
    alertText = t("taskPlanWaitingApprovalShort");
  } else if (projection.priorityAlertKind === "input") {
    alertText = t("taskPlanWaitingInputShort");
  } else if (projection.priorityAlertKind === "request") {
    alertText = t("taskPlanWaitingRequestShort");
  } else if (projection.priorityAlertKind === "offline") {
    alertText = t("taskPlanOfflineShort");
  }

  if (!showCount && !alertText) return null;

  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] leading-none">
      {showCount && (
        <span
          data-plan-badge=""
          className="font-semibold text-sage tabular-nums"
          aria-label={t("taskPlanProgressLabel", {
            done: projection.completedCount,
            total: projection.totalCount,
          })}
        >
          {t("taskPlanCount", {
            done: projection.completedCount,
            total: projection.totalCount,
          })}
        </span>
      )}
      {alertText && (
        <span data-plan-alert="" className={cn("font-medium", alertClass)}>
          {alertText}
        </span>
      )}
    </span>
  );
}

/**
 * Shared summary row for both the live Overview rail/popover and read-only Attempt history.
 * When open and running with no blocking alert, keeps the bar clean like approved overview.html.
 */
function TaskPlanSummary({
  projection,
  open,
  variant = "overview",
}: {
  projection: TaskProgressProjection;
  open: boolean;
  variant?: "overview" | "history" | undefined;
}) {
  const { t } = useTranslation("workbench");
  const status = useStatusLabel(projection);
  const percent =
    projection.totalCount > 0
      ? Math.round((projection.completedCount / projection.totalCount) * 100)
      : 0;

  const isHistory = variant === "history" || projection.terminal;
  const showLabel = isHistory || !status.showBar || !open;
  const showTrack = !isHistory && status.showBar;

  return (
    <>
      <ListChecks aria-hidden="true" className="size-4 shrink-0 text-primary" />
      <span className="shrink-0 font-semibold text-primary">{t("taskPlanTitle")}</span>
      {!isHistory && (
        <span className="shrink-0 text-[12px] text-muted tabular-nums">
          {t("taskPlanCount", {
            done: projection.completedCount,
            total: projection.totalCount,
          })}
        </span>
      )}
      {showTrack && (
        <span
          aria-hidden="true"
          className={cn(
            "h-[3px] min-w-8 flex-1 overflow-hidden rounded-full bg-hairline",
            !open && status.text && "hidden",
          )}
        >
          <span
            className="block h-full rounded-full bg-sage"
            style={{ width: `${percent}%` }}
          />
        </span>
      )}
      {showLabel && status.text ? (
        <span className="flex min-w-0 flex-1 items-baseline gap-1 text-[12px]">
          <span
            data-i18n-preserve={!isHistory && status.showBar ? "" : undefined}
            className={cn("min-w-0 truncate", status.toneClass)}
          >
            {status.text}
          </span>
          {status.extraText && (
            <span className="shrink-0 text-muted tabular-nums">{status.extraText}</span>
          )}
        </span>
      ) : (
        !showTrack && <span className="flex-1" />
      )}
      <ChevronDown
        aria-hidden="true"
        className={cn("motion-chevron size-4 shrink-0 text-secondary", open && "rotate-180")}
      />
    </>
  );
}

/**
 * Shared ordered step list for both live Overview and read-only Attempt history.
 * Never fabricates priority badges; wraps long step text cleanly without horizontal overflow.
 */
function TaskPlanList({
  projection,
  maxHeightClass,
}: {
  projection: TaskProgressProjection;
  maxHeightClass?: string | undefined;
}) {
  const { t } = useTranslation("workbench");

  return (
    <ol
      data-plan-list=""
      className={cn(
        "space-y-0.5 text-[13px] leading-[1.45]",
        maxHeightClass && `overflow-y-auto pr-1 pb-1 ${maxHeightClass}`,
      )}
    >
      {projection.plan.map((item, index) => {
        const isCompleted = item.status === "completed";
        const isActive = item.status === "inProgress" && !projection.terminal;
        const srStatus = isCompleted
          ? t("taskPlanStepCompleted")
          : isActive
            ? t("taskPlanStepActive")
            : projection.terminal && item.status === "inProgress"
              ? t("taskPlanStepStopped")
              : t("taskPlanStepPending");

        return (
          <li
            key={`${index}-${item.step}`}
            data-step-status={item.status}
            className={cn(
              "flex min-h-[30px] items-start gap-2.5 py-1",
              isCompleted && "text-muted",
              isActive && "font-semibold text-signal",
              !isCompleted && !isActive && "text-primary",
            )}
          >
            {isCompleted ? (
              <Check aria-hidden="true" className="mt-[2px] size-4 shrink-0 text-sage" />
            ) : isActive ? (
              <CircleDot
                aria-hidden="true"
                className={cn(
                  "mt-[2px] size-4 shrink-0 text-signal",
                  projection.canAnimate && "motion-pulse",
                )}
              />
            ) : (
              <Circle aria-hidden="true" className="mt-[2px] size-4 shrink-0 text-muted opacity-45" />
            )}
            <span className="sr-only">{srStatus}: </span>
            <span data-i18n-preserve className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {item.step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Shared disclosure panel wrapping TaskPlanSummary + TaskPlanList.
 * Pure controlled disclosure: parent owns open/close state so manual choices persist per attempt.
 */
export function TaskPlanPanel({
  projection,
  open,
  onOpenChange,
  variant = "overview",
  onLocateRequest,
  className,
  listMaxHeightClass,
}: {
  projection: TaskProgressProjection;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  variant?: "overview" | "history" | undefined;
  onLocateRequest?: (() => void) | undefined;
  className?: string | undefined;
  listMaxHeightClass?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  if (!projection.hasPlan) return null;

  const isHistory = variant === "history";

  return (
    <section
      data-task-plan-panel={variant}
      data-plan-state={projection.state}
      className={cn(
        isHistory
          ? "overflow-hidden rounded-[13px] border border-hairline bg-surface"
          : "w-full",
        className,
      )}
    >
      <Collapsible.Root open={open} onOpenChange={onOpenChange}>
        <Collapsible.Trigger
          data-plan-toggle=""
          aria-label={open ? t("taskPlanCollapse") : t("taskPlanExpand")}
          className={cn(
            "motion-interactive flex w-full cursor-pointer items-center gap-[7px] text-left text-[13px] hover:bg-hover focus-visible:outline-1.5 focus-visible:outline-offset-[-2px] focus-visible:outline-signal",
            isHistory
              ? cn("px-[15px] py-[11px]", open ? "rounded-t-[13px]" : "rounded-[13px]")
              : cn("rounded-t-[16px]", open ? "px-[13px] pb-[10px] pt-[15px]" : "px-[13px] py-[12px]"),
          )}
        >
          <TaskPlanSummary projection={projection} open={open} variant={variant} />
        </Collapsible.Trigger>
        <CollapsiblePanel>
          <div className={cn(isHistory ? "px-[15px] pb-2" : "px-[13px] pb-[10px]")}>
            <TaskPlanList
              projection={projection}
              maxHeightClass={listMaxHeightClass ?? "max-h-[min(35vh,320px)]"}
            />
            {!isHistory && projection.needsRequestJump && onLocateRequest && (
              <div className="mt-1.5 border-t border-hairline pt-2">
                <button
                  type="button"
                  data-locate-request=""
                  onClick={onLocateRequest}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-[12px] font-medium text-amber hover:underline focus-visible:outline-1.5 focus-visible:outline-offset-2 focus-visible:outline-signal"
                >
                  {t("taskPlanLocateRequest")}
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        </CollapsiblePanel>
      </Collapsible.Root>
    </section>
  );
}
