import { memo } from "react";
import { m } from "motion/react";
import { Check, Pause, Pin } from "lucide-react";
import { heldRunId } from "@/lib/thread-status";
import { useTranslation } from "react-i18next";
import type { Project } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { MOTION_FAST } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { CompactThreadRow, SidebarTime } from "./sidebar-items";
import { ProjectBadge } from "./project-badge";
import { ThreadContextMenu, type ThreadAction } from "./sidebar-context-menus";
import { InspectThread, type SidebarThread } from "./paper-scale";
import { indicators, sidebarActivity } from "./sidebar-status";

type ItemProps = SidebarThread & {
  position?: number; project: Project | undefined; projectLabel: string; projectHint?: string | undefined;
  active: boolean; pinned: boolean; showProject?: boolean; onOpen: (id: string) => void; onAction: (action: ThreadAction, row: SidebarThread) => void;
  pending?: boolean; filtered?: boolean; quickActions?: boolean;
};

export const SidebarThreadItem = memo(function SidebarThreadItem({ position, project, projectLabel, projectHint, active, pinned, showProject = pinned, onOpen, onAction: perform, pending = false, filtered = false, quickActions = false, ...row }: ItemProps) {
  const onAction = (action: ThreadAction) => perform(action, row);
  const { t } = useTranslation("workbench");
  const { thread, state } = row;
  const running = thread.activeDelegationCount ?? 0;
  const memberLabel = !thread.activeRun && running > 0 ? t("membersExecuting", { count: running }) : null;
  const decisions = thread.pendingRequestCount ?? 0;
  const { icon: Icon, ink, text } = indicators[state];
  const held = state === "working" && !!heldRunId(thread);
  const status = held ? t("phaseHeld") : state === "working" && thread.activeRun?.status === "queued" ? t("phasePreparing") : t(text);
  const context = ((showProject || projectHint) && projectLabel ? projectLabel + " · " : "") + (row.branch ?? t(thread.worktreeId ? "branchUnknown" : thread.projectId ? "directory" : "noProject"));
  return <ThreadContextMenu threadId={thread.id} pinned={pinned} busy={!!thread.activeRun} completed={row.completed}
    path={row.path} branch={row.branch} settled={!!thread.settledAt} filtered={filtered} canFork={!thread.readOnly && (!thread.projectId || project?.status === "active")} pending={pending} onAction={onAction}>
    {thread.settledAt && !sidebarActivity(thread) ? <CompactThreadRow thread={thread} project={project ? projectLabel : undefined} active={active} settling={pending}
      compactProject={projectHint && project ? `${project.name} · ${projectHint}` : undefined}
      onOpen={() => onOpen(thread.id)} onUnsettle={() => onAction("settle")} /> : <m.div layout="position" layoutDependency={position} transition={MOTION_FAST} className="group group/row relative">
      <button id={`sidebar-thread-${thread.id}`} type="button" aria-current={active || undefined}
        title={thread.title + " · " + context}
        onClick={() => onOpen(thread.id)} className={cn(
          "workspace-item motion-interactive flex min-h-9 py-1.5 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left",
          quickActions && (thread.activeRun ? "pr-16" : "pr-20"),
          active ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary",
        )}>
        {showProject && <ProjectBadge compact projectId={thread.projectId} name={project?.name ?? ""} />}
        <span data-i18n-preserve className={cn("min-w-0 flex-1 text-[13px]/[18px] [overflow-wrap:anywhere]",
          "line-clamp-2", active && "font-semibold")}>{showProject && projectHint &&
            <span className="text-secondary">{projectHint} · </span>}{thread.title}</span>
        {running > 0 && (
          <span className="shrink-0 text-xs text-secondary" title={memberLabel ?? undefined}
            aria-label={memberLabel ?? t("delegationRunningCount", { count: running })}>
            {memberLabel && quickActions && state === "idle" && !decisions ? <>
              <span className="absolute right-2 top-1/2 max-w-[calc(5rem+2ch)] -translate-y-1/2 truncate group-hover/row:hidden group-has-[:focus-visible]/row:hidden [@media(hover:none)]:hidden">{memberLabel}</span>
              <span className="invisible group-hover/row:visible group-has-[:focus-visible]/row:visible [@media(hover:none)]:visible">↳{running}</span>
            </> : !quickActions && memberLabel ? memberLabel : `↳${running}`}
          </span>
        )}
        {decisions > 0 && <span className="text-xs text-amber" aria-label={t("delegationPending", { count: decisions })}>{decisions}</span>}
        <span className={cn(ink, state === "idle" && "sr-only")} title={status}><span className="sr-only">{status}</span>{held ? <Pause className="size-3.5 text-amber" aria-hidden /> : state !== "idle" && <Icon className={cn("size-3.5", state === "working" && "motion-safe:animate-spin")} />}</span>
        {quickActions && !memberLabel && <span className={cn("absolute right-2 top-1/2 -translate-y-1/2 truncate group-hover/row:hidden group-has-[:focus-visible]/row:hidden [@media(hover:none)]:hidden",
          thread.activeRun ? "max-w-14" : "max-w-18")}><SidebarTime value={thread.updatedAt} /></span>}
      </button>
      {quickActions && <div className={cn(
        "motion-crossfade pointer-events-none absolute right-1 flex items-center rounded-md opacity-0 group-hover/row:pointer-events-auto group-hover/row:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
        "group-has-[:focus-visible]/row:pointer-events-auto group-has-[:focus-visible]/row:opacity-100",
        "top-1/2 -translate-y-1/2",
        "[&_button]:size-6 [&_svg]:size-3.5",
        active ? "workspace-item-actions bg-active" : "bg-hover",
      )}>
        <InspectThread row={row} projectLabel={projectLabel} projectName={project?.name} />
        <Button size="iconSm" aria-label={t(pinned ? "unpin" : "pin")} onClick={() => onAction("pin")}><Pin className="size-3" /></Button>
        {!thread.activeRun && <Button size="iconSm" disabled={pending} aria-label={t("namedAction", { action: t(thread.settledAt ? "unsettle" : "settle"), title: thread.title })} onClick={() => onAction("settle")}><Check className="size-3" /></Button>}
      </div>}
    </m.div>}
  </ThreadContextMenu>;
});
