import { useMemberCancellation } from "./member-mutation";
import { CancellationFeedback } from "./member-outcome";
import { MaterialPortal } from "@/components/ui/material-portal";
import { MemberNotice } from "./member-notice";
import { Popover } from "@base-ui/react/popover";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { matchTask } from "./delegation-match";
import type { DelegationNotDispatched, DelegationSummary, DelegationResultView, ThreadToolCall } from "@workloom/contracts";
import { ChevronDown, ChevronRight, CircleStop, TriangleAlert } from "lucide-react";
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Badge, StatusDot } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { MemberIdentityMeta } from "./member-projection";
import {
  formatDelegationElapsed, formatDelegationTarget,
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

export interface TaskControls {
  requests: DelegationRequests;
  results: Readonly<Record<string, DelegationResultView>>;
  cancellingIds: ReadonlySet<string>;
  onCancel?: ((id: string) => void) | undefined;
  onInspect: (id: string) => void;
  identityByChild?: ReadonlyMap<string, MemberIdentityMeta> | undefined;
  unreadByChild?: Readonly<Record<string, number>> | undefined;
  activeMemberChildId?: string | null | undefined;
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
  const elapsed = ticking ? Math.max(task.elapsedMs, now - Date.parse(task.createdAt)) : task.elapsedMs;
  return <span className="hidden shrink-0 text-xs text-muted tabular-nums @[400px]/thread-header:inline">{formatDelegationElapsed(elapsed, t)}</span>;
}

function TaskRow({
  task,
  requests,
  cancellingIds,
  onInspect,
  onCancel,
  identityByChild,
  unreadByChild,
  activeMemberChildId,
}: TaskControls & { task: DelegationSummary }) {
  const { t } = useTranslation("workbench");
  const identity = identityByChild?.get(task.childThreadId);
  const title = identity?.displayName ?? task.title ?? task.role ?? task.handle;
  const disambiguator = identity?.disambiguator;
  const stopTitle = identity?.duplicated ? `${task.handle} · ${title}` : title;
  const cancellation = useMemberCancellation(task.parentThreadId, task.childThreadId,
    isDelegationActive(task.status) ? task.id : undefined, task.followUpInputId, onCancel);
  const unread = unreadByChild?.[task.childThreadId] ?? 0;
  const isOpen = activeMemberChildId === task.childThreadId;
  const busy = cancellingIds.has(task.id);
  const display = resolveDelegationDisplayState(task, t, "task", requests, busy);
  return (
    <div
      className={cn(
        "@container/thread-header rounded-lg px-2 py-1.5 transition-colors hover:bg-hover",
        isOpen
          ? "bg-active/70"
          : isDelegationActive(task.status)
            ? "bg-subtle/60"
            : "bg-transparent",
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-member-row={task.childThreadId}
          aria-current={isOpen ? "true" : undefined}
          title={t("delegationOpen", { title: identity?.tabTitle ?? title })}
          className="flex min-h-7 min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-2 rounded-sm text-left focus-visible:outline-1 focus-visible:outline-offset-1"
          onClick={() => onInspect(task.id)}
        >
          <StatusDot tone={display.dotTone} pulse={display.pulse} />
          <span className="flex min-w-0 flex-1 basis-24 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span data-i18n-preserve className="truncate text-sm font-medium text-primary" title={title}>{title}</span>
            {disambiguator && (
              <Badge tone={isDelegationActive(task.status) ? "sage" : "neutral"}>
                <span data-i18n-preserve>{disambiguator}</span>
              </Badge>
            )}
            {unread > 0 && (
              <Badge tone="amber" data-unread-badge={task.childThreadId}>
                {t("delegationUnreadCount", { count: unread })}
              </Badge>
            )}
          </span>
          <span className={cn("shrink-0 text-xs", display.textClass)}>{display.label}</span>
          <TaskElapsed task={task} />
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
        </button>
        {onCancel && !busy && <CancellationFeedback action={cancellation} name={stopTitle} />}
        {onCancel && !cancellation.pending && isDelegationActive(task.status) && (
          <Popover.Root>
            <Popover.Trigger render={<Button size="iconSm" disabled={busy} aria-label={t("delegationStop", { title: stopTitle })} />}>
              <CircleStop aria-hidden="true" />
            </Popover.Trigger>
            <MaterialPortal as={Popover.Portal}>
              <Popover.Positioner sideOffset={6} collisionPadding={12} className="z-40">
                <Popover.Popup className={popoverSurfaceClass("max-w-[min(280px,90vw)] space-y-2 p-3 text-sm")}>
                  <p className="break-words">{t("memberConfirmCancel", { name: stopTitle })}</p>
                  <Popover.Close render={<Button size="sm" disabled={busy} className="text-danger" />} onClick={() => void cancellation.run()}>
                    {t("delegationCancel")}
                  </Popover.Close>
                </Popover.Popup>
              </Popover.Positioner>
            </MaterialPortal>
          </Popover.Root>
        )}
      </div>
      <MemberNotice task={task} />
      {task.status === "failed" && task.errorMessage && (
        <p data-i18n-preserve title={task.errorMessage} className="truncate pl-4 text-xs leading-5 text-secondary">{task.errorMessage}</p>
      )}
      {task.status === "failed" && task.errorCode && <p className="pl-4 text-xs leading-5 text-danger">{t("delegationRetryHint")}</p>}
    </div>
  );
}

export function TaskRows({ tasks, ...controls }: TaskControls & { tasks: readonly DelegationSummary[] }) {
  const { t } = useTranslation("workbench");
  const [expanded, setExpanded] = useState(false);
  if (!tasks.length) return null;
  const pending = tasks.filter(task => controls.requests?.some(item => item.task.id === task.id));
  const rows = expanded || tasks.length === 1 ? tasks : pending.length ? pending : tasks.slice(0, 1);
  return <div className="space-y-1">
    {tasks.length > 1 && <Button size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <ChevronDown className={cn("size-3.5 motion-chevron", !expanded && "-rotate-90")} aria-hidden="true" />
      {t("delegationGroup", { count: tasks.length })}
    </Button>}
    <div className="space-y-1 border-l border-tree-guide pl-2">
      {rows.map(task => <TaskRow key={task.id} task={task} {...controls} />)}
    </div>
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
    </section>;
  });
}
