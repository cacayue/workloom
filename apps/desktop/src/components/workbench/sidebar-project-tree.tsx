import { Collapsible } from "@base-ui/react/collapsible";
import { LoaderCircle, Folder, FolderOpen, Inbox, Pin, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ThreadSummary } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import { ProjectContextMenu, type ProjectAction } from "./sidebar-context-menus";
import { SidebarTime } from "./sidebar-items";
import { indicators, statusText, type SidebarStatus } from "./sidebar-status";

type GroupProps = {
  projectId?: string | null;
  name: string;
  hint?: string | undefined;
  fullLabel?: string | undefined;
  currentDraft?: boolean | undefined;
  pinned?: boolean;
  unassigned: boolean;
  count: number;
  open: boolean;
  signal?: ReactNode;
  onToggle: () => void;
  onNew: () => void;
  onAction?: ((action: ProjectAction) => void) | undefined;
  children: ReactNode;
};

export function ProjectTreeGroup({ projectId, name, hint, fullLabel, currentDraft, pinned = false, unassigned, count, open, signal, onToggle, onNew, onAction, children }: GroupProps) {
  const { t } = useTranslation("workbench");
  const Icon = unassigned ? Inbox : open && count ? FolderOpen : Folder;
  const fullName = hint ? `${name} · ${hint}` : name;
  const description = hint && fullLabel !== fullName ? fullLabel : undefined;
  const create = t("newInProject", { project: fullName });
  const style = "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-[13px] font-semibold hover:bg-hover";
  const label = <><Icon aria-hidden className="size-4 shrink-0 text-secondary" />
    <span data-i18n-preserve={unassigned || projectId === null ? undefined : true} className="flex min-w-0 flex-1 items-baseline gap-1 truncate">
      <span className="truncate">{name}</span>
      {hint && <span className="shrink-0 font-normal text-secondary">· {hint}</span>}
    </span>
    {pinned && <Pin aria-hidden className="size-3 shrink-0 text-muted" />}</>;
  if (!count && !unassigned) {
    const empty = <button type="button" className={cn(style, "motion-interactive aria-current:bg-active")}
      aria-current={currentDraft || undefined} title={description ? `${description} · ${create}` : create} aria-label={create}
      onClick={onNew}>{label}<Plus aria-hidden className="size-4 shrink-0 text-secondary" /></button>;
    return onAction ? <ProjectContextMenu pinned={pinned} onAction={onAction}>{empty}</ProjectContextMenu> : empty;
  }
  const header = <div className={cn("group/project relative", currentDraft && "rounded-md bg-active")}>
    <Collapsible.Trigger className={cn(style, "motion-interactive")} title={description ?? fullName}>{label}
      {!open && signal}
      <span className="w-4 shrink-0 text-center text-xs font-normal tabular-nums text-secondary group-hover/project:invisible group-focus-within/project:invisible [@media(hover:none)]:invisible">{count}</span>
    </Collapsible.Trigger>
    <Button size="iconSm" title={description ?? create} aria-label={create} onClick={onNew}
      className="motion-crossfade absolute top-1.5 right-1 bg-hover opacity-0 group-hover/project:opacity-100 group-focus-within/project:opacity-100 [@media(hover:none)]:opacity-100">
      <Plus className="size-4" />
    </Button>
  </div>;
  return <Collapsible.Root open={open} onOpenChange={onToggle}>
    {onAction ? <ProjectContextMenu pinned={pinned} onAction={onAction}>{header}</ProjectContextMenu> : header}
    <CollapsiblePanel className="mb-2 ml-4 space-y-0.5 border-l border-current/15 pl-2">
      {!count && <p className="px-2 py-1.5 text-xs text-muted">{t("noThreads")}</p>}
      {children}
    </CollapsiblePanel>
  </Collapsible.Root>;
}

export function ProjectConversation({ thread, active, state, onOpen }: {
  thread: ThreadSummary; active: boolean; state: SidebarStatus; onOpen: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const { icon: Icon, ink } = indicators[state];
  const label = statusText(t, state, thread.activeDelegationCount ?? 0);
  return <button type="button" aria-current={active || undefined} title={thread.title} onClick={() => onOpen(thread.id)}
    className={cn("workspace-item block w-full rounded-lg px-2 py-1.5 text-left",
      active ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary")}>
    <span data-i18n-preserve className={cn("line-clamp-2 text-[13px]/[18px] [overflow-wrap:anywhere]", active && "font-medium")}>{thread.title}</span>
    <span className="mt-0.5 flex items-center gap-1.5 leading-4 [&>time]:text-secondary">
      {state !== "idle" && <><Icon aria-hidden className={cn("size-3.5 shrink-0", ink, Icon === LoaderCircle && state === "running" && "motion-safe:animate-spin")} /><span className="sr-only">{label}</span></>}
      <SidebarTime value={thread.updatedAt} />
    </span>
  </button>;
}
