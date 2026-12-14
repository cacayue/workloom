import type { DelegationNotDispatched, DelegationSummary, DelegationResultView, ThreadToolCall } from "@workloom/contracts";
import { ChevronDown, ChevronRight, CircleStop, TriangleAlert } from "lucide-react";
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import {
  delegationVerificationWarning, formatDelegationElapsed, formatDelegationTarget,
  isDelegationActive, resolveDelegationDisplayState, type DelegationRequests,
} from "@/lib/delegation-format";
import { renderMessage, type DisplayMessage } from "./message-markdown";
import { ToolTimeline } from "./turn-run-details";

export type DelegationEvent =
  | { kind: "decision"; id: string; source: string; summary: string }
  | { kind: "message"; message: DisplayMessage }
  | { kind: "tool"; call: ThreadToolCall; runId: string }
  | { kind: "rejected"; record: DelegationNotDispatched };

type TaskGroup = { kind: "tasks"; turnId: string; tasks: DelegationSummary[] };

function matchTask(call: ThreadToolCall, runId: string, tasks: readonly DelegationSummary[]) {
  if (call.status !== "completed" || call.name !== "agent_spawn" || !call.detail?.output) return;
  let value: unknown;
  try {
    value = JSON.parse(call.detail.output);
  } catch {
    return;
  }
  if (!value || typeof value !== "object" || !("delegationId" in value) || !("childThreadId" in value)) return;
  return tasks.find(task => task.parentRunId === runId && task.id === value.delegationId &&
    task.childThreadId === value.childThreadId);
}

function groupEvents(events: readonly DelegationEvent[], tasks: readonly DelegationSummary[]) {
  const rows: (DelegationEvent | TaskGroup)[] = [];
  for (const event of events) {
    if (event.kind !== "tool") {
      rows.push(event);
      continue;
    }
    const task = matchTask(event.call, event.runId, tasks);
    if (!task) {
      rows.push(event);
      continue;
    }
    const last = rows.at(-1);
    if (last?.kind === "tasks" && last.turnId === event.call.providerTurnId && last.tasks[0]?.parentRunId === task.parentRunId) last.tasks.push(task);
    else rows.push({ kind: "tasks", turnId: event.call.providerTurnId, tasks: [task] });
  }
  return rows;
}

interface TaskControls {
  requests: DelegationRequests;
  results: Readonly<Record<string, DelegationResultView>>;
  cancellingIds: ReadonlySet<string>;
  onCancel: (id: string) => void;
  onInspect: (id: string) => void;
}

function TaskElapsed({ task }: { task: DelegationSummary }) {
  const { t } = useTranslation("workbench");
  const [now, setNow] = useState(Date.now);
  const ticking = task.status === "running" || task.status === "blocked";
  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ticking]);
  const elapsed = task.elapsedMs + (ticking ? Math.max(0, now - Date.parse(task.updatedAt)) : 0);
  return <span className="shrink-0 text-xs text-muted tabular-nums">{formatDelegationElapsed(elapsed, t)}</span>;
}

function TaskRow({ task, requests, results, cancellingIds, onInspect, onCancel }: TaskControls & { task: DelegationSummary }) {
  const { t } = useTranslation("workbench");
  const title = task.title ?? task.role ?? task.handle;
  const busy = cancellingIds.has(task.id);
  const display = resolveDelegationDisplayState(task, t, "task", requests, busy);
  const warning = delegationVerificationWarning(task.readonlyVerification, t);
  const preview = task.errorMessage ?? results[task.id]?.body;
  return (
    <div className="rounded-lg px-2.5 py-2 hover:bg-hover">
      <div className="flex items-center gap-2">
        <button type="button" title={t("delegationOpen", { title })}
          className="flex min-h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-sm text-left"
          onClick={() => onInspect(task.id)}>
          <StatusDot tone={display.dotTone} pulse={display.pulse} />
          <span data-i18n-preserve className="min-w-0 flex-1 truncate text-sm font-medium text-primary" title={title}>{title}</span>
          <span className={cn("shrink-0 text-xs", display.textClass)}>{display.label}</span>
          <TaskElapsed task={task} />
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
        </button>
        {isDelegationActive(task.status) && (
          <Button size="iconSm" disabled={busy} aria-label={t("delegationStop", { title })} title={t("delegationCancel")}
            onClick={() => onCancel(task.id)}><CircleStop aria-hidden="true" /></Button>
        )}
      </div>
      {preview && <p data-i18n-preserve title={preview} className="truncate pl-4 text-xs leading-5 text-secondary">{preview}</p>}
      {task.status === "failed" && task.errorCode && <p className="pl-4 text-xs leading-5 text-danger">{t("delegationRetryHint")}</p>}
      {warning && <p role="alert" className="pl-4 text-xs leading-5 text-danger">{warning.label}</p>}
    </div>
  );
}

function TaskRows({ tasks, ...controls }: TaskControls & { tasks: readonly DelegationSummary[] }) {
  const { t } = useTranslation("workbench");
  const [expanded, setExpanded] = useState(true);
  return <div className="space-y-1">
    {tasks.length > 1 && <Button size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <ChevronDown className={cn("size-3.5 motion-chevron", !expanded && "-rotate-90")} aria-hidden="true" />
      {t("delegationGroup", { count: tasks.length })}
    </Button>}
    {(expanded || tasks.length === 1) && <div className="space-y-1 border-l border-tree-guide pl-2">
      {tasks.map(task => <TaskRow key={task.id} task={task} {...controls} />)}
    </div>}
  </div>;
}

export function DelegationConversation({ events, tasks, ...controls }: TaskControls & {
  events: readonly DelegationEvent[];
  tasks: readonly DelegationSummary[];
}) {
  const { t } = useTranslation("workbench");
  return groupEvents(events, tasks).map(event => {
    if (event.kind === "decision") return <div key={event.id} data-i18n-preserve className="border-l border-hairline pl-3 text-sm">
      <p className="text-xs text-secondary">{event.source}</p>
      <p className="whitespace-pre-wrap break-words">{event.summary}</p>
    </div>;
    if (event.kind === "message") return renderMessage(event.message);
    if (event.kind === "tool") return <ToolTimeline key={event.call.toolCallId} calls={[event.call]} />;
    if (event.kind === "tasks") return <TaskRows key={event.tasks[0]?.id} tasks={event.tasks} {...controls} />;
    const { record } = event;
    return <section key={record.inputId} className="space-y-1 rounded-md bg-amber-soft px-3 py-2 text-xs leading-5">
      <p className="flex items-center gap-2 text-amber">
        <TriangleAlert aria-hidden="true" className="size-3.5" />{t("attemptNotSent")}
        <span data-i18n-preserve className="min-w-0 truncate">{formatDelegationTarget(record.requestedTarget)}</span>
      </p>
      <p>{t(record.reasonCode === "scope_not_enforceable" ? "delegationScopeHint" : "delegationRetryHint")}</p>
      <details className="text-secondary"><summary className="cursor-pointer">{t("delegationDetail")}</summary>
        <p data-i18n-preserve className="break-words">{record.reasonCode} {record.reasonMessage}</p>
      </details>
    </section>;
  });
}
