import { Collapsible } from "@base-ui/react/collapsible";
import { Input } from "@base-ui/react/input";
import { Check, ChevronRight, GitBranch, ListFilter, Search, SquarePen, Undo2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import { draftHasUserContent, type DraftSession } from "@/features/thread/draft-store";
import { threadStatus, threadTitle, type ThreadContext, type useThreadIndex } from "@/features/thread/thread-index";
import { cn } from "@/lib/cn";
import { StatusDot } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import type { WorkbenchTabId } from "./use-thread-tabs";

const relativeTime = new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto", style: "narrow" });
function formatTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  if (minutes < 1440) return relativeTime.format(-Math.floor(minutes / 60), "hour");
  return relativeTime.format(-Math.floor(minutes / 1440), "day");
}

function projectBadge(name: string, hasProject: boolean) {
  if (!hasProject) return "通用";
  const chars = [...name.trim()].slice(0, 2).join("");
  return /^[a-zA-Z]{2}$/.test(chars) ? chars.toUpperCase() : chars || "项目";
}

const rowActionStyle = "absolute right-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

function ThreadCard({ thread, context, active, open, action }: {
  thread: ThreadSummary;
  context: ThreadContext | undefined;
  active: boolean;
  open: (id: string) => void;
  action?: ReactNode;
}) {
  const title = threadTitle(thread);
  const project = context?.projectName ?? "通用对话";
  const badge = projectBadge(project, !!thread.projectId);
  const branch = context?.branch;
  const provider = thread.latestProvider ?? "未绑定";
  const status = threadStatus(thread);

  return (
    <div className="group relative">
      <Button
        aria-current={active ? "true" : undefined}
        aria-label={`${title} · ${status.label} · ${project} · ${provider}`}
        title={title}
        className="grid h-auto w-full grid-cols-[minmax(0,1fr)] gap-1 rounded-md px-2.5 py-2 text-left font-normal hover:bg-hover aria-[current=true]:bg-active [&_svg]:size-2.5"
        onClick={() => open(thread.id)}
      >
        <span className={cn("flex w-full items-center gap-1.5 text-[11px]/4 text-secondary", action && "pr-6")}>
          <span className="shrink-0 rounded-sm border border-hairline bg-canvas px-1 font-mono-code text-[9.5px]/4 text-muted">
            {badge}
          </span>
          <span className="min-w-0 flex-1 truncate">{project}</span>
          <time dateTime={thread.updatedAt} title={new Date(thread.updatedAt).toLocaleString()} className="shrink-0 font-mono-code text-[10px] text-muted">
            {formatTime(thread.updatedAt)}
          </time>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[12.5px]/4 font-medium text-primary">
          {thread.block && <StatusDot tone={status.tone} pulse={status.label === "运行中"} />}
          <span className="truncate">{title}</span>
        </span>
        <span className="flex min-w-0 items-center justify-between gap-1.5 font-mono-code text-[10px]/4 text-muted">
          <span className="flex min-w-0 items-center gap-1" title={branch ?? undefined}>
            {branch && <GitBranch className="shrink-0" aria-hidden="true" />}
            <span className="truncate">{branch ?? (thread.worktreeId ? "Worktree 分支未知" : thread.projectId ? "项目目录" : "无分支")}</span>
          </span>
          <span className="max-w-[45%] shrink-0 truncate" title={provider}>
            {provider}
          </span>
        </span>
      </Button>
      {action}
    </div>
  );
}

function Drawer({ name, count, alignCount = "left", defaultOpen, children }: {
  name: string;
  count: number;
  alignCount?: "left" | "right";
  defaultOpen: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className="shrink-0 border-t border-hairline">
      <Collapsible.Trigger className="group flex h-8 w-full items-center gap-1.5 px-2.5 text-[11.5px] font-medium text-secondary hover:bg-hover">
        <span>{name}</span>
        {alignCount === "left" && <span className="font-mono-code text-[10.5px] text-muted">{count}</span>}
        <span className="ml-auto flex items-center gap-1 font-mono-code text-[10.5px] text-muted">
          {alignCount === "right" && <span>{count}</span>}
          <ChevronRight className="size-3 group-data-[panel-open]:rotate-90" aria-hidden="true" />
        </span>
      </Collapsible.Trigger>
      <Collapsible.Panel className="max-h-[22dvh] space-y-1 overflow-y-auto px-2 pb-2 empty:hidden">
        {children}
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

export function ThreadSidebar({ index, activeId, open, drafts, openNew, onDiscard, expanded, onSettle }: {
  index: ReturnType<typeof useThreadIndex>;
  activeId: WorkbenchTabId | null;
  open: (id: WorkbenchTabId) => void;
  drafts: Readonly<Record<string, DraftSession>>;
  openNew: (withProject: boolean) => void;
  onDiscard: (id: string) => void;
  expanded: boolean;
  onSettle: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [groupByProject, setGroupByProject] = useState(false);
  const query = search.trim().toLowerCase();
  const regular: ThreadSummary[] = [];
  const working: ThreadSummary[] = [];
  const settled: ThreadSummary[] = [];
  for (const row of index.rows) {
    const context = index.contexts[row.id];
    const matches = [threadTitle(row), context?.projectName, context?.branch, row.latestProvider ?? "未绑定"]
      .some(value => value?.toLowerCase().includes(query));
    if (!matches) continue;
    if (row.block) working.push(row);
    else if (row.settledAt !== null) settled.push(row);
    else regular.push(row);
  }

  function card(thread: ThreadSummary) {
    return <ThreadCard key={thread.id} thread={thread} context={index.contexts[thread.id]} active={`thread:${thread.id}` === activeId} open={id => open(`thread:${id}`)}
      action={!thread.block && (
        <Tooltip content="收尾会话" side="right">
          <Button size="iconSm" aria-label="收尾会话" disabled={index.settlingIds.has(thread.id)}
            className={cn(rowActionStyle, "top-1")} onClick={() => onSettle(thread.id)}>
            <Check aria-hidden="true" />
          </Button>
        </Tooltip>
      )} />;
  }

  function settledRow(thread: ThreadSummary) {
    const title = threadTitle(thread);
    const project = thread.projectId ? index.contexts[thread.id]?.projectName : undefined;
    return (
      <div key={thread.id} className="group relative">
        <Button aria-current={`thread:${thread.id}` === activeId ? "true" : undefined} title={title} onClick={() => open(`thread:${thread.id}`)}
          className="h-8 w-full justify-start px-2.5 pr-8 text-left font-normal aria-[current=true]:bg-active">
          <span className="min-w-0 flex-1 truncate">{title}</span>
          {project && <span title={project} className="max-w-[28%] truncate text-[11px] text-muted">{project}</span>}
          <time dateTime={thread.updatedAt} title={new Date(thread.updatedAt).toLocaleString()}
            className="shrink-0 font-mono-code text-[10px] text-muted">{formatTime(thread.updatedAt)}</time>
        </Button>
        <Tooltip content="取消收尾" side="right">
          <Button size="iconSm" aria-label="取消收尾" disabled={index.settlingIds.has(thread.id)}
            className={cn(rowActionStyle, "top-1")} onClick={() => void index.unsettle(thread.id)}>
            <Undo2 aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    );
  }

  const groups = new Map<string, ThreadSummary[]>();
  if (groupByProject) {
    for (const row of regular) {
      const project = row.projectId ?? "";
      const group = groups.get(project);
      if (group) group.push(row);
      else groups.set(project, [row]);
    }
  }
  const visibleDrafts = Object.values(drafts).flatMap(draft => {
    if (draft.phase !== "editing" || !draftHasUserContent(draft)) return [];
    const title = draft.prompt.split(/\r\n?|[\n\u2028\u2029]/).find(line => /\S/.test(line))?.trim() ?? "";
    const { projectId } = draft.binding;
    const project = projectId ? index.projectsById.get(projectId)?.name ?? "项目不可用" : "通用对话";
    return [title, project].some(value => value.toLowerCase().includes(query)) ? [{ draft, title, project }] : [];
  });
  const noMatches = !!query && visibleDrafts.length + regular.length + working.length + settled.length === 0;
  const empty = index.loading ? "正在读取对话…" : noMatches ? "无匹配对话" : index.rows.length === 0 && visibleDrafts.length === 0 ? "暂无对话" : null;

  return (
    <aside
      id="thread-sidebar"
      aria-label="对话列表"
      inert={!expanded}
      className={cn("w-[224px] shrink-0 flex-col border-r border-hairline bg-surface max-md:absolute max-md:top-10 max-md:bottom-0 max-md:left-11 max-md:z-20", expanded ? "flex" : "hidden")}
    >
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline px-2.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-1.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input type="search" aria-label="搜索对话" placeholder="Search" value={search}
            onValueChange={setSearch}
            onKeyDown={event => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              if (search) setSearch("");
              else event.currentTarget.blur();
            }}
            className="h-7 w-full rounded-sm bg-transparent pr-1.5 pl-6 text-[12px] placeholder:text-muted"
          />
        </div>
        <Tooltip content={groupByProject ? "按时间平铺" : "按项目分组"} side="bottom">
          <Button size="iconSm" aria-label="按项目分组" aria-pressed={groupByProject} className="aria-pressed:bg-active" onClick={() => setGroupByProject(value => !value)}>
            <ListFilter aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="新建对话 · Shift+点击沿用当前项目" shortcut="⌘N" side="bottom">
          <Button size="iconSm" aria-label="新建对话" onClick={event => openNew(event.shiftKey)}>
            <SquarePen aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {index.error && <p role="alert" className="px-2 py-1 text-[12px] text-danger">{index.error}</p>}
        {visibleDrafts.length > 0 && <section className="space-y-0.5 border-b border-hairline pb-2" aria-labelledby="unsent-drafts">
          <h2 id="unsent-drafts" className="px-2 py-1 text-[11px] font-medium text-secondary">未发送草稿</h2>
          {visibleDrafts.map(({ draft, title, project }) => {
            const id = `draft:${draft.id}` as const;
            return <div key={id} className="group relative">
              <Button aria-current={activeId === id ? "true" : undefined} title={title} onClick={() => open(id)}
                className="grid h-auto w-full grid-cols-[minmax(0,1fr)] gap-0.5 rounded-md py-1.5 pr-8 pl-2.5 text-left font-normal aria-[current=true]:bg-active">
                <span className="truncate text-[11px] text-secondary">{project}{draft.pending && " · 发送未确认"}</span>
                <span className="truncate text-[12.5px] text-primary">{title}</span>
              </Button>
              {!draft.pending && <Tooltip content="丢弃草稿" side="right">
                <Button size="iconSm" aria-label={`丢弃草稿：${title}`} className={cn(rowActionStyle, "top-1")} onClick={() => onDiscard(draft.id)}>
                  <X aria-hidden="true" />
                </Button>
              </Tooltip>}
            </div>;
          })}
        </section>}
        {groupByProject ? [...groups].map(([project, rows]) => (
          <section key={project} className="space-y-1 pb-2" aria-label={project}>
            <h2 className="truncate px-2 text-[11px] font-medium text-secondary">{rows[0] && index.contexts[rows[0].id]?.projectName}</h2>
            {rows.map(card)}
          </section>
        )) : regular.map(card)}
        {!index.error && empty && <p className="px-2 py-2 text-[12px] text-secondary">{empty}</p>}
      </div>
      <Drawer name="Working" count={working.length} defaultOpen={false}>{working.map(card)}</Drawer>
      <Drawer name="Settled" count={settled.length} alignCount="right" defaultOpen={false}>{settled.map(settledRow)}</Drawer>
    </aside>
  );
}
