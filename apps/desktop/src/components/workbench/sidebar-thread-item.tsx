import { memo } from "react";
import { m } from "motion/react";
import { Check, LoaderCircle, Pin } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Project } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { MOTION_FAST } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { CompactThreadRow, SidebarTime } from "./sidebar-items";
import { ProjectBadge } from "./project-badge";
import { ThreadContextMenu, type ThreadAction } from "./sidebar-context-menus";
import { InspectThread, type SidebarThread } from "./paper-scale";
import { indicators, sidebarActivity, statusText } from "./sidebar-status";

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
  const { icon: Icon, ink } = indicators[state];
  const status = statusText(t, state, running);
  const extraMembers = state !== "members" && running > 0 ? t("membersExecuting", { count: running }) : null;
  const compactResult = state === "failed" || state === "unread";
  const context = ((showProject || projectHint) && projectLabel ? projectLabel + " · " : "") + (row.branch ?? t(thread.worktreeId ? "branchUnknown" : thread.projectId ? "directory" : "noProject"));
  const title = [thread.title, state !== "idle" ? status : null, extraMembers, context].filter(Boolean).join(" · ");
  return <ThreadContextMenu threadId={thread.id} pinned={pinned} busy={!!thread.activeRun} completed={row.completed}
    path={row.path} branch={row.branch} settled={!!thread.settledAt} filtered={filtered} canFork={!thread.readOnly && (!thread.projectId || project?.status === "active")} pending={pending} onAction={onAction}>
    {thread.settledAt && !sidebarActivity(thread) ? <CompactThreadRow thread={thread} project={project ? projectLabel : undefined} active={active} settling={pending}
      compactProject={projectHint && project ? `${project.name} · ${projectHint}` : undefined}
      onOpen={() => onOpen(thread.id)} onUnsettle={() => onAction("settle")} /> : <m.div layout="position" layoutDependency={position} transition={MOTION_FAST} className="group/row @container relative">
      <button id={`sidebar-thread-${thread.id}`} type="button" aria-current={active || undefined}
        title={title}
        onClick={() => onOpen(thread.id)} className={cn(
          "workspace-item motion-interactive block w-full min-w-0 cursor-pointer rounded-lg px-2 py-1.5 text-left",
          active ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary",
        )}>
        <span data-i18n-preserve className={cn("line-clamp-2 text-[13px]/[18px] [overflow-wrap:anywhere]", active && "font-medium")}>
          {thread.title}
        </span>
        <span className="mt-0.5 flex min-h-4 items-center gap-1.5 text-xs/4">
          {state !== "idle" && <span className={cn("flex shrink-0 items-center gap-1", ink)}>
            <Icon aria-hidden className={cn("size-3.5 shrink-0", Icon === LoaderCircle && state === "running" && "motion-safe:animate-spin")} />
            <span className={compactResult ? "sr-only" : undefined}>{status}</span>
            {extraMembers && <span className="text-secondary" aria-label={extraMembers}>↳{running}</span>}
          </span>}
          <span className={cn("flex min-w-0 flex-1 items-center gap-1.5 text-secondary [&>time]:text-secondary",
            quickActions && "group-hover/row:invisible group-focus-within/row:invisible [@media(hover:none)]:invisible")}>
            {showProject && <span className="flex min-w-0 items-center gap-1">
              <ProjectBadge compact projectId={thread.projectId} name={project?.name ?? ""} />
              <span data-i18n-preserve className="truncate">{projectLabel}</span>
            </span>}
            <SidebarTime value={thread.updatedAt} />
          </span>
        </span>
      </button>
      {quickActions && <div className={cn(
        "motion-crossfade pointer-events-none absolute right-1 bottom-0.5 flex items-center rounded-md px-0.5 opacity-0 group-hover/row:pointer-events-auto group-hover/row:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
        "group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100",
        "[&_button]:size-6 [&_svg]:size-3.5",
        active ? "workspace-item-actions bg-active" : "bg-surface group-hover/row:bg-hover",
      )}>
        <InspectThread row={row} projectLabel={projectLabel} projectName={project?.name} />
        <Button size="iconSm" aria-label={t(pinned ? "unpin" : "pin")} aria-pressed={pinned} onClick={() => onAction("pin")}><Pin className="size-3" /></Button>
        {!thread.activeRun && <Button size="iconSm" disabled={pending} aria-label={t("namedAction", { action: t(thread.settledAt ? "unsettle" : "settle"), title: thread.title })} onClick={() => onAction("settle")}><Check className="size-3" /></Button>}
      </div>}
    </m.div>}
  </ThreadContextMenu>;
});
