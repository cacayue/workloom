import { DiagnosticError } from "./diagnostic-error";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@base-ui/react/collapsible";
import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import { ArrowLeft, ArrowRight, PanelLeft, Check, ChevronDown, ChevronRight, ListFilter, Search, SquarePen, X } from "lucide-react";
import { useState } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import { draftHasUserContent, draftTitle, type DraftSession } from "@/features/thread/draft-store";
import type { useThreadIndex } from "@/features/thread/thread-index";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/cn";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { ProjectBadge } from "./project-badge";
import { DraftCard, SettledRow, ThreadRow } from "./sidebar-items";
import { rowKind } from "./sidebar-status";
import type { WorkbenchTabId } from "./use-thread-tabs";

const menuPopupStyle = "max-h-[var(--available-height)] min-w-[164px] overflow-auto rounded-lg border border-hairline bg-surface p-1 text-primary shadow-[var(--popover-shadow)]";
const menuItemStyle = "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-primary data-highlighted:bg-hover";

export function ThreadSidebar({ modal, blocked, index, activeId, open, drafts, openNew, openForProject, onDiscard, expanded, toggleSidebar, canGoBack, canGoForward, travel, onSettle }: {
  modal: boolean;
  blocked: boolean;
  index: ReturnType<typeof useThreadIndex>;
  activeId: WorkbenchTabId | null;
  open: (id: WorkbenchTabId) => void;
  drafts: Readonly<Record<string, DraftSession>>;
  openNew: (withProject: boolean) => void;
  openForProject: (projectId: string | null) => void;
  onDiscard: (id: string) => void;
  expanded: boolean;
  toggleSidebar: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  travel: (offset: -1 | 1) => void;
  onSettle: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const [search, setSearch] = useState("");
  const [groupByProject, setGroupByProject] = useState(true);
  const [onlyRunning, setOnlyRunning] = useState(false);
  const [collapsedProjects, setCollapsedProjects] = useState<ReadonlySet<string>>(() => new Set());
  const query = search.trim().toLowerCase();

  const visits = useUiStore(state => state.threadLastVisitedAt);
  const kindOf = (row: ThreadSummary) => rowKind(row, activeId === `thread:${row.id}`, visits[row.id]);
  const pinnedThreadIds = useUiStore(state => state.pinnedThreadIds);
  const togglePinThread = useUiStore(state => state.togglePinThread);
  const pins = new Set(pinnedThreadIds);
  const visiblePins = new Map<string, ThreadSummary>();
  const unpinnedRows: ThreadSummary[] = [];
  const settled: ThreadSummary[] = [];
  for (const row of index.rows) {
    const context = index.contexts[row.id];
    const matches = [row.title, context?.projectName, context?.branch, row.latestProvider]
      .some(value => value?.toLowerCase().includes(query));
    if (!matches) continue;
    if (row.settledAt !== null && !row.activeRun) {
      settled.push(row);
    } else if (!onlyRunning || row.activeRun) {
      if (pins.has(row.id) && row.settledAt === null) visiblePins.set(row.id, row);
      else unpinnedRows.push(row);
    }
  }

  const pinnedRows = pinnedThreadIds.flatMap(id => visiblePins.get(id) ?? []);
  const activeCount = pinnedRows.length + unpinnedRows.length;

  function renderThreadRow(thread: ThreadSummary, showProject: boolean, pinned = false) {
    return (
      <ThreadRow
        key={thread.id}
        kind={kindOf(thread)}
        thread={thread}
        context={index.contexts[thread.id]}
        active={`thread:${thread.id}` === activeId}
        pinned={pinned}
        onTogglePin={togglePinThread}
        showProject={showProject}
        settling={index.settlingIds.has(thread.id)}
        open={id => open(`thread:${id}`)}
        onSettle={onSettle}
      />
    );
  }

  const groups = new Map<string, ThreadSummary[]>();
  if (groupByProject) {
    for (const row of unpinnedRows) {
      const key = row.projectId ?? "";
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
  }
  const orderedGroups = [...groups.entries()].sort(([a], [b]) => {
    if (a === "" && b !== "") return 1;
    if (a !== "" && b === "") return -1;
    return 0;
  });

  const visibleDrafts = Object.values(drafts).flatMap(draft => {
    if (draft.phase !== "editing" || !draftHasUserContent(draft)) return [];
    const title = draftTitle(draft);
    const { projectId } = draft.binding;
    const project = projectId ? index.projectsById.get(projectId)?.name ?? t("projectMissing") : t("noProject");
    return [title, project].some(value => value.toLowerCase().includes(query))
      ? [{ draft, title, project, projectId }]
      : [];
  });

  const noMatches = !!query && visibleDrafts.length + activeCount + settled.length === 0;
  const empty = index.loading
    ? t("loading")
    : noMatches
      ? t("noMatches")
      : onlyRunning && activeCount === 0
        ? t("noRunning")
        : index.rows.length === 0 && visibleDrafts.length === 0
          ? t("noThreads")
          : null;

  function toggleGroup(projectKey: string) {
    setCollapsedProjects(current => {
      const next = new Set(current);
      if (next.has(projectKey)) next.delete(projectKey);
      else next.add(projectKey);
      return next;
    });
  }

  return (
    <aside
      id="thread-sidebar"
      aria-label={t("list")}
      role={modal ? "dialog" : undefined} aria-modal={modal || undefined}
      inert={!expanded || blocked}
      className={cn("w-[228px] shrink-0 flex-col border-r border-hairline bg-surface max-md:absolute max-md:top-10 max-md:bottom-0 max-md:left-11 max-md:z-20", expanded ? "flex" : "hidden")}
    >
      {expanded && <div className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline px-2">
        <Tooltip content={t("sidebar")} side="bottom" shortcut="⌘B">
          <Button data-overlay-close id="thread-sidebar-toggle" size="iconSm" className="size-7 aria-expanded:text-primary" aria-label={t("sidebar")}
            aria-controls="thread-sidebar" aria-expanded={true} aria-keyshortcuts="Meta+B Control+B" onClick={toggleSidebar}>
            <PanelLeft aria-hidden="true" />
          </Button>
        </Tooltip>
        <span className="mr-auto text-xs font-medium">Workloom</span>
        <Tooltip content={t("back")} side="bottom">
          <Button size="iconSm" aria-label={t("back")} disabled={!canGoBack} onClick={() => travel(-1)}><ArrowLeft aria-hidden="true" /></Button>
        </Tooltip>
        <Tooltip content={t("forward")} side="bottom">
          <Button size="iconSm" aria-label={t("forward")} disabled={!canGoForward} onClick={() => travel(1)}><ArrowRight aria-hidden="true" /></Button>
        </Tooltip>
      </div>}
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline px-2.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-1.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input
            type="search"
            aria-label={t("searchThreads")}
            placeholder={t("search")}
            value={search}
            onValueChange={setSearch}
            onKeyDown={event => {
              if (event.key !== "Escape") return;
              if (window.matchMedia("(width < 768px)").matches) return;
              event.preventDefault();
              if (search) setSearch("");
              else event.currentTarget.blur();
            }}
            className="h-7 w-full rounded-sm bg-transparent pr-6 pl-6 text-[12px] placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {search && <Button size="iconSm" aria-label={t("clearSearch")} className="absolute right-0.5 top-0.5 size-6" onClick={() => setSearch("")}><X className="size-3" /></Button>}
        </div>
        <Menu.Root>
          <Menu.Trigger
            aria-label={t("menu")}
            title={t("menu")}
            render={
              <Button
                size="iconSm"
                data-active={onlyRunning || !groupByProject || undefined}
                className="relative data-active:bg-active data-active:text-primary"
              />
            }
          >
            <ListFilter aria-hidden="true" />
            {onlyRunning && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-blue" aria-hidden="true" />}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-30">
              <Menu.Popup aria-label={t("menu")} className={menuPopupStyle}>
                <Menu.RadioGroup aria-label={t("group")} value={groupByProject} onValueChange={setGroupByProject}>
                  <Menu.RadioItem className={menuItemStyle} value={true}>
                    {t("byProject")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                  <Menu.RadioItem className={menuItemStyle} value={false}>
                    {t("byTime")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                </Menu.RadioGroup>
                <Menu.Separator className="my-1 border-t border-hairline" />
                <Menu.RadioGroup aria-label={t("filter")} value={onlyRunning} onValueChange={setOnlyRunning}>
                  <Menu.RadioItem className={menuItemStyle} value={false}>
                    {t("all")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                  <Menu.RadioItem className={menuItemStyle} value={true}>
                    {t("runningOnly")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                </Menu.RadioGroup>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <Tooltip content={t("newHint")} shortcut="⌘N" side="bottom">
          <Button size="iconSm" aria-label={t("newThread")} onClick={event => openNew(event.shiftKey)}>
            <SquarePen aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {index.error && <div role="alert" className="px-2 py-1 text-[12px] text-danger"><DiagnosticError error={index.error} action="threads" /></div>}

        {visibleDrafts.length > 0 && (
          <section className={cn("space-y-1", activeCount > 0 && "border-b border-hairline pb-2")} aria-label={t("drafts")}>
            {visibleDrafts.map(({ draft, title, project, projectId }) => {
              const id = `draft:${draft.id}` as const;
              return (
                <DraftCard
                  key={id}
                  draft={draft}
                  title={title}
                  project={project}
                  projectId={projectId}
                  active={activeId === id}
                  onOpen={() => open(id)}
                  onDiscard={() => onDiscard(draft.id)}
                />
              );
            })}
          </section>
        )}

        {pinnedRows.length > 0 && (
          <section aria-label={t("pins")} className={cn("space-y-0.5", unpinnedRows.length > 0 && "border-b border-hairline pb-2")}>
            {pinnedRows.map(row => renderThreadRow(row, true, true))}
          </section>
        )}

        {groupByProject ? (
          <div className="space-y-1.5">
            {orderedGroups.map(([projectKey, rows]) => {
              const groupName = projectKey
                ? index.projectsById.get(projectKey)?.name ?? t("projectMissing")
                : t("noProject");
              const isOpen = !!query || !collapsedProjects.has(projectKey);
              const kinds = isOpen ? null : new Set(rows.map(kindOf));
              const dot = kinds?.has("unread") ? ["bg-sage", t("unread")] : kinds?.has("running") || kinds?.has("queued") ? ["bg-blue", t("executing")] : null;
              return (
                <Collapsible.Root
                  key={projectKey || "__no_project__"}
                  open={isOpen}
                  onOpenChange={() => toggleGroup(projectKey)}
                >
                  <div className="group/project relative">
                  <Collapsible.Trigger className="flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-left hover:bg-hover">
                    <ProjectBadge projectId={projectKey || null} name={groupName} />
                    <span data-i18n-preserve={projectKey ? true : undefined} className="min-w-0 flex-1 truncate text-[12px] font-semibold text-primary">
                      {groupName}
                    </span>
                    {dot && <span className={cn("size-1.5 shrink-0 rounded-full", dot[0])}><span className="sr-only">{dot[1]}</span></span>}
                    <span className="min-w-5 text-center font-mono-code text-[11px] text-muted group-hover/project:invisible group-focus-within/project:invisible">{!isOpen && rows.length}</span>
                    <ChevronDown className={cn("size-3.5 shrink-0 text-muted transition-transform", !isOpen && "-rotate-90")} aria-hidden="true" />
                  </Collapsible.Trigger>
                  <Tooltip content={t("newInProject", { project: groupName })} side="right">
                    <Button size="iconSm" aria-label={t("newInProject", { project: groupName })} onClick={() => openForProject(projectKey || null)}
                      className="absolute top-1/2 right-6 size-6 -translate-y-1/2 pointer-events-none opacity-0 transition-opacity group-hover/project:pointer-events-auto group-hover/project:opacity-100 group-focus-within/project:pointer-events-auto group-focus-within/project:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100 [&_svg]:size-3">
                      <SquarePen aria-hidden="true" />
                    </Button>
                  </Tooltip>
                  </div>
                  <Collapsible.Panel className="space-y-0.5 pt-0.5 pl-4">
                    {rows.map(row => renderThreadRow(row, false))}
                  </Collapsible.Panel>
                </Collapsible.Root>
              );
            })}
          </div>
        ) : (
          <div className="space-y-0.5">
            {unpinnedRows.map(row => renderThreadRow(row, true))}
          </div>
        )}

        {!index.error && empty && <p className="px-2 py-2 text-[12px] text-secondary">{empty}</p>}
      </div>

      <Collapsible.Root defaultOpen={false} className="shrink-0 border-t border-hairline">
        <Collapsible.Trigger className="group flex h-9 w-full items-center gap-1.5 px-3 text-[12px] font-medium text-secondary hover:bg-hover">
          <span>{t("settled")}</span>
          <span className="ml-auto flex items-center gap-1.5 font-mono-code text-[11px] text-muted">
            <span>{settled.length}</span>
            <ChevronRight className="size-3.5 transition-transform group-data-[panel-open]:rotate-90" aria-hidden="true" />
          </span>
        </Collapsible.Trigger>
        <Collapsible.Panel className="max-h-[26dvh] space-y-0.5 overflow-y-auto px-2 pb-2">
          {settled.length > 0
            ? settled.map(thread => (
              <SettledRow
                key={thread.id}
                thread={thread}
                project={thread.projectId ? index.contexts[thread.id]?.projectName : undefined}
                active={`thread:${thread.id}` === activeId}
                settling={index.settlingIds.has(thread.id)}
                onOpen={() => open(`thread:${thread.id}`)}
                onUnsettle={() => void index.unsettle(thread.id)}
              />
            ))
            : <p className="px-2 py-1.5 text-[11.5px] text-muted">{t("noSettled")}</p>}
        </Collapsible.Panel>
      </Collapsible.Root>
    </aside>
  );
}
