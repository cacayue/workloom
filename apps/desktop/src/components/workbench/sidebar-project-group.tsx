import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight, Plus, Pin, SquarePen } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import { ProjectBadge } from "./project-badge";
import { ProjectContextMenu, type ProjectAction } from "./sidebar-context-menus";

export function SidebarProjectGroup({ projectId, name, currentDraft, open, pinned, count, signal, onToggle, onAction, onNew, children }: {
  currentDraft?: boolean | undefined; projectId: string | null; name: string; open: boolean; pinned: boolean; count: number; signal: ReactNode;
  onToggle: () => void; onAction?: ((action: ProjectAction) => void) | undefined; onNew: () => void; children: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  if (projectId && !count) {
    const row = <button type="button" onClick={onNew} title={name}
      aria-label={t("newInProject", { project: name })} aria-current={currentDraft || undefined}
      className="group motion-interactive flex h-8 w-full items-center gap-1.5 rounded-md pr-2 pl-6 text-left hover:bg-hover aria-current:bg-active">
      <ProjectBadge projectId={projectId} name={name} />
      <span data-i18n-preserve className="min-w-0 flex-1 truncate text-xs font-semibold text-primary">{name}</span>
      {pinned && <Pin className="size-3 text-muted" aria-hidden />}
      <Plus aria-hidden className="size-3.5 shrink-0 text-primary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100" />
    </button>;
    return onAction ? <ProjectContextMenu pinned={pinned} onAction={onAction}>{row}</ProjectContextMenu> : row;
  }
  const header = <div className={cn("group relative", currentDraft && "rounded-md bg-active")}>
    <Collapsible.Trigger className="motion-interactive flex h-8 w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-left hover:bg-hover">
      <ChevronRight className={cn("size-3 shrink-0 text-muted motion-chevron", open && "rotate-90")} />
      <ProjectBadge projectId={projectId} name={name} />
      <span data-i18n-preserve={projectId ? true : undefined} className="min-w-0 flex-1 truncate text-xs font-semibold text-primary">{name}</span>
      {pinned && <Pin className="size-3 text-muted" />}
      {signal}
      <span className="w-5 text-center font-mono-code text-[11px] text-muted group-hover:invisible group-focus-within:invisible">{count}</span>
    </Collapsible.Trigger>
    <Button size="iconSm" title={t("newThread")} aria-label={t("newInProject", { project: name })} onClick={onNew}
      className="motion-crossfade absolute top-1 right-1 bg-hover opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"><SquarePen className="size-3" /></Button>
  </div>;
  return <Collapsible.Root open={open} onOpenChange={onToggle}>
    {onAction ? <ProjectContextMenu pinned={pinned} onAction={onAction}>{header}</ProjectContextMenu> : header}
    <CollapsiblePanel className="ml-3 space-y-0.5 border-l border-tree-guide py-1 pl-1.5">
      {!count && <p className="px-2 py-1.5 text-xs text-muted">{t("noThreads")}</p>}
      {children}
    </CollapsiblePanel>
  </Collapsible.Root>;
}
