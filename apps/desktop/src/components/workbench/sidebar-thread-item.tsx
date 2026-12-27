import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shallow } from "zustand/shallow";
import { m } from "motion/react";
import { Check, Pin } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Project } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { MOTION_FAST } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { CompactThreadRow, SidebarTime } from "./sidebar-items";
import { ProjectBadge } from "./project-badge";
import { ThreadContextMenu, type ThreadAction } from "./sidebar-context-menus";
import { InspectThread, type SidebarThread } from "./paper-scale";
import { indicators } from "./sidebar-status";

type ItemProps = {
  position?: number; row: SidebarThread; project: Project | undefined; projectLabel: string;
  active: boolean; pinned: boolean; showProject?: boolean; onOpen: (id: string) => void; onAction: (action: ThreadAction) => void;
  pending?: boolean; filtered?: boolean; quickActions?: boolean;
};

// The sidebar owns the callbacks, but selection changes need only repaint the affected rows.
export function SidebarThreadItem({ onOpen, onAction, ...props }: ItemProps) {
  const current = useRef({ onOpen, onAction });
  useLayoutEffect(() => { current.current = { onOpen, onAction }; }, [onOpen, onAction]);
  const actions = useMemo(() => ({
    onOpen: (id: string) => current.current.onOpen(id),
    onAction: (action: ThreadAction) => current.current.onAction(action),
  }), []);
  return <ThreadRow {...props} {...actions} />;
}

const ThreadRow = memo(function ThreadRow({ position, row, project, projectLabel, active, pinned, showProject = pinned, onOpen, onAction, pending = false, filtered = false, quickActions = false }: ItemProps) {
  const { t } = useTranslation("workbench");
  const { thread, state } = row;
  // Measure before the action strip replaces the narrower timestamp. A title
  // that fit on one line must not push the next row away from the pointer.
  const titleRef = useRef<HTMLSpanElement>(null);
  const [actionLines, setActionLines] = useState<1 | 2 | null>(null);
  function showActions() {
    if (!quickActions || actionLines || !titleRef.current) return;
    setActionLines(titleRef.current.offsetHeight > 18 ? 2 : 1);
  }
  const running = thread.activeDelegationCount ?? 0;
  const decisions = thread.pendingRequestCount ?? 0;
  const { icon: Icon, ink, text } = indicators[state];
  const status = state === "working" && thread.activeRun?.status === "queued" ? t("phasePreparing") : t(text);
  const context = (showProject && projectLabel ? projectLabel + " · " : "") + (row.branch ?? t(thread.worktreeId ? "branchUnknown" : thread.projectId ? "directory" : "noProject"));
  return <ThreadContextMenu pinned={pinned} busy={!!thread.activeRun} completed={row.completed}
    path={row.path} branch={row.branch} settled={!!thread.settledAt} filtered={filtered} hasProject={project?.status === "active"} pending={pending} onAction={onAction}>
    {thread.settledAt && !thread.activeRun ? <CompactThreadRow thread={thread} project={project?.name} active={active} settling={pending}
      onOpen={() => onOpen(thread.id)} onUnsettle={() => onAction("settle")} /> : <m.div layout="position" layoutDependency={position} transition={MOTION_FAST} className="group relative"
      onMouseEnter={showActions}
      onMouseLeave={event => { if (!event.currentTarget.matches(":has(:focus-visible)")) setActionLines(null); }}
      onFocus={event => { if (event.target.matches(":focus-visible")) showActions(); }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(":hover")) setActionLines(null);
      }}>
      <button type="button" aria-current={active || undefined}
        title={thread.title + " · " + context}
        onClick={() => onOpen(thread.id)} className={cn(
          "motion-interactive flex min-h-9 py-1.5 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left",
          quickActions && (thread.activeRun ? "[@media(hover:none)]:pr-14" : "[@media(hover:none)]:pr-20"),
          actionLines && (thread.activeRun ? "pr-14" : "pr-20"),
          active ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary",
        )}>
        {showProject && <ProjectBadge compact projectId={thread.projectId} name={project?.name ?? ""} />}
        <span ref={titleRef} data-i18n-preserve className={cn("min-w-0 flex-1 text-[13px]/[18px] [overflow-wrap:anywhere]",
          actionLines === 1 ? "truncate" : "line-clamp-2", active && "font-semibold")}>{thread.title}</span>
        {running > 0 && <span className="text-xs text-secondary" aria-label={t("delegationRunningCount", { count: running })}>↳{running}</span>}
        {decisions > 0 && <span className="text-xs text-amber" aria-label={t("delegationPending", { count: decisions })}>{decisions}</span>}
        <span className={cn(ink, state === "idle" && "sr-only")} title={status}><span className="sr-only">{status}</span>{state !== "idle" && <Icon className={cn("size-3.5", state === "working" && "motion-safe:animate-spin")} />}</span>
        {quickActions && !actionLines && <span className="shrink-0 [@media(hover:none)]:hidden"><SidebarTime value={thread.updatedAt} /></span>}
      </button>
      {quickActions && <div className={cn(
        "motion-crossfade pointer-events-none absolute right-1 flex items-center rounded-md opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-has-[:focus-visible]:pointer-events-auto group-has-[:focus-visible]:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
        "top-1/2 -translate-y-1/2",
        "[&_button]:size-6 [&_svg]:size-3.5",
        active ? "bg-active" : "bg-hover",
      )}>
        <InspectThread row={row} projectLabel={projectLabel} projectName={project?.name} />
        <Button size="iconSm" aria-label={t(pinned ? "unpin" : "pin")} onClick={() => onAction("pin")}><Pin className="size-3" /></Button>
        {!thread.activeRun && <Button size="iconSm" disabled={pending} aria-label={t("namedAction", { action: t(thread.settledAt ? "unsettle" : "settle"), title: thread.title })} onClick={() => onAction("settle")}><Check className="size-3" /></Button>}
      </div>}
    </m.div>}
  </ThreadContextMenu>;
}, ({ row: a, ...left }, { row: b, ...right }) => shallow(a, b) && shallow(left, right));
