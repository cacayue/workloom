import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight, Plus, Pin } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import { ProjectContextMenu, type ProjectAction } from "./sidebar-context-menus";

export function SidebarProjectGroup({ projectId, name, hint, fullLabel, currentDraft, open, pinned, count, signal, onToggle, onAction, onNew, children }: {
  fullLabel?: string | undefined;
  currentDraft?: boolean | undefined; projectId: string | null; name: string; hint?: string | undefined; open: boolean; pinned: boolean; count: number; signal: ReactNode;
  onToggle: () => void; onAction?: ((action: ProjectAction) => void) | undefined; onNew: () => void; children: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const label = hint ? `${name} · ${hint}` : name;
  const description = hint && fullLabel !== label ? fullLabel : undefined;
  const title = hint ? <>
    <span className="truncate">{name}</span>
    <span className="max-w-full whitespace-normal [overflow-wrap:anywhere]">· {hint}</span>
  </> : name;
  if (projectId && !count) {
    const row = <button type="button" onClick={onNew} title={description ?? label}
      aria-label={t("newInProject", { project: label })} aria-current={currentDraft || undefined}
      className="group motion-interactive flex min-h-8 w-full items-center gap-1.5 rounded-md px-2 text-left hover:bg-hover aria-current:bg-active">
      <span data-i18n-preserve className="flex min-w-0 flex-1 flex-wrap gap-x-1 truncate py-1 text-[13px]/4 font-semibold text-primary">{title}</span>
      {pinned && <Pin className="size-3 text-muted" aria-hidden />}
      <Plus aria-hidden className="size-3.5 shrink-0 text-primary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100" />
    </button>;
    return onAction ? <ProjectContextMenu pinned={pinned} onAction={onAction}>{row}</ProjectContextMenu> : row;
  }
  const header = <div className={cn("group relative", currentDraft && "rounded-md bg-active")}>
    <Collapsible.Trigger title={description} className="motion-interactive flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left hover:bg-hover">
      <ChevronRight className={cn("size-3 shrink-0 text-muted motion-chevron", open && "rotate-90")} />
      <span data-i18n-preserve={projectId ? true : undefined} className="flex min-w-0 flex-1 flex-wrap gap-x-1 truncate py-1 text-[13px]/4 font-semibold text-primary">{title}</span>
      {pinned && <Pin className="size-3 text-muted" />}
      {signal}
      <span className="w-5 text-center font-mono-code text-[11px] text-muted group-hover:invisible group-has-[:focus-visible]:invisible [@media(hover:none)]:invisible">{count}</span>
    </Collapsible.Trigger>
    <Button size="iconSm" title={description ?? t("newThread")} aria-label={t("newInProject", { project: label })} onClick={onNew}
      className="motion-crossfade absolute top-1 right-1 bg-hover opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100"><Plus className="size-3" /></Button>
  </div>;
  return <Collapsible.Root open={open} onOpenChange={onToggle}>
    {onAction ? <ProjectContextMenu pinned={pinned} onAction={onAction}>{header}</ProjectContextMenu> : header}
    <CollapsiblePanel className="space-y-0.5 py-0.5 pl-2">
      {!count && <p className="px-2 py-1.5 text-xs text-muted">{t("noThreads")}</p>}
      {children}
    </CollapsiblePanel>
  </Collapsible.Root>;
}
