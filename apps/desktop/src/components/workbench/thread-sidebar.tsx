import { Collapsible } from "@base-ui/react/collapsible";
import { Input } from "@base-ui/react/input";
import { ChevronRight, Folder, GitBranch, ListFilter, MessageSquare, Search, SquarePen } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import { threadStatus, threadTitle, type ThreadContext, type useThreadIndex } from "@/features/thread/thread-index";
import { cn } from "@/lib/cn";
import { StatusDot } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";

const relativeTime = new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto", style: "narrow" });
function formatTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  if (minutes < 1440) return relativeTime.format(-Math.floor(minutes / 60), "hour");
  return relativeTime.format(-Math.floor(minutes / 1440), "day");
}

function ThreadCard({ thread, context, active, open }: {
  thread: ThreadSummary;
  context: ThreadContext | undefined;
  active: boolean;
  open: (id: string) => void;
}) {
  const title = threadTitle(thread);
  const project = thread.projectId ?? "自由对话";
  const branch = context?.branch ?? thread.worktreeId;
  const providers = context?.providers.join(" · ");
  const status = threadStatus(thread);
  const ProjectIcon = thread.projectId ? Folder : MessageSquare;

  return (
    <Button
      aria-current={active ? "true" : undefined}
      aria-label={`${title} · ${status.label} · ${project}`}
      title={title}
      className="grid h-auto w-full grid-cols-[minmax(0,1fr)] gap-0.5 rounded-md px-2.5 py-1.5 text-left font-normal hover:bg-hover aria-[current=true]:bg-active [&_svg]:size-3"
      onClick={() => open(thread.id)}
    >
      <span className="flex w-full items-center gap-1.5 text-[11px]/4 text-secondary">
        <ProjectIcon className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{project}</span>
        <time dateTime={thread.updatedAt} title={new Date(thread.updatedAt).toLocaleString()} className="shrink-0 font-mono-code text-[10px]">
          {formatTime(thread.updatedAt)}
        </time>
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-[13px]/4 font-medium text-primary">
        {thread.block && <StatusDot tone={status.tone} pulse={status.label === "运行中"} />}
        <span className="truncate">{title}</span>
      </span>
      <span className="flex min-w-0 items-center justify-between gap-1.5 font-mono-code text-[11px]/4 text-secondary">
        <span className="flex min-w-0 items-center gap-1" title={branch ?? undefined}>
          {branch && <GitBranch className="shrink-0" aria-hidden="true" />}
          <span className="truncate">{context?.branch ?? (thread.worktreeId ? `槽位 ${thread.worktreeId}` : thread.projectId ? "分支未知" : "无分支")}</span>
        </span>
        <span className="max-w-[50%] truncate rounded-sm bg-canvas px-1" title={providers || undefined}>
          {providers || (context ? "未绑定" : "Provider 未知")}
        </span>
      </span>
    </Button>
  );
}

function Drawer({ name, count, defaultOpen, children }: {
  name: string;
  count: number;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className="shrink-0 border-t border-hairline">
      <Collapsible.Trigger className="group flex h-8 w-full items-center gap-1.5 px-3 text-[11px] font-medium text-secondary hover:bg-hover">
        {name} <span className="font-mono-code">{count}</span>
        <ChevronRight className="ml-auto size-3 group-data-[panel-open]:rotate-90" aria-hidden="true" />
      </Collapsible.Trigger>
      <Collapsible.Panel className="max-h-[22dvh] space-y-1 overflow-y-auto px-2 pb-2 empty:hidden">
        {children}
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

export function ThreadSidebar({ index, activeId, open, create, expanded }: {
  index: ReturnType<typeof useThreadIndex>;
  activeId: string | null;
  open: (id: string) => void;
  create: () => void;
  expanded: boolean;
}) {
  const [search, setSearch] = useState("");
  const [groupByProject, setGroupByProject] = useState(false);
  const query = search.trim().toLowerCase();
  const regular: ThreadSummary[] = [];
  const working: ThreadSummary[] = [];
  const settled: ThreadSummary[] = [];
  for (const row of index.rows) {
    const context = index.contexts[row.id];
    const matches = [threadTitle(row), row.projectId ?? "自由对话", row.worktreeId, context?.branch, ...context?.providers ?? []]
      .some(value => value?.toLowerCase().includes(query));
    if (!matches) continue;
    if (row.block) working.push(row);
    else if (row.status === "archived") settled.push(row);
    else regular.push(row);
  }

  function card(thread: ThreadSummary) {
    return <ThreadCard key={thread.id} thread={thread} context={index.contexts[thread.id]} active={thread.id === activeId} open={open} />;
  }

  const groups = new Map<string, ThreadSummary[]>();
  if (groupByProject) {
    for (const row of regular) {
      const project = row.projectId ?? "自由对话";
      const group = groups.get(project);
      if (group) group.push(row);
      else groups.set(project, [row]);
    }
  }
  const noMatches = !!query && regular.length + working.length + settled.length === 0;
  const empty = index.loading ? "正在读取对话…" : noMatches ? "无匹配对话" : index.rows.length === 0 ? "暂无对话" : null;

  return (
    <aside
      id="thread-sidebar"
      aria-label="对话列表"
      inert={!expanded}
      className={cn("w-[224px] shrink-0 flex-col border-r border-hairline bg-surface max-md:absolute max-md:top-10 max-md:bottom-0 max-md:left-11 max-md:z-20", expanded ? "flex" : "hidden")}
    >
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline px-2.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-1.5 size-3.5 -translate-y-1/2 text-secondary" aria-hidden="true" />
          <Input type="search" aria-label="搜索对话" placeholder="搜索对话" value={search}
            onValueChange={setSearch}
            onKeyDown={event => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              if (search) setSearch("");
              else event.currentTarget.blur();
            }}
            className="h-7 w-full rounded-sm bg-transparent pr-1.5 pl-6 text-[12px] placeholder:text-secondary"
          />
        </div>
        <Tooltip content={groupByProject ? "按时间平铺" : "按项目分组"} side="bottom">
          <Button size="iconSm" aria-label="按项目分组" aria-pressed={groupByProject} className="aria-pressed:bg-active" onClick={() => setGroupByProject(value => !value)}>
            <ListFilter aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="新建对话" shortcut="⌘N" side="bottom">
          <Button size="iconSm" aria-label="新建对话" disabled={index.creating} onClick={create}>
            <SquarePen aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {index.error && <p role="alert" className="px-2 py-1 text-[12px] text-danger">{index.error}</p>}
        {groupByProject ? [...groups].map(([project, rows]) => (
          <section key={project} className="space-y-1 pb-2" aria-label={project}>
            <h2 className="truncate px-2 text-[11px] font-medium text-secondary">{project}</h2>
            {rows.map(card)}
          </section>
        )) : regular.map(card)}
        {!index.error && empty && <p className="px-2 py-2 text-[12px] text-secondary">{empty}</p>}
      </div>
      <Drawer name="Working" count={working.length} defaultOpen>{working.map(card)}</Drawer>
      <Drawer name="Settled" count={settled.length} defaultOpen={false}>{settled.map(card)}</Drawer>
    </aside>
  );
}
