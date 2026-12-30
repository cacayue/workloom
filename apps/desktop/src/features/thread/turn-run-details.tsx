import { actionLabel } from "./review-actions";
import { RevealFold } from "./assistant-turn-footer";
import { Collapsible } from "@base-ui/react/collapsible";
import type { TFunction } from "i18next";
import { Eye, FilePenLine, Terminal, Search, Globe, Wrench, ChevronRight } from "lucide-react";
import { memo, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { runExecutionResultSchema, type Attempt, type ExecutionToolRef, type MemberRunAttemptDetail, type Run, type ThreadToolCall, type ThreadLiveSnapshot } from "@workloom/contracts";
import { formatDelegationTarget } from "@/lib/delegation-format";
import { runLabelKeys, waitingLabelKey } from "@/lib/thread-status";
import { StatusDot } from "@/components/ui/badge";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import type { RunExecutionOutcome } from "./execution-outcomes";
import { ExecutionOutcomesSummary } from "./execution-outcome-view";

const nativeLabelKeys = { completed: "completed", interrupted: "interrupted", cancelled: "cancelled", failed: "runFailed" } as const;
const lossLabelKeys = { ackLost: "lossAckLost", streamLost: "lossStreamLost", hostRestart: "lossHostRestart" } as const;
const phaseKeys = { preparing: "phasePreparing", thinking: "phaseThinking", tool: "phaseTool", responding: "phaseResponding" } as const;

type DisplayAttempt = Pick<Attempt, "id" | "native" | "dispatch" | "cancellation">;

function attemptLabel(attempt: DisplayAttempt, t: TFunction<"workbench">) {
  if (attempt.native.kind === "terminal") return t(nativeLabelKeys[attempt.native.outcome]);
  if (attempt.dispatch.kind === "notSent") return t("attemptNotSent");
  if (attempt.dispatch.kind === "rejected") return t("attemptRejected");
  if (attempt.dispatch.loss) return t(lossLabelKeys[attempt.dispatch.loss.reason]);
  if (attempt.cancellation?.delivery === "rejected") return t("attemptStopRejected");
  if (attempt.cancellation?.delivery === "unconfirmed") return t("attemptStopUnconfirmed");
  return attempt.native.kind === "identified" ? t("attemptIdentified") : t("attemptWaitingAck");
}

function formatDuration(seconds: number, t: TFunction<"workbench">) {
  if (seconds < 60) return t("durationSeconds", { count: seconds });
  return t("durationMinutesSeconds", {
    minutes: t("durationMinutes", { count: Math.floor(seconds / 60) }),
    seconds: t("durationSeconds", { count: seconds % 60 }),
  });
}

export function runElapsed(run: Run, t: TFunction<"workbench">, compact = false) {
  if (!("finishedAt" in run) || !run.startedAt) return null;
  const seconds = Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000));
  if (compact) return seconds < 60
    ? t("durationCompactSeconds", { seconds })
    : t("durationCompactMinutesSeconds", { minutes: Math.floor(seconds / 60), seconds: seconds % 60 });
  return formatDuration(seconds, t);
}

/** Each run (including a wake-up consumption run) times from its own start, never inheriting an older live.startedAt. */
function resolveRunStartTime(run: Run, live: ThreadLiveSnapshot | null): string {
  const runStartedAt = "startedAt" in run ? run.startedAt : undefined;
  if (runStartedAt) return runStartedAt;
  if (live && live.runId === run.id) return live.startedAt;
  return run.createdAt;
}

export const WorkingTime = memo(function WorkingTime({ start, compact }: { start: string; compact?: boolean }) {
  const { t } = useTranslation("workbench");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
  return <span className="whitespace-nowrap tabular-nums">{compact ? formatDuration(seconds, t) : t("runElapsed", { duration: formatDuration(seconds, t) })}</span>;
});

export function RunTechnicalDetails({ run, attempts, executionOutcome, onLocateCall }: {
  run: Run | MemberRunAttemptDetail;
  attempts: readonly DisplayAttempt[];
  executionOutcome?: RunExecutionOutcome | undefined;
  onLocateCall?: ((ref: ExecutionToolRef) => boolean) | undefined;
}) {
  const { t, i18n } = useTranslation("workbench");
  const context = "firstContext" in run ? run.firstContext : undefined;
  const formattedCreatedAt = new Date(run.createdAt).toLocaleString(i18n.language);
  const adoption = run.status === "succeeded" && "result" in run
    ? runExecutionResultSchema.safeParse(run.result).data?.adoption
    : undefined;
  return <>
        <p>{t("runIdLabel")} <span className="text-primary">{"runId" in run ? run.runId : run.id}</span> · <time dateTime={run.createdAt}>{formattedCreatedAt}</time></p>
        {context && <p>{context.selection.instanceId} · {context.selection.model}
          {context.checkout?.branch && ` · ${context.checkout.branch}`}</p>}
        {context?.checkout && <p>{context.checkout.root}</p>}
        {adoption?.presetSource && (
          <p data-i18n-preserve>{t("delegationPresetLabel")}: {adoption.presetSource.presetName} ({adoption.presetSource.presetId})</p>
        )}
        {adoption && (
          <p data-i18n-preserve>
            {t("delegationRequestedTarget")}: {formatDelegationTarget(adoption.requestedTarget)} [{adoption.requestedRuntimeMode}]
            {" · "}
            {t("delegationActualTarget")}: {adoption.actualTarget ? formatDelegationTarget(adoption.actualTarget) : t("delegationActualUnknown")}
            {adoption.actualRuntimeMode ? ` [${adoption.actualRuntimeMode}]` : ""}
          </p>
        )}
        {attempts.map(attempt => <p key={attempt.id}>
          {t("attemptIdLabel")} <span className="text-primary">{attempt.id}</span> · {attemptLabel(attempt, t)}
        </p>)}
        {executionOutcome && (
          <ExecutionOutcomesSummary
            runOutcome={executionOutcome}
            onLocateCall={onLocateCall}
            className="mt-2 border-t border-hairline pt-2 font-sans"
          />
        )}
  </>;
}

export function RunRow({ live, run, attempts, stopping, hasAnswer, detailsAction, labelOnly, executionOutcome, onLocateCall }: {
  labelOnly?: boolean;
  detailsAction?: ReactNode;
  live: ThreadLiveSnapshot | null; run: Run; attempts: readonly Attempt[]; stopping: boolean; hasAnswer: boolean;
  executionOutcome?: RunExecutionOutcome | undefined;
  onLocateCall?: ((ref: ExecutionToolRef) => boolean) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const hostRestarted = run.status === "cancelled" && attempts.some(a => a.dispatch.kind === "possiblyDelivered" && a.dispatch.loss?.reason === "hostRestart");
  const elapsed = runElapsed(run, t);
  const phase = live && !elapsed && live.runId === run.id
    ? live.phase === "waiting_request" ? waitingLabelKey(live.pendingRequests) : phaseKeys[live.phase]
    : runLabelKeys[run.status];
  const label = hostRestarted ? t("hostRestartInterrupted") : stopping ? t("interrupting") : t(phase);
  if (labelOnly) return <>{label} {elapsed ?? (run.status === "running" && <WorkingTime compact start={resolveRunStartTime(run, live)} />)}</>;
  return (
    <Collapsible.Root>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-secondary">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <StatusDot tone={run.status === "running" ? "sage" : run.status === "failed" ? "danger" : "muted"} pulse={run.status === "running" && !stopping} />
          <span className="min-w-0">
            {label}
            {elapsed && <span className="whitespace-nowrap">{t("runDuration", { duration: elapsed })}</span>}
            {!elapsed && (live || run.status === "running") && <WorkingTime start={resolveRunStartTime(run, live)} />}
          </span>
        </span>
        {!hasAnswer && <Collapsible.Trigger className="group inline-flex min-h-6 min-w-6 shrink-0 items-center gap-0.5 whitespace-nowrap text-muted hover:text-primary">{t("runDetails")}
          <ChevronRight className="size-3 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
        </Collapsible.Trigger>}
      </div>
      {run.status === "failed" && <p data-i18n-preserve className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-[22px] text-danger">{run.error.message}</p>}
      <CollapsiblePanel className="mt-1 space-y-1 border-l border-hairline py-1 pl-3 font-mono-code text-[11px]/5 text-secondary">
        <RunTechnicalDetails run={run} attempts={attempts} executionOutcome={executionOutcome} onLocateCall={onLocateCall} />
        {detailsAction}
      </CollapsiblePanel>
    </Collapsible.Root>
  );
}

const toolIcons = { read: Eye, edit: FilePenLine, command: Terminal, search: Search, web: Globe, mcp: Wrench, other: Wrench };

export function ToolTimeline({ calls, reveal }: { calls: ThreadToolCall[]; reveal?: boolean }) {
  const { t } = useTranslation("workbench");
  if (!calls.length) return null;
  const rows = calls.map(call => {
    const Icon = toolIcons[call.actionKind ?? "other"];
    const detail = call.detail;
    const body = [detail?.command, detail?.inputSummary, detail?.errorSummary,
      detail?.outputTruncated && t("processOutputTail"), detail?.output, detail?.diff,
      detail?.additions !== undefined && `+${detail.additions}`, detail?.deletions !== undefined && `−${detail.deletions}`,
      detail?.exitCode !== undefined && t("exitCode", { code: detail.exitCode })].filter(Boolean).join("\n");
    const summary = actionLabel(call, t).replace(/\s+/g, " ");
    const content = <>
      <Icon aria-hidden="true" className={`size-4 shrink-0 ${call.status === "running" ? "motion-pulse text-sage" : ""}`} />
      <span data-i18n-preserve className="min-w-0 truncate" title={summary}>{summary}</span>
      {call.status === "running" && <span className="sr-only">{t("running")}</span>}
      {(call.status === "failed" || call.status === "declined") && <span className="shrink-0 text-secondary">{call.status === "failed" ? t("toolFailed") : t("toolDeclined")}</span>}
    </>;
    return body ? <RevealFold key={call.toolCallId} reveal={!!reveal}>
      <Collapsible.Trigger className="group min-h-6 min-w-6 flex max-w-full items-center gap-2 rounded-sm py-0.5 text-left hover:text-primary">
        {content}
        <ChevronRight className="size-3 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
      </Collapsible.Trigger>
      <CollapsiblePanel>
        <pre data-i18n-preserve className="my-1 max-h-64 overflow-auto rounded-md bg-subtle p-2 font-mono-code text-[12px]">{body}</pre>
      </CollapsiblePanel>
    </RevealFold> : <div key={call.toolCallId} className="flex max-w-full items-center gap-2 py-0.5">{content}</div>;
  });
  const failed = calls.filter(call => call.status === "failed").length;
  return <section aria-label={t("toolOperations")} className="space-y-1 border-l border-tree-guide pl-2.5 text-ui text-secondary">
    {calls.length > 3 && calls.every(call => call.status !== "running")
      ? <Collapsible.Root>
          <Collapsible.Trigger className="group min-h-6 min-w-6 inline-flex max-w-full items-center gap-1.5 rounded-sm py-0.5 text-left hover:text-primary">
            <span>{t("toolsSummary", { count: calls.length })}{failed > 0 && t("toolsFailed", { count: failed })}</span>
            <ChevronRight className="size-3 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
          </Collapsible.Trigger>
          <CollapsiblePanel className="mt-1 space-y-1 border-l border-hairline pl-3">{rows}</CollapsiblePanel>
        </Collapsible.Root>
      : rows}
  </section>;
}
