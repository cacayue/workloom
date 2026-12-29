import { actionLabel } from "./review-actions";
import { Collapsible } from "@base-ui/react/collapsible";
import { AlertCircle, Check, ChevronDown, History, LoaderCircle, ShieldCheck, Users } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { StatusDot } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { LivePlan, ThreadToolCall } from "@workloom/contracts";
import { Children, createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RevealFold } from "./assistant-turn-footer";
import { CommandReading } from "./command-reading";
import type { TaskRunStatus } from "./task-progress-card";

export interface FocusStepTarget {
  readonly toolCallId?: string | undefined;
  readonly attemptId?: string | undefined;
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
    // Never merge across attempts, failure/declined, reasoning, approval, or member boundaries.
    const canMerge =
      last?.kind === "group" &&
      prev &&
      prevEntry.attemptId === attemptId &&
      prev.name === call.name &&
      prev.providerTurnId === call.providerTurnId &&
      prev.status === "completed" &&
      (call.status === "completed" || call.status === "running");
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
}: {
  expanded: boolean;
  live: boolean;
  stepNumber: number;
  call: ThreadToolCall;
  attemptId?: string | undefined;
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
  const isFailure = call.status === "failed" || call.status === "declined";
  const isCommand = call.actionKind === "command" || detail?.command !== undefined;
  const label = actionLabel(call, t);
  const file = call.target?.split(/[/\\]/).at(-1);
  const asCode = file && label.endsWith(file);
  const hasDetail = detail && (detail.errorSummary || detail.inputSummary?.trim() || detail.command?.trim() || detail.output?.trim()
    || detail.diff?.trim() || detail.additions !== undefined || detail.deletions !== undefined || detail.exitCode !== undefined || detail.files?.length);
  const attributes = {
    "data-call": call.toolCallId,
    "data-attempt-id": attemptId,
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
          <span className="ml-auto shrink-0 text-danger">{t("processStatusFailed")}</span>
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
      <div
        className={cn(
          "mt-1 space-y-1.5 rounded-md border px-3 py-2 text-xs",
          isFailure ? "border-danger/30 bg-danger-soft/40" : "border-hairline bg-subtle",
        )}
      >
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
          {detail.errorSummary && <p className="text-danger">{t("processErrorSummary")}: {detail.errorSummary}</p>}
          {detail.outputTruncated && <p className="text-muted">{t("processOutputTail")}</p>}
          {detail.output && (
            <pre
              data-i18n-preserve
              className={cn(
                "max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono-code text-[11px]",
                isFailure ? "text-danger" : "text-primary",
              )}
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
          <p className={cn("tabular-nums", detail.exitCode !== 0 ? "text-danger" : "text-muted")}>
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
  expanded,
  onExpandedChange,
  focusStepRequest,
  onFocusStep,
  deferred = false,
  extraFooter,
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
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
  focusStepRequest: FocusStepRequest | null;
  onFocusStep: (stepNumber: number, target?: FocusStepTarget) => void;
  deferred?: boolean | undefined;
  extraFooter?: ReactNode;
  headerAction?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const listRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const failedSteps = useMemo(
    () =>
      entries
        .filter(
          (entry): entry is Extract<ProcessTraceEntry, { kind: "call" }> =>
            entry.kind === "call" && entry.call.status === "failed",
        )
        .map((entry) => ({
          recovered: entry.call.actionKind === "read" && !!entry.call.target && entries.some(next =>
            next.kind === "call" && next.stepNumber > entry.stepNumber && next.attemptId === entry.attemptId &&
            next.call.providerTurnId === entry.call.providerTurnId && next.call.status === "completed" &&
            next.call.actionKind === "read" && next.call.name === entry.call.name && next.call.target === entry.call.target),
          stepNumber: entry.stepNumber,
          toolCallId: entry.call.toolCallId,
          attemptId: entry.attemptId,
        })),
    [entries],
  );
  const callCount = useMemo(
    () => entries.filter((entry) => entry.kind === "call").length,
    [entries],
  );
  const expandable = entries.length > 0 || Children.toArray(extraFooter).length > 0 || deferred;
  const [hasOpened, setHasOpened] = useState(false);
  // A kept-mounted Base UI panel measures its animation even when first
  // rendered closed. Keep nested disclosure state only after the first reveal.
  if (expandable && expanded && !hasOpened) setHasOpened(true);
  const isActive = (runStatus === "running" || runStatus === "finalizing") && !stopping && !offline;
  const showSweep = isActive && !approvalPending;
  const history = compact && (runStatus === "succeeded" || runStatus === "failed" || runStatus === "stopped");
  const unresolved = runStatus === "succeeded" ? failedSteps.filter(step => !step.recovered) : failedSteps;
  const firstFailed = unresolved[0];

  useEffect(() => {
    if (!focusStepRequest || !expanded || deferred) return;
    const id = requestAnimationFrame(() => {
      const container = listRef.current;
      if (!container) return;
      // A delayed history page can change step numbers. Never substitute another attempt's call.
      const details = Array.from(container.querySelectorAll<HTMLElement>("[data-call]")).find(el =>
        el.dataset.attemptId === focusStepRequest.attemptId &&
        (focusStepRequest.toolCallId !== undefined
          ? el.dataset.call === focusStepRequest.toolCallId
          : el.dataset.stepNumber === String(focusStepRequest.stepNumber)),
      );
      if (!details) return;
      if (details instanceof HTMLDetailsElement) details.open = true;
      const parentGroup = details.parentElement?.closest("details");
      if (parentGroup) parentGroup.open = true;
      details.scrollIntoView({ block: "nearest" });
      (details.querySelector("summary") ?? details).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [focusStepRequest, expanded, deferred]);

  const headerContent = history ? <>
    <History aria-hidden className="size-3.5 shrink-0" />
    <span className="text-[13px] tabular-nums">{durationLabel}{callCount > 0 && ` · ${callCount}`}</span>
  </> : (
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
    <div data-process-trace="" className={compact ? "text-sm text-secondary" : "border-b border-hairline pb-2 text-sm text-secondary"}>
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {expandable ? (
            <button type="button" aria-expanded={expanded} aria-controls={hasOpened ? panelId : undefined}
              style={compact && !history ? { width: "100%", minWidth: 0 } : undefined} onClick={() => onExpandedChange(!expanded)} className="group inline-flex min-h-6 items-center gap-1.5 rounded-sm py-0.5 text-left text-sm hover:text-primary focus-visible:outline-1 focus-visible:outline-offset-2">
              {headerContent}
              <ChevronDown
                aria-hidden
                className="size-3.5 shrink-0 text-muted transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
              />
            </button>
          ) : (
            <span style={compact && !history ? { width: "100%", minWidth: 0 } : undefined} className="inline-flex min-h-6 items-center gap-1.5 py-0.5 text-sm">
              {headerContent}
            </span>
          )}

          {headerAction && <div className="ml-auto min-w-0">{headerAction}</div>}
          {firstFailed && (
            <button
              type="button"
              onClick={() =>
                onFocusStep(firstFailed.stepNumber, {
                  toolCallId: firstFailed.toolCallId,
                  attemptId: firstFailed.attemptId,
                })
              }
              className={cn("inline-flex min-h-6 items-center gap-1 rounded-sm px-1.5 text-xs text-danger hover:bg-danger-soft/60 focus-visible:outline-1 focus-visible:outline-offset-1", history && "basis-full justify-start")}
            >
              <AlertCircle className="size-3.5 shrink-0" aria-hidden />
              <span className="tabular-nums">
                {t("processFailuresLocate", {
                  count: unresolved.length,
                  step: firstFailed.stepNumber,
                })}
              </span>
            </button>
          )}
        </div>

        {!approvalPending && latestActionText && (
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
                className="mt-2 space-y-1 border-l border-tree-guide pl-2.5 text-xs text-secondary"
                aria-label={t("processTraceLabel")}
              >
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
                  if (
                    first.call.status === "failed" ||
                    first.call.status === "declined" ||
                    item.items.length === 1
                  ) {
                    return (
                      <CallDetailsRow
                        key={item.key}
                        expanded={expanded}
                        live={!!liveAttempt && liveAttempt === first.attemptId}
                        stepNumber={first.stepNumber}
                        call={first.call}
                        attemptId={first.attemptId}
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
                        <span className="tabular-nums text-muted">
                          · {t("processRepeatCount", { count: item.items.length })}
                        </span>
                      </summary>
                      <div className="mt-1 space-y-1 border-l border-hairline pl-3">
                        {item.items.map((sub) => (
                          <CallDetailsRow
                            key={`${sub.attemptId ?? ""}:${sub.call.toolCallId}`}
                            expanded={expanded}
                            live={!!liveAttempt && liveAttempt === sub.attemptId}
                            stepNumber={sub.stepNumber}
                            call={sub.call}
                            attemptId={sub.attemptId}
                          />
                        ))}
                      </div>
                    </details>
                  );
                })}
                {extraFooter}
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
