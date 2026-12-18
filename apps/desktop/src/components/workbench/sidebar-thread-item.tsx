import type { PointerEvent } from "react";
import { PreviewCard } from "@base-ui/react/preview-card";
import { Check, FolderGit, GitBranch, Pin } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Project } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { MotionMenuHighlight, anchorToDocumentClock } from "@/components/ui/motion";
import type { useThreadIntentPrefetch } from "@/features/thread/use-thread-intent-prefetch";
import { cn } from "@/lib/cn";
import { CompactThreadRow, SidebarTime } from "./sidebar-items";
import { ProjectBadge } from "./project-badge";
import { ThreadContextMenu, type ThreadAction } from "./sidebar-context-menus";
import type { SidebarThread, HoverPayload } from "./thread-hover-card";
import { indicators } from "./sidebar-status";

export function SidebarThreadItem({ row, project, hover, active, pinned, showProject = pinned, onOpen, onAction, intent, pending = false, filtered = false, quickActions = false }: {
  row: SidebarThread; project: Project | undefined; hover: ReturnType<typeof PreviewCard.createHandle<HoverPayload>>;
  active: boolean; pinned: boolean; showProject?: boolean; onOpen: (id: string) => void; onAction: (action: ThreadAction) => void;
  intent?: ReturnType<typeof useThreadIntentPrefetch>; pending?: boolean; filtered?: boolean; quickActions?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const name = project?.name ?? t(row.thread.projectId ? "projectMissing" : "noProject");
  const { thread, state } = row;
  const running = thread.activeDelegationCount ?? 0;
  const decisions = thread.pendingRequestCount ?? 0;
  const { icon: Icon, ink, text } = indicators[state];
  const status = state === "working" && thread.activeRun?.status === "queued" ? t("queued") : t(text);
  const context = (showProject ? name + " · " : "") + (row.branch ?? t(thread.worktreeId ? "branchUnknown" : thread.projectId ? "directory" : "noProject"));
  const trigger = {
    handle: hover, payload: { row, project },
    closeDelay: 0,
    onPointerEnter: (event: PointerEvent) => intent?.enter(thread.id, event.pointerType),
    onPointerDown: () => { hover.close(); intent?.down(thread.id); },
    onPointerLeave: () => intent?.leave(thread.id),
  };
  return <ThreadContextMenu pinned={pinned} busy={!!thread.activeRun} completed={row.completed}
    path={row.path} branch={row.branch} settled={!!thread.settledAt} filtered={filtered} hasProject={project?.status === "active"} pending={pending} onAction={onAction}>
    {thread.settledAt && !thread.activeRun ? <CompactThreadRow thread={thread} project={project?.name} active={active} settling={pending}
      onOpen={() => { hover.close(); onOpen(thread.id); }} onUnsettle={() => onAction("settle")}
      renderButton={button => <PreviewCard.Trigger {...trigger} render={button} />} /> : <div className="group relative">
      <PreviewCard.Trigger {...trigger} render={<button type="button" aria-current={active || undefined}
        onClick={() => { hover.close(); onOpen(thread.id); }} className={cn(
          "motion-interactive relative isolate w-full min-w-0 cursor-pointer space-y-1 rounded-md border px-2 py-1.5 text-left",
          quickActions && "group-hover:pr-14 group-focus-within:pr-14 [@media(hover:none)]:pr-14",
          state === "attention" && "before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-signal",
          active
            ? "border-hairline text-primary"
            : cn("border-transparent hover:bg-hover", state === "idle" || state === "working" ? "text-secondary hover:text-primary" : "text-primary"),
        )}>
        {active && <MotionMenuHighlight layoutId={pinned ? "sidebar-pinned" : "sidebar-thread"} className="-z-10 bg-active" />}
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            data-i18n-preserve
            onAnimationStart={!active && state === "working" ? event => anchorToDocumentClock(event, "motion-shimmer") : undefined}
            className={cn("min-w-0 flex-1 truncate text-[12.5px] font-medium", !active && state === "working" && "motion-shimmer")}
          >
            {thread.title}
          </span>
          {running > 0 && <span className="text-xs text-secondary">{t("delegationRunningCount", { count: running })}</span>}
          {decisions > 0 && <span className="text-xs text-amber">{t("delegationPending", { count: decisions })}</span>}
          <span className={ink} title={status}><span className="sr-only">{status}</span>{state === "idle" && quickActions ? <SidebarTime value={thread.updatedAt} /> : state !== "idle" && <Icon className={cn("size-3.5", state === "working" && "motion-safe:animate-spin")} />}</span></span>
        <span className="flex min-w-0 items-center gap-1.5 text-muted">
          {pinned ? (
            <ProjectBadge compact projectId={thread.projectId} name={name} />
          ) : thread.worktreeId ? (
            <FolderGit className="size-3 shrink-0" aria-hidden="true" />
          ) : (
            <GitBranch className="size-3 shrink-0" aria-hidden="true" />
          )}
          <span data-i18n-preserve className="truncate font-mono-code text-[11px]">{context}</span>
        </span>
      </button>} />
      {quickActions && <div className={cn(
        "motion-crossfade pointer-events-none absolute top-1 right-1 flex items-center rounded-md opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
        active ? "border border-hairline bg-elevated" : "bg-hover",
      )}>
        <Button size="iconSm" aria-label={t(pinned ? "unpin" : "pin")} onClick={() => onAction("pin")}><Pin className="size-3" /></Button>
        {!thread.activeRun && <Button size="iconSm" disabled={pending} aria-label={t("namedAction", { action: t(thread.settledAt ? "unsettle" : "settle"), title: thread.title })} onClick={() => onAction("settle")}><Check className="size-3" /></Button>}
      </div>}
    </div>}
  </ThreadContextMenu>;
}
