import type { Meta, StoryObj } from "@storybook/react-vite";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { ListFilter, Pin, Search, SquarePen } from "lucide-react";
import { threadIndexStreamEventSchema, type ThreadSummary } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { row } from "@/stories/workbench/story-data";
import { ActivityHeading, ActivityRow } from "./sidebar-activity";
import { useActivityOrder } from "./use-activity-order";
import { ProjectTreeGroup, ProjectConversation } from "./sidebar-project-tree";
import { InspectThread } from "./paper-scale";
import { sidebarActivity, sidebarStatus } from "./sidebar-status";

const stages = ["排队", "运行", "两条请求", "剩一条", "暂停", "成员接续", "完成", "失败"] as const;
const queued = { runId: "first", status: "queued" } as const;
function snapshot(stage: typeof stages[number], now: number) {
  const first: ThreadSummary = { ...row, title: "优化项目线程展示与交互，保留长标题和快捷操作",
    updatedAt: new Date(now).toISOString(), activeRun: stage === "排队" || stage === "暂停" ? queued :
      ["成员接续", "完成", "失败"].includes(stage) ? null : { runId: "first", status: "running" },
    pendingRequestCount: stage === "两条请求" ? 2 : stage === "剩一条" ? 1 : 0,
    activeDelegationCount: stage === "成员接续" ? 2 : 0,
    queueState: stage === "暂停" ? "paused" : "active", queuePauseReason: stage === "暂停" ? "user_stop" : null };
  const threads = [first, { ...row, id: "check", projectId: "mom", worktreeId: null, title: "检查工作树变更", activeRun: { ...queued, runId: "second" },
    updatedAt: new Date(now - 120000).toISOString() },
    { ...row, id: "review", projectId: "mom", worktreeId: null, title: "复核交付结果", activeDelegationCount: 2, updatedAt: new Date(now - 300000).toISOString() }];
  const event = threadIndexStreamEventSchema.parse({ type: "threads.snapshot", threads });
  if (event.type !== "threads.snapshot") throw new Error("Expected snapshot");
  return event.threads;
}

function Preview({ projectsOnly = false }: { projectsOnly?: boolean }) {
  const { t } = useTranslation("workbench");
  const [now] = useState(Date.now);
  const [width, resize] = useState(240);
  const [stage, change] = useState<typeof stages[number]>("运行");
  const [selected, select] = useState(projectsOnly ? "design" : row.id);
  const [reverse, reorder] = useState(false);
  const [pins, pin] = useState<string[]>([]);
  const threads = snapshot(stage, now);
  const order = useActivityOrder(reverse ? [...threads].reverse() : threads);
  const [search, setSearch] = useState("");
  const [runningOnly, filter] = useState(false);
  const query = search.trim().toLowerCase();
  const matches = (value: string) => value.toLowerCase().includes(query);
  const visible = order.flatMap(id => threads.filter(thread => thread.id === id &&
    (matches(thread.title) || matches(id === row.id ? "MyAgent" : "MOM"))));
  const [first] = threads;
  const [seen, visit] = useState(false);
  function open(id: string) {
    select(id);
    create("");
    if (first && first.id === id && !sidebarActivity(first)) visit(true);
  }
  const [expanded, expand] = useState(["agent", "forge"]);
  const [read, markRead] = useState<string[]>([]);
  const [draft, create] = useState("");
  const returned = first && !projectsOnly && !sidebarActivity(first) ? [first] : [];
  const pinned = returned.filter(item => !runningOnly && pins.includes(item.id) && (matches(item.title) || matches("MyAgent")));
  function history(id: string, title: string, minutes: number, projectId: string | null) {
    const event = threadIndexStreamEventSchema.parse({ type: "thread.upserted", thread: {
      ...row, id, title, projectId, worktreeId: null, updatedAt: new Date(now - minutes * 60000).toISOString(),
    } });
    if (event.type !== "thread.upserted") throw new Error("Expected thread");
    return event.thread;
  }
  const groups = [
    { id: "agent", name: "MyAgent", items: [...returned.filter(item => !pins.includes(item.id)),
      history("design", "基于UI/UX最佳实践优化展示", 0, row.projectId),
      history("milestone", "查看 M1.11 里程碑进度", 3, row.projectId)] },
    { id: "mom", name: "MOM", items: [] },
    { id: "forge", name: "LearnForge", items: [
      history("notes", "整理阅读笔记与双向链接", 25, "forge"),
      history("pdf", "修复 PDF 目录定位", 65, "forge")] },
    { id: "long", name: "66Cafe · Manufacturing Operations", items: [history("orders", "核对订单", 130, "long")] },
    { id: "none", name: t("noProject"), items: [history("other", "临时记录", 40, null)] },
  ];
  const displayed = runningOnly ? [] : groups.flatMap(group => {
    if (matches(group.name)) return [group];
    const items = group.items.filter(item => matches(item.title));
    return items.length ? [{ ...group, items }] : [];
  });
  const settled = history("closed", "整理上周发布记录", 1440, row.projectId);
  function result(id: string) {
    if (id === first?.id) return seen ? "idle" : stage === "失败" ? "failed" : "unread";
    if (read.includes(id)) return "idle";
    return id === "milestone" ? "unread" : id === "pdf" ? "failed" : "idle";
  }
  function conversation(item: ThreadSummary) {
    return <ProjectConversation key={item.id} thread={item} active={selected === item.id} state={result(item.id)}
      onOpen={id => { open(id); create(""); markRead([...read, id]); }}/>;
  }
  return <main className="min-h-screen bg-canvas p-4 text-primary">
    <div className="mx-auto mb-6 flex max-w-2xl flex-wrap justify-center gap-1">
      {[200, 240, 320].map(size => <Button key={size} aria-pressed={width === size}
        variant={width === size ? "secondary" : "ghost"} onClick={() => resize(size)}>{size}px</Button>)}
      {!projectsOnly && <><Button variant="ghost" aria-pressed={reverse} onClick={() => reorder(!reverse)}>反转快照</Button>
      <div className="flex w-full flex-wrap justify-center gap-1">{stages.map(value =>
        <Button key={value} variant={value === stage ? "secondary" : "ghost"} aria-pressed={stage === value}
          onClick={() => { change(value); visit(false); }}>{value}</Button>)}</div></>}
    </div>
    <aside style={{ width }} className="mx-auto max-w-full rounded-xl bg-subtle px-2 py-4">
      <div className="mb-3 flex items-center gap-1 border-b border-current/15 pb-2 pl-2 text-ui text-secondary">
        <Search size={15} className="shrink-0"/>
        <input type="search" className="min-w-0 flex-1 rounded px-1 py-1" aria-label={t("search")} placeholder={t("search")}
          value={search} onChange={event => setSearch(event.target.value)}/>
        {!projectsOnly && <Button size="iconSm" variant={runningOnly ? "secondary" : "ghost"} aria-pressed={runningOnly}
          title={t("runningOnly")} aria-label={t("runningOnly")} onClick={() => filter(!runningOnly)}><ListFilter/></Button>}
        <Button size="iconSm" aria-label={t("newThread")} title={t("newThread")} onClick={() => create(t("noProject"))}><SquarePen/></Button>
      </div>
      {!projectsOnly && (visible.length > 0 || pinned.length > 0) && <>{visible.length > 0 && <ActivityHeading visible={visible}/>}
      {visible.map(thread => <ActivityRow key={thread.id} thread={thread} active={selected === thread.id}
        onOpen={open} projectLabel={thread.id === row.id ? "MyAgent" : "MOM · Manufacturing Operations Management"}
        actions={<><InspectThread row={{ thread, state: sidebarStatus(thread, undefined), branch: null, model: null, path: null, completed: false }}
          projectLabel={thread.id === row.id ? "MyAgent" : "MOM"} projectName={thread.id === row.id ? "MyAgent" : "MOM"}/>
          <Button size="iconSm" aria-label={t(pins.includes(thread.id) ? "unpin" : "pin")} aria-pressed={pins.includes(thread.id)}
            onClick={() => pin(pins.includes(thread.id) ? pins.filter(id => id !== thread.id) : [...pins, thread.id])}><Pin /></Button></>}/>)}
      {pinned.length > 0 && <><Pin size={14} className="my-2 ml-2"/>{pinned.map(conversation)}</>}
      <div className="my-3 border-t border-current/15"/></>}
      {!displayed.length && (projectsOnly || !visible.length) && !pinned.length && <p className="p-2 text-ui text-secondary">{t("noThreads")}</p>}
      {displayed.map(group => {
        const alert = group.items.some(item => result(item.id) === "failed");
        const unread = group.items.some(item => result(item.id) === "unread");
        return <ProjectTreeGroup key={group.id} name={group.name} count={group.items.length} unassigned={group.id === "none"}
          open={query ? !expanded.includes("search-" + group.id) : expanded.includes(group.id)} onNew={() => create(group.name)}
          signal={(alert || unread) && <span className={alert ? "text-danger" : "text-sage"}><span aria-hidden>●</span><span className="sr-only">{t(alert ? "unreadFailed" : "unread")}</span></span>}
          onToggle={() => {
            const key = query ? "search-" + group.id : group.id;
            expand(expanded.includes(key) ? expanded.filter(id => id !== key) : [...expanded, key]);
          }}>
          {group.items.map(conversation)}
        </ProjectTreeGroup>;
      })}
      {!projectsOnly && !runningOnly && !query && <details className="mt-3 border-t border-current/15 pt-2">
        <summary className="cursor-pointer px-2 py-1 text-xs text-secondary">{t("settled")}　1</summary>
        {conversation(settled)}
      </details>}
    </aside>
    <output className="mt-3 block text-center text-ui">{draft && t("newInProject", { project: draft })}</output>
  </main>;
}

export default { title: "Design-Only/Sidebar Activity", component: Preview, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Preview>;
export const Stable: StoryObj<typeof Preview> = {};
export const Projects: StoryObj<typeof Preview> = { args: { projectsOnly: true } };
