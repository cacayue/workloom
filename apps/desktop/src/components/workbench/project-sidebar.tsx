import { useTranslation } from "react-i18next";
import { Collapsible } from "@base-ui/react/collapsible";
import { PreviewCard } from "@base-ui/react/preview-card";
import { ChevronRight, FolderPlus, Pin } from "lucide-react";
import { useState, type ComponentProps } from "react";
import type { Project } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import { SettledRow } from "./sidebar-items";
import { groupPriority, indicators } from "./sidebar-status";
import { SidebarThreadItem } from "./sidebar-thread-item";
import type { ProjectAction, ThreadAction } from "./sidebar-context-menus";
import { ThreadHoverCard, type HoverPayload, type SidebarThread } from "./thread-hover-card";
import { SidebarProjectGroup as ProjectGroup } from "./sidebar-project-group";
import { SidebarUndoNotice } from "./sidebar-undo-notice";

export interface SidebarProjectGroup { project: Project; rows: readonly SidebarThread[] }

export function ProjectSidebar({ groups, selected, collapsed, pinnedProjects, pinnedThreads, notice, onUndo, onExpire, onToggle, onOpen, onAdd, onProjectAction, onThreadAction, loading, error, onRetry, onUnsettle, filterName, onClearFilter }: {
  groups: readonly SidebarProjectGroup[]; selected: string | null; collapsed: ReadonlySet<string>;
  pinnedProjects: ReadonlySet<string>; pinnedThreads: ReadonlySet<string>; onToggle: (projectId: string) => void; onUnsettle: (id: string) => void;
  onOpen: (id: string) => void; onAdd: () => void;
  onProjectAction: (project: Project, action: ProjectAction) => void;
  onThreadAction: (row: SidebarThread, action: ThreadAction) => void; loading?: boolean; error?: string | undefined; onRetry: () => void;
  filterName?: string | undefined; onClearFilter: () => void;
} & ComponentProps<typeof SidebarUndoNotice>) {
  const { t } = useTranslation("workbench");
  const [hover] = useState(() => PreviewCard.createHandle<HoverPayload>());
  const visibleGroups = groups.filter(group => group.project.status === "active")
    .sort((a, b) => Number(pinnedProjects.has(b.project.id)) - Number(pinnedProjects.has(a.project.id)));
  const settled = visibleGroups.flatMap(({ project, rows }) => rows.filter(r => r.thread.settledAt && !r.thread.archivedAt).map(row => ({ project, row })));
  const activeGroups = visibleGroups.map(group => ({ ...group, rows: group.rows.filter(r => !r.thread.settledAt && !r.thread.archivedAt) }));
  const pins = activeGroups.flatMap(({ project, rows }) => rows.filter(row => pinnedThreads.has(row.thread.id)).map(row => ({ project, row })));

  function threadRow(row: SidebarThread, project: Project, pinned: boolean) {
    return <SidebarThreadItem key={row.thread.id} row={row} project={project} hover={hover} pinned={pinned}
      active={row.thread.id === selected} onOpen={onOpen} onAction={action => onThreadAction(row, action)} />;
  }

  return <aside aria-label="项目与线程" className="flex h-full min-h-0 w-[228px] max-w-full flex-col border-r border-hairline bg-surface text-primary">
    <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline px-3">
      <h2 className="text-sm font-semibold">项目</h2><Button size="iconSm" aria-label="添加项目" title="添加项目" onClick={onAdd}><FolderPlus /></Button>
    </header>
    <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
      {filterName && <Button size="xs" onClick={onClearFilter}>清除筛选 · {filterName}</Button>}
      {loading && <output className="block p-2 text-xs text-muted">正在读取项目…</output>}
      {error && <div role="alert" className="p-2 text-xs text-danger">{error} <Button size="xs" onClick={onRetry}>重试</Button></div>}
      {!loading && !error && !activeGroups.length && <Button size="sm" onClick={onAdd}>添加第一个项目</Button>}
      {pins.length > 0 && <section aria-label="置顶线程" className="space-y-0.5 border-b border-hairline pb-2">
        <h3 className="flex items-center gap-1.5 px-2 py-1 text-xs text-muted"><Pin className="size-3" />置顶线程</h3>
        {pins.map(({ project, row }) => threadRow(row, project, true))}
      </section>}
      {activeGroups.map(({ project, rows }) => {
        const open = !collapsed.has(project.id);
        const signal = !open && groupPriority.find(kind => rows.some(row => row.state === kind));
        return <ProjectGroup key={project.id} projectId={project.id} name={project.name} open={open} count={rows.length}
          pinned={pinnedProjects.has(project.id)} onToggle={() => onToggle(project.id)}
          onAction={action => onProjectAction(project, action)} onNew={() => onProjectAction(project, "newThread")}
          signal={signal && <span className={cn("size-1.5 rounded-full", indicators[signal].dot)}><span className="sr-only">{t(indicators[signal].text)}</span></span>}>
            {rows.length > 0 && rows.every(row => pinnedThreads.has(row.thread.id)) && <p className="px-2 py-1.5 text-xs text-muted">对话均已置顶</p>}
            {rows.filter(row => !pinnedThreads.has(row.thread.id)).map(row => threadRow(row, project, false))}
        </ProjectGroup>;
      })}
    </div>
    <Collapsible.Root className="shrink-0">
      <SidebarUndoNotice notice={notice} onUndo={onUndo} onExpire={onExpire}>
        <Collapsible.Trigger className="group flex h-full w-full items-center gap-2 px-3 text-secondary hover:bg-hover">
          已收尾<span className="ml-auto font-mono-code">{settled.length}</span><ChevronRight className="size-3 motion-chevron group-data-[panel-open]:rotate-90" />
        </Collapsible.Trigger>
      </SidebarUndoNotice>
      <CollapsiblePanel className="max-h-[26dvh] overflow-auto px-2 pb-2">{settled.length ? settled.map(({ project, row }) =>
        <SettledRow key={row.thread.id} thread={row.thread} project={project.name} active={selected === row.thread.id} settling={false}
          onOpen={() => onOpen(row.thread.id)} onUnsettle={() => onUnsettle(row.thread.id)} />) : <p className="px-1 py-1.5 text-xs text-muted">暂无已收尾会话</p>}</CollapsiblePanel>
    </Collapsible.Root>
    <ThreadHoverCard handle={hover} />
  </aside>;
}
