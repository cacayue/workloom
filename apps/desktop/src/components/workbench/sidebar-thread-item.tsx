import { m } from "motion/react";
import type { PointerEvent } from "react";
import { Check, Pin } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Project } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { MOTION_FAST } from "@/components/ui/motion";
import type { useThreadIntentPrefetch } from "@/features/thread/use-thread-intent-prefetch";
import { cn } from "@/lib/cn";
import { CompactThreadRow, SidebarTime } from "./sidebar-items";
import { ProjectBadge } from "./project-badge";
import { ThreadContextMenu, type ThreadAction } from "./sidebar-context-menus";
import { InspectThread, type SidebarThread } from "./paper-scale";
import { indicators } from "./sidebar-status";

export function SidebarThreadItem({ row, project, projectLabel, active, pinned, showProject = pinned, onOpen, onAction, intent, pending = false, filtered = false, quickActions = false, layoutVersion }: {
  row: SidebarThread; project: Project | undefined; projectLabel: string;
  active: boolean; pinned: boolean; showProject?: boolean; onOpen: (id: string) => void; onAction: (action: ThreadAction) => void;
  intent?: ReturnType<typeof useThreadIntentPrefetch>; pending?: boolean; filtered?: boolean; quickActions?: boolean;
  layoutVersion: string;
}) {
  const { t } = useTranslation("workbench");
  const { thread, state } = row;
  const running = thread.activeDelegationCount ?? 0;
  const decisions = thread.pendingRequestCount ?? 0;
  const { icon: Icon, ink, text } = indicators[state];
  const status = state === "working" && thread.activeRun?.status === "queued" ? t("queued") : t(text);
  const context = (showProject && projectLabel ? projectLabel + " · " : "") + (row.branch ?? t(thread.worktreeId ? "branchUnknown" : thread.projectId ? "directory" : "noProject"));
  const trigger = {
    onPointerEnter: (event: PointerEvent) => { if (event.pointerType === "mouse") intent?.enter(thread.id); },
    onPointerDown: (event: PointerEvent) => { if (event.button === 0) intent?.down(thread.id); },
    onPointerLeave: () => intent?.leave(thread.id),
    onFocus: (event: React.FocusEvent<HTMLButtonElement>) => {
      if (event.currentTarget.matches(":focus-visible")) intent?.enter(thread.id);
    },
    onBlur: () => intent?.leave(thread.id),
  };
  return <ThreadContextMenu pinned={pinned} busy={!!thread.activeRun} completed={row.completed}
    path={row.path} branch={row.branch} settled={!!thread.settledAt} filtered={filtered} hasProject={project?.status === "active"} pending={pending} onAction={onAction}>
    {thread.settledAt && !thread.activeRun ? <CompactThreadRow thread={thread} project={project?.name} active={active} settling={pending}
      onOpen={() => onOpen(thread.id)} onUnsettle={() => onAction("settle")}
      intentProps={trigger} /> : <m.div layout="position" layoutDependency={layoutVersion} transition={MOTION_FAST} className="group relative">
      <button {...trigger} type="button" aria-current={active || undefined}
        title={thread.title + " · " + context}
        onClick={() => onOpen(thread.id)} className={cn(
          "motion-interactive flex h-9 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left",
          quickActions && (thread.activeRun
            ? "group-hover:pr-14 group-has-[:focus-visible]:pr-14 [@media(hover:none)]:pr-14"
            : "group-hover:pr-20 group-has-[:focus-visible]:pr-20 [@media(hover:none)]:pr-20"),
          active ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary",
        )}>
        {showProject && <ProjectBadge compact projectId={thread.projectId} name={project?.name ?? ""} />}
        <span data-i18n-preserve className="min-w-0 flex-1 truncate text-[13px]">{thread.title}</span>
        {running > 0 && <span className="text-xs text-secondary" aria-label={t("delegationRunningCount", { count: running })}>↳{running}</span>}
        {decisions > 0 && <span className="text-xs text-amber" aria-label={t("delegationPending", { count: decisions })}>{decisions}</span>}
        <span className={cn(ink, state === "idle" && "sr-only")} title={status}><span className="sr-only">{status}</span>{state !== "idle" && <Icon className={cn("size-3.5", state === "working" && "motion-safe:animate-spin")} />}</span>
        {quickActions && <span className="shrink-0 group-hover:hidden group-has-[:focus-visible]:hidden [@media(hover:none)]:hidden"><SidebarTime value={thread.updatedAt} /></span>}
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
}
