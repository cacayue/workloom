import { actionLabel } from "./review-actions";
import { Collapsible } from "@base-ui/react/collapsible";
import { ArrowUpRight, AlertCircle, Check, ChevronDown, ChevronRight, ListChecks, LoaderCircle, ShieldCheck, Users } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { StatusDot } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { ExecutionToolRef, LivePlan, ThreadToolCall } from "@workloom/contracts";
import { Children, createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RevealFold } from "./assistant-turn-footer";
import { CommandReading } from "./command-reading";
import {
  collectOutcomeCallSets,
  executionToolRefKey,
  outcomeLabelText,
  outcomeReasonText,
  outcomeStatusText,
  type RunExecutionOutcome,
} from "./execution-outcomes";
import type { TaskRunStatus } from "./task-progress-card";

export interface FocusStepTarget {
  readonly toolCallId?: string | undefined;
  readonly attemptId?: string | undefined;
  readonly providerTurnId?: string | undefined;
  readonly importBatch?: string | null | undefined;
}

export interface FocusStepRequest extends FocusStepTarget {
  readonly stepNumber: number;
  readonly seq: number;
}

export type ProcessTraceEntry =
  | {
      readonly id: string;
      readonly kind: "call";
      readonly stepNumber: number;
      readonly call: ThreadToolCall;
      readonly attemptId?: string | undefined;
    }
  | {
      readonly id: string;
      readonly kind: "reasoning";
      readonly node: ReactNode;
    }
  | {
      readonly id: string;
      readonly kind: "boundary";
      readonly boundaryKind: "approval" | "member";
      readonly label: string;
    };

type GroupedItem =
  | { kind: "boundary"; entry: Extract<ProcessTraceEntry, { kind: "boundary" }> }
  | { kind: "reasoning"; entry: Extract<ProcessTraceEntry, { kind: "reasoning" }> }
  | {
      kind: "group";
      key: string;
      name: string;
      actionKind: ThreadToolCall["actionKind"];
      items: { stepNumber: number; call: ThreadToolCall; attemptId?: string | undefined }[];
    };

function actionGroupLabel(
  name: string,
  actionKind: ThreadToolCall["actionKind"],
  t: ReturnType<typeof useTranslation<"workbench">>["t"],
): string {
  const kind = actionKind ?? name;
  if (kind === "read") return t("processActionRead");
  if (kind === "command" || kind === "bash") return t("processActionBash");
  if (kind === "edit") return t("processActionEdit");
  if (kind === "write") return t("processActionWrite");
  if (kind === "search") return t("processActionSearch");
  if (kind === "web") return t("processActionWeb");
  if (kind === "mcp") return t("processActionMcp");
  return name;
}

function groupTraceEntries(entries: readonly ProcessTraceEntry[]): GroupedItem[] {
  const result: GroupedItem[] = [];
  for (const entry of entries) {
    if (entry.kind === "boundary") {
      result.push({ kind: "boundary", entry });
      continue;
    }
    if (entry.kind === "reasoning") {
      result.push({ kind: "reasoning", entry });
      continue;
    }
    const { call, stepNumber, attemptId } = entry;
    const last = result.at(-1);
    const prevEntry = last?.kind === "group" ? last.items.at(-1) : undefined;
    const prev = prevEntry?.call;
    // Never merge across attempts, declined, reasoning, approval, or member boundaries.
    const canMerge =
      last?.kind === "group" &&
      prev &&
      prevEntry.attemptId === attemptId &&
      prev.name === call.name &&
      prev.providerTurnId === call.providerTurnId &&
      (prev.status === "completed" || prev.status === "failed") &&
      (call.status === "completed" || call.status === "failed" || call.status === "running");
    if (canMerge) {
      last.items.push({ stepNumber, call, attemptId });
    } else {
      result.push({
        kind: "group",
        key: entry.id,
        name: call.name,
        actionKind: call.actionKind,
        items: [{ stepNumber, call, attemptId }],
      });
    }
  }
  return result;
}

export const OutputScope = createContext<string | undefined>(undefined);

function CallDetailsRow({
  expanded,
  live,
  stepNumber,
  call,
  attemptId,
  outcomeState,
}: {
  expanded: boolean;
  live: boolean;
  stepNumber: number;
  call: ThreadToolCall;
  attemptId?: string | undefined;
  outcomeState?: "blocked" | "recovered" | "plain" | undefined;
}) {
  const { t } = useTranslation("workbench");
  const scope = useContext(OutputScope);
  const [openedIn, setOpenedIn] = useState<string>();
  // Only the mounted, disclosed row owns the live output. The history record
  // may deliberately contain just an exit code; never enrich it or its cache.
  const [held, setHeld] = useState<{ scope: string; turn: string; output: string; truncated?: boolean | undefined }>();
  const visible = expanded && scope && openedIn === scope;
  if (openedIn && !visible) setOpenedIn(undefined);
  const output = call.detail?.output;
  if (visible && live && output && (held?.output !== output || held.scope !== scope || held.turn !== call.providerTurnId || held.truncated !== call.detail?.outputTruncated)) {
    setHeld({ scope, turn: call.providerTurnId, output, truncated: call.detail?.outputTruncated });
  } else if (held && (!visible || held.scope !== scope || held.turn !== call.providerTurnId || output !== undefined && !live)) {
    setHeld(undefined);
  }
  const detail = held && output === undefined && call.detail
    ? { ...call.detail, output: held.output, ...(held.truncated !== undefined && { outputTruncated: held.truncated }) }
    : call.detail;
  const isBlockedFailure = call.status === "failed" && outcomeState === "blocked";
  const isRecovered = outcomeState === "recovered" || (outcomeState === undefined && call.readRecovered === true);
  const isCommand = call.actionKind === "command" || detail?.command !== undefined;
  const label = actionLabel(call, t);
  const file = call.target?.split(/[/\\]/).at(-1);
  const asCode = file && label.endsWith(file);
  const hasDetail = detail && (detail.errorSummary || detail.inputSummary?.trim() || detail.command?.trim() || detail.output?.trim()
    || detail.diff?.trim() || detail.additions !== undefined || detail.deletions !== undefined || detail.exitCode !== undefined || detail.files?.length);
  const attributes = {
    "data-call": call.toolCallId,
    "data-attempt-id": attemptId,
    "data-provider-turn-id": call.providerTurnId,
    "data-import-batch": call.importBatch ?? "",
    "data-step-number": stepNumber,
    "data-find-item": `tool_call:${call.toolCallId}`,
  };
  const row = <>
        <span className="shrink-0 tabular-nums text-muted">
          {t("processStepNumber", { step: stepNumber })}
        </span>
        <span data-i18n-preserve className="min-w-0 truncate text-primary" title={label}>
          {asCode ? <>{label.slice(0, -file.length)}<code className="rounded-sm bg-subtle px-1 font-mono-code">{file}</code></> : label}
        </span>
        {call.status === "failed" && (
          <>
            <AlertCircle aria-label={t("processStatusFailed")} className={cn("ml-auto size-3.5 shrink-0", isBlockedFailure ? "text-danger" : "text-muted")} />
            {isRecovered && <span className="text-muted">{t("outcomeRecoveredTag")}</span>}
          </>
        )}
        {call.status === "declined" && (
          <span className="ml-auto shrink-0 text-muted">{t("processStatusStopped")}</span>
        )}
        {call.status === "running" && (
          <span className="ml-auto shrink-0 text-sage">{t("processStatusRunning")}</span>
        )}
        {call.status === "failed" && !hasDetail && <span className="text-muted">{t("processMissingDetail")}</span>}
  </>;
  if (!hasDetail) return (
    <div {...attributes} tabIndex={-1} className="flex items-center gap-2 rounded-sm px-2 py-1 text-xs focus-visible:outline-1">
      {row}
    </div>
  );
  return (
    <details className="review-fold" {...attributes} onToggle={event => setOpenedIn(event.currentTarget.open ? scope : undefined)}>
      <summary className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-xs hover:bg-subtle focus-visible:outline-1 focus-visible:outline-offset-1">
        {row}
      </summary>
      <div className="mt-1 space-y-1.5 rounded-md border border-hairline bg-subtle px-3 py-2 text-xs">
        {call.status === "failed" && <p className="text-secondary">{t("processStatusFailed")}</p>}
        {(detail.additions !== undefined || detail.deletions !== undefined) && <p className="tabular-nums">
          {detail.additions !== undefined && `+${detail.additions} `}
          {detail.deletions !== undefined && `−${detail.deletions}`}
        </p>}
        {detail.files?.map(file => <p key={file.path} className="break-all">{file.path}</p>)}
        {detail?.inputSummary && (
          <p data-i18n-preserve className="text-secondary">
            <span className="text-muted">{t("processInputLabel")}</span>
            {detail.inputSummary}
          </p>
        )}
        {isCommand ? <CommandReading detail={detail} status={call.status} /> : <>
          {detail.errorSummary && <p className={isBlockedFailure ? "text-danger" : "text-secondary"}>{t("processErrorSummary")}: {detail.errorSummary}</p>}
          {detail.outputTruncated && <p className="text-muted">{t("processOutputTail")}</p>}
          {detail.output && (
            <pre
              data-i18n-preserve
              className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono-code text-[11px] text-primary"
            >
              {detail.output}
            </pre>
          )}
        </>}
        {detail?.diff && (
          <pre
            data-i18n-preserve
            className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono-code text-[11px] text-secondary"
          >
            {detail.diff}
          </pre>
        )}
        {!isCommand && detail.exitCode !== undefined && (
          <p className={cn("tabular-nums", detail.exitCode !== 0 && isBlockedFailure ? "text-danger" : "text-muted")}>
            {t("exitCode", { code: detail.exitCode })}
          </p>
        )}
      </div>
    </details>
  );
}

export function ProcessTrace({
  headerAction,
  compact = false,
  liveAttempt,
  entries,
  durationLabel,
  runStatus,
  approvalPending,
  stopping = false,
  offline = false,
  latestActionText,
  livePlan,
  settledPlan,
  liveTool,
  onOpenReview,
  expanded,
  onExpandedChange,
  focusStepRequest,
  onFocusStep,
  deferred = false,
  loadingDetails = false,
  extraFooter,
  threadId,
  runId,
  runOutcome,
}: {
  compact?: boolean;
  liveAttempt?: string | undefined;
  entries: readonly ProcessTraceEntry[];
  durationLabel: ReactNode;
  runStatus: TaskRunStatus;
  approvalPending: boolean;
  stopping?: boolean | undefined;
  offline?: boolean | undefined;
  latestActionText: string;
  livePlan?: LivePlan | undefined;
  settledPlan?: LivePlan | undefined;
  liveTool?: ThreadToolCall | undefined;
  onOpenReview?: (() => void) | undefined;
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
  focusStepRequest: FocusStepRequest | null;
  onFocusStep: (stepNumber: number, target?: FocusStepTarget) => void;
  deferred?: boolean | undefined;
  loadingDetails?: boolean | undefined;
  extraFooter?: ReactNode;
  headerAction?: ReactNode;
  threadId?: string | undefined;
  runId?: string | undefined;
  runOutcome?: RunExecutionOutcome | undefined;
}) {
  const { t } = useTranslation("workbench");
  const listRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [planOpen, setPlanOpen] = useState(false);
  const [focusMissingSeq, setFocusMissingSeq] = useState<number | null>(null);
  const callSets = useMemo(() => collectOutcomeCallSets(runOutcome), [runOutcome]);
  const callOutcomeState = (call: ThreadToolCall, attemptId: string | undefined): "blocked" | "recovered" | "plain" | undefined => {
    if (!runOutcome || !threadId || !runId || !attemptId) return undefined;
    const key = executionToolRefKey({
      threadId,
      runId,
      attemptId,
      providerTurnId: call.providerTurnId,
      ...(call.importBatch !== undefined && { importBatch: call.importBatch }),
      toolCallId: call.toolCallId,
    });
    if (callSets.blocked.has(key)) return "blocked";
    if (callSets.recovered.has(key)) return "recovered";
    return "plain";
  };
  const failedSteps = useMemo(
    () =>
      entries
        .filter(
          (entry): entry is Extract<ProcessTraceEntry, { kind: "call" }> =>
            entry.kind === "call" && entry.call.status === "failed",
        )
        .map((entry) => ({
          recovered: entry.call.readRecovered,
          stepNumber: entry.stepNumber,
          toolCallId: entry.call.toolCallId,
          attemptId: entry.attemptId,
          providerTurnId: entry.call.providerTurnId,
          importBatch: entry.call.importBatch ?? null,
        })),
    [entries],
  );
  const callCount = useMemo(
    () => entries.filter((entry) => entry.kind === "call").length,
    [entries],
  );
  const hasSettledPlan = Boolean(settledPlan?.length);
  const expandable = entries.length > 0 || hasSettledPlan || Boolean(onOpenReview) || Children.toArray(extraFooter).length > 0 || deferred;
  const [hasOpened, setHasOpened] = useState(false);
  // A kept-mounted Base UI panel measures its animation even when first
  // rendered closed. Keep nested disclosure state only after the first reveal.
  if (expandable && expanded && !hasOpened) setHasOpened(true);
  const isActive = (runStatus === "running" || runStatus === "finalizing") && !stopping && !offline;
  const showSweep = isActive && !approvalPending;
  const history = compact && (runStatus === "succeeded" || runStatus === "failed" || runStatus === "stopped");
  const activeLivePlan = !history && livePlan?.length ? livePlan : undefined;
  const activeLivePlanDone = activeLivePlan ? activeLivePlan.filter(item => item.status === "completed").length : 0;
  const activeLivePlanStep = activeLivePlan?.find(item => item.status === "inProgress") ?? activeLivePlan?.find(item => item.status === "pending");
  const settledDone = settledPlan ? settledPlan.filter(item => item.status === "completed").length : 0;
  const blockedOutcomes = runOutcome?.outcomes.filter(item => item.status === "blocked") ?? [];
  const unverifiedOutcomes = runOutcome?.outcomes.filter(item => item.status === "unverified") ?? [];
  const retryingOutcomes = runOutcome?.outcomes.filter(item => item.retrying && item.status !== "blocked" && item.status !== "unverified") ?? [];
  const plainFailedCount = runOutcome ? runOutcome.counts.failedCalls : failedSteps.length;
  const firstFailed = failedSteps[0];
  const locateRef = (ref: ExecutionToolRef) => {
    setFocusMissingSeq(null);
    onFocusStep(0, {
      toolCallId: ref.toolCallId,
      attemptId: ref.attemptId,
      providerTurnId: ref.providerTurnId,
      importBatch: ref.importBatch ?? null,
    });
  };
  const focusMissing = focusStepRequest !== null && focusMissingSeq === focusStepRequest.seq;

  useEffect(() => {
    if (!focusStepRequest || !expanded || deferred || loadingDetails) return;
    const id = requestAnimationFrame(() => {
      const container = listRef.current;
      if (!container) {
        setFocusMissingSeq(focusStepRequest.seq);
        return;
      }
      // A delayed history page can change step numbers. Never substitute another attempt, turn, or import batch.
      const details = Array.from(container.querySelectorAll<HTMLElement>("[data-call]")).find(el => {
        if (el.dataset.attemptId !== focusStepRequest.attemptId) return false;
        if (focusStepRequest.providerTurnId !== undefined && el.dataset.providerTurnId !== focusStepRequest.providerTurnId) return false;
        if (focusStepRequest.importBatch !== undefined && (el.dataset.importBatch ?? "") !== (focusStepRequest.importBatch ?? "")) return false;
        return focusStepRequest.toolCallId !== undefined
          ? el.dataset.call === focusStepRequest.toolCallId
          : el.dataset.stepNumber === String(focusStepRequest.stepNumber);
      });
      if (!details) {
        setFocusMissingSeq(focusStepRequest.seq);
        return;
      }
      setFocusMissingSeq(null);
      if (details instanceof HTMLDetailsElement) details.open = true;
      const parentGroup = details.parentElement?.closest("details");
      if (parentGroup) parentGroup.open = true;
      details.scrollIntoView({ block: "nearest" });
      (details.querySelector("summary") ?? details).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [focusStepRequest, expanded, deferred, loadingDetails, entries]);

  const headerContent = history ? (
    <>
      {runStatus === "failed" && <StatusDot tone="danger" />}
      <span className="text-[13px] tabular-nums">{durationLabel}</span>
    </>
  ) : (
    <>
      <StatusDot
        tone={
          runStatus === "failed"
            ? "danger"
            : offline || (approvalPending && runStatus === "running")
              ? "amber"
              : isActive
                ? "sage"
                : "muted"
        }
        pulse={showSweep}
      />
      {compact ? durationLabel : <span className="tabular-nums">{durationLabel}</span>}
      {!compact && callCount > 0 && (
        <span className="text-xs text-muted tabular-nums">
          · {t("processStepsCount", { count: callCount })}
        </span>
      )}
    </>
  );

  return (
    <div data-process-trace="" className={compact ? "text-[13px] text-muted" : "border-b border-hairline pb-2 text-sm text-secondary"}>
      <div>
        <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", compact && "mb-2 border-b border-hairline pb-2")}>
          {expandable ? (
            <button type="button" aria-expanded={expanded} aria-controls={hasOpened ? panelId : undefined}
              style={compact && !history ? { width: "100%", minWidth: 0 } : undefined} onClick={() => onExpandedChange(!expanded)} className="group inline-flex min-h-6 items-center gap-1.5 rounded-sm py-0.5 text-left text-[13px] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue">
              {headerContent}
              <ChevronRight
                aria-hidden
                className="size-3.5 shrink-0 text-muted transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none"
              />
            </button>
          ) : (
            <span style={compact && !history ? { width: "100%", minWidth: 0 } : undefined} className="inline-flex min-h-6 items-center gap-1.5 py-0.5 text-[13px]">
              {headerContent}
            </span>
          )}

          {headerAction && <div className="ml-auto min-w-0">{headerAction}</div>}
          {blockedOutcomes.map(outcome => (
            outcome.location ? (
              <button
                key={`${outcome.goal.goalId}:${outcome.goal.targetVersion}`}
                type="button"
                onClick={() => locateRef(outcome.location!)}
                className={cn("inline-flex min-h-6 items-center gap-1 rounded-sm px-1.5 text-xs text-danger hover:bg-danger-soft/60 focus-visible:outline-1 focus-visible:outline-offset-1", history && "basis-full justify-start")}
              >
                <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                <span>{outcomeStatusText(outcome, t)} · {outcomeLabelText(outcome.goal.label, t)} · {outcomeReasonText(outcome.reason, t)}</span>
              </button>
            ) : (
              <span
                key={`${outcome.goal.goalId}:${outcome.goal.targetVersion}`}
                className={cn("inline-flex min-h-6 items-center gap-1 px-1.5 text-xs text-danger", history && "basis-full justify-start")}
              >
                <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                <span>{outcomeStatusText(outcome, t)} · {outcomeLabelText(outcome.goal.label, t)} · {outcomeReasonText(outcome.reason, t)}</span>
              </span>
            )
          ))}
          {unverifiedOutcomes.map(outcome => (
            outcome.location ? (
              <button
                key={`${outcome.goal.goalId}:${outcome.goal.targetVersion}`}
                type="button"
                onClick={() => locateRef(outcome.location!)}
                className={cn("inline-flex min-h-6 items-center gap-1 rounded-sm px-1.5 text-xs text-amber hover:bg-amber-soft/50 focus-visible:outline-1 focus-visible:outline-offset-1", history && "basis-full justify-start")}
              >
                <span>{outcomeStatusText(outcome, t)} · {outcomeLabelText(outcome.goal.label, t)} · {outcomeReasonText(outcome.reason, t)}</span>
              </button>
            ) : (
              <span
                key={`${outcome.goal.goalId}:${outcome.goal.targetVersion}`}
                className={cn("inline-flex min-h-6 items-center gap-1 px-1.5 text-xs text-amber", history && "basis-full justify-start")}
              >
                <span>{outcomeStatusText(outcome, t)} · {outcomeLabelText(outcome.goal.label, t)} · {outcomeReasonText(outcome.reason, t)}</span>
              </span>
            )
          ))}
          {retryingOutcomes.map(outcome => (
            <span
              key={`${outcome.goal.goalId}:${outcome.goal.targetVersion}`}
              className="inline-flex min-h-6 items-center gap-1 px-1.5 text-xs text-secondary"
            >
              {t("outcomeStatusRetrying")} · {outcomeLabelText(outcome.goal.label, t)}
            </span>
          ))}
          {focusMissing && (
            <output className="basis-full text-xs text-secondary">{t("outcomeDetailUnavailable")}</output>
          )}
        </div>

        {activeLivePlan && (
          <Collapsible.Root open={planOpen} onOpenChange={setPlanOpen} className="my-1">
            <Collapsible.Trigger
              data-live-tasks=""
              className="group inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-md py-0.5 text-left text-[13px] text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
            >
              <ListChecks className="size-4 shrink-0" aria-hidden="true" />
              <span className="shrink-0 tabular-nums">
                {t("progressTasks")} {activeLivePlanDone}/{activeLivePlan.length}
              </span>
              {activeLivePlanStep && (
                <span data-i18n-preserve className="min-w-0 truncate">· {activeLivePlanStep.step}</span>
              )}
              <ChevronRight
                className={cn(
                  "size-3.5 shrink-0 transition-transform motion-reduce:transition-none",
                  planOpen && "rotate-90",
                )}
                aria-hidden="true"
              />
            </Collapsible.Trigger>
            <CollapsiblePanel className="mt-1.5 pl-6">
              <ol className="space-y-1 text-[13px] text-secondary">
                {activeLivePlan.map((item, idx) => (
                  <li key={`${idx}:${item.step}`} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 w-4 shrink-0 text-center text-xs leading-4",
                        item.status === "completed" ? "text-sage" : item.status === "inProgress" ? "text-blue" : "text-muted",
                      )}
                    >
                      {item.status === "completed" ? "✓" : item.status === "inProgress" ? "◉" : "○"}
                    </span>
                    <span className={cn("min-w-0 break-words", item.status === "completed" ? "text-secondary" : "text-primary")}>
                      {item.step}
                    </span>
                  </li>
                ))}
              </ol>
            </CollapsiblePanel>
          </Collapsible.Root>
        )}

        {!history && liveTool && !approvalPending && (
          <div className="my-0.5 flex min-h-7 items-center gap-2 py-0.5 text-[13px] text-muted">
            <LoaderCircle className={cn("size-3.5 shrink-0 text-sage", showSweep && "motion-safe:animate-spin")} aria-hidden="true" />
            <span data-i18n-preserve title={actionLabel(liveTool, t)} className={cn("min-w-0 truncate", showSweep && "review-action")}>
              {actionLabel(liveTool, t)}
            </span>
          </div>
        )}

        {!liveTool && !approvalPending && latestActionText && (
          <div className="mt-1 flex min-w-0 items-center gap-2 text-xs text-secondary">
            <span
              data-i18n-preserve
              title={latestActionText}
              className={cn("min-w-0 truncate", showSweep && "review-action")}
            >
              {latestActionText}
            </span>
          </div>
        )}

        {expandable && (expanded || hasOpened) && (
          <Collapsible.Root open={expanded} onOpenChange={onExpandedChange}>
            <CollapsiblePanel id={panelId} keepMounted>
              <div
                ref={listRef}
                className="mt-2 space-y-2 border-l border-tree-guide pl-2.5 text-xs text-secondary"
                aria-label={t("processTraceLabel")}
              >
                {history && (settledPlan?.length || callCount > 0) && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    {settledPlan?.length ? (
                      <span className="tabular-nums">
                        {t(
                          runStatus === "failed" || runStatus === "stopped"
                            ? "processTaskStoppedSummary"
                            : settledDone < settledPlan.length
                              ? "processTaskActiveSummary"
                              : "processTaskCompletedSummary",
                          { done: settledDone, total: settledPlan.length },
                        )}
                      </span>
                    ) : (
                      <span className="tabular-nums">
                        {t("processStepsTotal", { count: callCount })}
                      </span>
                    )}
                  </div>
                )}
                {history && settledPlan && settledPlan.length > 0 && (
                  <ol className="space-y-1 text-[13px] text-secondary">
                    {settledPlan.map((item, idx) => (
                      <li key={`${idx}:${item.step}`} className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-0.5 w-4 shrink-0 text-center text-xs leading-4",
                            item.status === "completed" ? "text-sage" : item.status === "inProgress" ? "text-blue" : "text-muted",
                          )}
                        >
                          {item.status === "completed" ? "✓" : item.status === "inProgress" ? "◉" : "○"}
                        </span>
                        <span className={cn("min-w-0 break-words", item.status === "completed" ? "text-secondary" : "text-primary")}>
                          {item.step}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
                {firstFailed && (
                  <button
                    type="button"
                    onClick={() =>
                      onFocusStep(firstFailed.stepNumber, {
                        toolCallId: firstFailed.toolCallId,
                        attemptId: firstFailed.attemptId,
                        providerTurnId: firstFailed.providerTurnId,
                        importBatch: firstFailed.importBatch,
                      })
                    }
                    className="inline-flex min-h-6 items-center gap-1 rounded-sm px-1.5 text-xs text-muted hover:bg-subtle focus-visible:outline-1 focus-visible:outline-offset-1"
                  >
                    <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                    <span className="tabular-nums">
                      {t("processFailuresLocate", {
                        count: plainFailedCount,
                        step: firstFailed.stepNumber,
                      })}
                    </span>
                  </button>
                )}
                {groupTraceEntries(entries).map((item) => {
                  if (item.kind === "boundary") {
                    const isApproval = item.entry.boundaryKind === "approval";
                    const Icon = isApproval ? ShieldCheck : Users;
                    return (
                      <div
                        key={item.entry.id}
                        role="note"
                        className={cn(
                          "my-1.5 flex items-center gap-1.5 rounded-sm px-2 py-1 text-[11px]",
                          isApproval ? "bg-amber-soft/50 text-amber" : "bg-subtle text-secondary",
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden />
                        <span data-i18n-preserve>{item.entry.label}</span>
                      </div>
                    );
                  }
                  if (item.kind === "reasoning") {
                    return (
                      <div data-find-item={item.entry.id} key={item.entry.id}>
                        {item.entry.node}
                      </div>
                    );
                  }
                  const first = item.items[0]!;
                  const last = item.items.at(-1)!;
                  if (item.items.length === 1) {
                    return (
                      <CallDetailsRow
                        key={item.key}
                        expanded={expanded}
                        live={!!liveAttempt && liveAttempt === first.attemptId}
                        stepNumber={first.stepNumber}
                        call={first.call}
                        attemptId={first.attemptId}
                        outcomeState={callOutcomeState(first.call, first.attemptId)}
                      />
                    );
                  }
                  return (
                    <details className="review-fold" key={item.key}>
                      <summary className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 hover:bg-subtle focus-visible:outline-1 focus-visible:outline-offset-1">
                        <span className="w-16 shrink-0 tabular-nums text-muted">
                          {t("processStepRange", {
                            from: first.stepNumber,
                            to: last.stepNumber,
                          })}
                        </span>
                        <span className="text-primary">
                          {actionGroupLabel(item.name, item.actionKind, t)}
                        </span>
                        {item.items.some(({ call }) => call.status === "failed") && (
                          <AlertCircle aria-label={t("processStatusFailed")} className="size-3.5 shrink-0 text-muted" />
                        )}
                        <span className="tabular-nums text-muted">
                          · {t("processRepeatCount", { count: item.items.length })}
                        </span>
                      </summary>
                      <div className="mt-1 space-y-1 border-l border-hairline pl-3">
                        {item.items.map((sub) => (
                          <CallDetailsRow
                            key={`${sub.attemptId ?? ""}:${sub.call.providerTurnId}:${sub.call.importBatch ?? ""}:${sub.call.toolCallId}`}
                            expanded={expanded}
                            live={!!liveAttempt && liveAttempt === sub.attemptId}
                            stepNumber={sub.stepNumber}
                            call={sub.call}
                            attemptId={sub.attemptId}
                            outcomeState={callOutcomeState(sub.call, sub.attemptId)}
                          />
                        ))}
                      </div>
                    </details>
                  );
                })}
                {extraFooter}
                {onOpenReview && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      data-review=""
                      onClick={onOpenReview}
                      className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-1 text-[13px] font-medium text-sage transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
                    >
                      <span>{t("fullRunDetails")}</span>
                      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </CollapsiblePanel>
          </Collapsible.Root>
        )}
      </div>
    </div>
  );
}

export function UserProgress({
  calls,
  label,
  children,
  reveal,
  onToggle,
  deferred,
}: {
  calls: readonly ThreadToolCall[];
  label: ReactNode;
  children?: ReactNode;
  reveal?: boolean;
  deferred?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  const { t } = useTranslation("workbench");
  const completed = calls.filter((c) => c.status === "completed");
  const stages = [
    completed.some((c) => c.actionKind === "read" || c.name === "read") &&
      t("progressRead"),
    completed.some(
      (c) => c.actionKind === "search" || c.actionKind === "web",
    ) && t("progressSearch"),
    completed.some(
      (c) => c.actionKind === "edit" || c.name === "edit" || c.name === "write",
    ) && t("progressWritten"),
    completed.some((c) => c.actionKind === "command" || c.name === "bash") &&
      t("progressCommand"),
  ].filter(Boolean);
  const expandable = !!(stages.length || Children.toArray(children).length || deferred);
  const time = (
    <span className="inline-flex items-center gap-1 py-1 tabular-nums">
      {label}
    </span>
  );
  return (
    <div className="border-b border-hairline pb-1 text-sm text-secondary">
      <RevealFold reveal={!!reveal} onToggle={onToggle}>
        <div className="flex items-center gap-4">
          {expandable ? (
            <Collapsible.Trigger className="group flex items-center gap-1 rounded-sm focus-visible:outline-offset-2 hover:text-primary">
              {time}
              <ChevronDown
                aria-hidden
                className="size-3.5 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
              />
            </Collapsible.Trigger>
          ) : (
            time
          )}
        </div>
        {expandable && (
          <CollapsiblePanel>
            <ul className="mt-1 space-y-1 border-t border-hairline pt-2">
              {stages.map((stage) => (
                <li className="flex items-center gap-2" key={String(stage)}>
                  <Check className="size-3.5" aria-hidden />
                  {stage}
                </li>
              ))}
            </ul>
            {children}
          </CollapsiblePanel>
        )}
      </RevealFold>
    </div>
  );
}

export function LiveTask({
  calls,
  plan = [],
  stop,
}: {
  calls: readonly ThreadToolCall[];
  plan?: LivePlan | undefined;
  stop?: (() => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const next = plan.find((item) => item.status === "inProgress");
  const current = calls.findLast((c) => c.status === "running");
  const kind = current?.actionKind ?? current?.name;
  const action = t(
    kind === "read"
      ? "progressReading"
      : kind === "write" || kind === "edit"
        ? "progressWriting"
        : kind === "search" || kind === "web"
          ? "progressSearching"
          : "progressBusy",
  );
  const showPlan = plan.some((item) => item.status !== "completed");
  return (
    <Collapsible.Root className="text-sm text-secondary">
      <div className="flex items-center gap-3">
        <LoaderCircle
          aria-hidden
          className="size-3.5 shrink-0 motion-safe:animate-spin"
        />
        {showPlan ? (
          <Collapsible.Trigger data-live-tasks="" className="group flex min-w-0 items-center gap-2 rounded-sm py-1 text-left hover:text-primary">
            <span className="shrink-0 tabular-nums">
              {t("progressTasks")}{" "}
              {plan.filter((item) => item.status === "completed").length}/
              {plan.length}
            </span>
            <span className="truncate">
              · {next ? t("progressCurrent", { step: next.step }) : action}
            </span>
            <ChevronDown
              aria-hidden
              className="size-3.5 shrink-0 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
            />
          </Collapsible.Trigger>
        ) : (
          <output>{action}</output>
        )}
        {stop && (
          <button
            className="shrink-0 rounded-sm px-1 hover:bg-subtle hover:text-primary"
            onClick={stop}
          >
            {t("progressStop")}
          </button>
        )}
      </div>
      {showPlan && (
        <CollapsiblePanel>
          <ol className="space-y-1 pl-6 pt-2">
            {plan.map((item, index) => (
              <li key={index} className="flex items-start gap-2 break-words">
                <span className="shrink-0">
                  {t(
                    item.status === "completed"
                      ? "progressDone"
                      : item.status === "inProgress"
                        ? "progressActive"
                        : "progressPending",
                  )}
                </span>
                <span className="min-w-0 text-primary">{item.step}</span>
              </li>
            ))}
          </ol>
        </CollapsiblePanel>
      )}
    </Collapsible.Root>
  );
}
