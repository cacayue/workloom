import { useState, useEffect, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  GitBranch,
  PanelLeft,
  PanelRight,
  Search,
  SquarePen,
  Users,
} from "lucide-react";
import type { PendingRequest, ThreadToolCall } from "@workloom/contracts";
import { QueueTray, type QueueTrayItem } from "@/features/thread/queue-tray";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DeskInput } from "./desk-input";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReviewApproval } from "./review-composer";
import { ReviewCalls } from "./review-calls";
import { MemberRows, type ReviewMember } from "./review-member";
import { ReviewText, ReviewTranscript } from "./review-transcript";
import { ChangeReview } from "./change-review";
import "./stream-review.css";

type Turn = React.ComponentProps<typeof ChangeReview>["turn"];
interface ProjectData {
  turn: Turn;
  earlier: Turn;
  bulk: Turn;
  members: ReviewMember[];
  calls: ThreadToolCall[];
  approval: PendingRequest;
}
const titles = [
  "连续审阅与文件导航",
  "整理计划与验收索引",
  "更新审阅权限",
  "批量调整文件结构",
  "新对话",
];
function ProjectList({
  states,
  active,
  choose,
  hide,
}: {
  states: string[];
  active: number;
  choose: (id: number) => void;
  hide: () => void;
}) {
  const [query, search] = useState("");
  return (
    <nav
      aria-label="会话列表"
      className="flex h-full w-56 shrink-0 flex-col border-r border-hairline bg-subtle/50"
    >
      <header className="flex h-12 items-center gap-2 border-b border-hairline px-4">
        <svg width="20" height="20" viewBox="0 0 24 20" aria-hidden>
          <path fill="currentColor" d="M0 2h4l4 11L12 2h4L9 19H6z" />
          <path className="fill-signal" d="M12 11l2 4 5-13h4l-7 17h-4l-2-4z" />
        </svg>
        <strong className="mr-auto text-[15px]">Workloom</strong>
        <button aria-label="新建对话" onClick={() => choose(4)}>
          <SquarePen size={16} />
        </button>
        <button aria-label="收起侧栏" onClick={hide}>
          <PanelLeft size={16} />
        </button>
      </header>
      <label className="mx-3 my-4 flex items-center gap-2 rounded-lg border border-hairline bg-surface/70 px-2 py-2 text-secondary">
        <Search size={15} />
        <input
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          placeholder="搜索会话"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="flex-1 overflow-auto px-2">
        <details open>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-2 py-2 text-[13px] font-semibold">
            <ChevronDown size={13} />
            <Folder size={15} />
            MyAgent
          </summary>
          {titles.map(
            (title, i) =>
              (i !== 4 || active === 4) &&
              title.includes(query.trim()) && (
                <button
                  key={title}
                  aria-pressed={active === i}
                  className="mb-1 block w-full rounded-lg px-3 py-2.5 text-left hover:bg-hover aria-pressed:bg-active"
                  onClick={() => choose(i)}
                >
                  <span className="flex items-center gap-2 text-[13px]">
                    <span
                      className={
                        states[i] === "运行"
                          ? "size-1.5 rounded-full bg-sage"
                          : states[i] === "审批"
                            ? "size-1.5 rounded-full bg-amber"
                            : "size-1.5"
                      }
                    />
                    {title}
                  </span>
                  <span className="mt-1 flex items-center gap-1 pl-3.5 text-xs text-secondary">
                    <GitBranch size={11} />
                    m1.10
                    <span className="ml-auto">
                      {states[i] === "审批"
                        ? "待审批"
                        : states[i] === "停止"
                          ? "已停止"
                          : states[i] === "拒绝"
                            ? "已拒绝"
                            : ["刚刚", "5 分钟", "刚刚", "昨天", ""][i]}
                    </span>
                  </span>
                </button>
              ),
          )}
        </details>
        {!titles.some((t) => t.includes(query.trim())) && (
          <p className="p-3 text-xs text-secondary">没有匹配的会话</p>
        )}
      </div>
      <div className="flex items-center gap-2 border-t border-hairline px-4 py-3 text-xs text-secondary">
        <GitBranch size={14} />
        milestone/m1.10
      </div>
    </nav>
  );
}

function Chat({
  active,
  status,
  change,
  id,
  data,
  openNav,
  hiddenNav,
  current,
  earlier,
  openMember,
  openChanges,
}: {
  active: boolean;
  status: string;
  change: (next: string) => void;
  id: number;
  data: ProjectData;
  openNav: () => void;
  hiddenNav: boolean;
  current: ReactNode;
  earlier: ReactNode;
  openMember: (m: ReviewMember, b: HTMLButtonElement) => void;
  openChanges: () => void;
}) {
  const running = status === "运行";
  const [messages, append] = useState<{ text: string; steer: boolean }[]>([]);
  const [queue, replace] = useState<QueueTrayItem[]>(
    id === 1
      ? [
          { id: "q1", prompt: "补一份变更摘要。", sourceKind: "user" },
          {
            id: "q2",
            prompt: "先别合并，把验收结果发给我。",
            sourceKind: "user",
          },
        ]
      : [],
  );
  const [editing, edit] = useState<string>(),
    [paused, pause] = useState(false);
  const [steps, expand] = useState(false);
  const initial = id === 0 || id === 3;
  const members = data.members;
  function restore() {
    edit(undefined);
  }
  function deliver(text: string, steer: boolean) {
    append((prev) => [...prev, { text, steer }]);
    change("运行");
    pause(false);
  }
  function promote(key: string, steer: boolean) {
    const item = queue.find((i) => i.id === key)!;
    replace(queue.filter((q) => q.id !== key));
    deliver(item.prompt, steer);
  }
  function finish(stop: boolean) {
    if (!stop && queue.length && !editing) {
      promote(queue[0]!.id, false);
      return;
    }
    pause(queue.length > 0);
    change(stop ? "停止" : "完成");
  }
  function send(text: string, steer: boolean) {
    if (editing) {
      replace(
        queue.map((i) => (i.id === editing ? { ...i, prompt: text } : i)),
      );
      restore();
      return;
    } else if ((running && !steer) || paused || status === "审批")
      replace([
        ...queue,
        { sourceKind: "user", prompt: text, id: crypto.randomUUID() },
      ]);
    else deliver(text, running && steer);
  }
  const history =
    id === 0 ? (
      <section className="space-y-4 border-b border-hairline pb-6">
        <p className="ml-auto w-fit rounded-2xl bg-subtle px-4 py-3">
          先写一份文件审阅说明。
        </p>
        <ReviewText text="已创建 **docs/review.md**，记录从文件列表进入差异的步骤。" />
        {earlier}
      </section>
    ) : undefined;
  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-hairline px-4 text-[13px]">
        {hiddenNav && (
          <button aria-label="展开侧栏" onClick={openNav}>
            <PanelLeft size={16} />
          </button>
        )}
        <span className="text-secondary">MyAgent</span>
        <ChevronRight size={13} className="shrink-0 text-muted" />
        <strong className="mr-auto truncate">{titles[id]}</strong>
        {id === 0 && (
          <button
            aria-label="打开成员"
            onClick={(e) => openMember(members[1]!, e.currentTarget)}
            className="flex items-center gap-1 text-secondary"
          >
            <Users size={15} />2
          </button>
        )}
        {initial && (
          <button
            aria-label="打开本轮变更"
            className="ml-2"
            onClick={openChanges}
          >
            <PanelRight size={16} />
          </button>
        )}
      </header>
      <ReviewTranscript
        history={history}
        revision={messages.length + ":" + queue.length + ":" + status}
      >
        {id !== 4 && (
          <p className="ml-auto w-fit max-w-[94%] rounded-2xl bg-subtle px-4 py-2.5">
            {
              [
                "支持连续审阅，切换文件时保留阅读位置。",
                "整理本期计划，补齐索引和审阅说明。",
                "检查并更新审阅权限。",
                "整理文件结构，检查重命名和删除记录。",
              ][id]
            }
          </p>
        )}
        {id === 4 && !messages.length && (
          <p className="pt-16 text-center text-secondary">
            在 MyAgent 中开始新对话
          </p>
        )}
        {id === 0 && (
          <>
            <ReviewText text="已修复文件切换的边界问题。**连续审阅**可以逐个浏览改动，返回文件时会恢复之前的阅读位置。" />
            <div>
              <button
                className="flex items-center gap-2 text-xs text-secondary"
                aria-expanded={steps}
                onClick={() => expand(!steps)}
              >
                <ChevronRight size={14} className={steps ? "rotate-90" : ""} />
                <span className={running ? "review-action" : ""}>
                  {running
                    ? "正在核对键盘导航"
                    : status === "停止"
                      ? "已停止"
                      : "已完成"}
                </span>{" "}
                · {data.calls.length} 步 · 1:37
              </button>
              {steps && (
                <div className="mt-2 border-l border-hairline pl-2 text-xs leading-6 text-secondary">
                  <ReviewCalls calls={data.calls} />
                </div>
              )}
            </div>
            <MemberRows members={members} onOpen={openMember} />
          </>
        )}
        {id === 1 && (
          <ReviewText text="已核对四份计划，索引里缺少联合验收入口。我会把它补到对应章节。" />
        )}
        {id === 2 && (
          <p>
            {status === "审批"
              ? "更新配置前需要你确认权限。"
              : "已" +
                (status === "拒绝" ? "拒绝，未更新权限。" : "允许本次操作。")}
          </p>
        )}
        {id === 3 && (
          <ReviewText text="已整理目录和快捷键说明。请优先检查 **重命名和删除**，部分文件没有可用的文本差异。" />
        )}
        {initial && current}
        {messages.map((m, i) => (
          <div
            key={i}
            className="ml-auto w-fit max-w-full whitespace-pre-wrap break-words rounded-2xl bg-subtle px-4 py-2.5"
          >
            {m.steer && <div className="text-xs text-secondary">本轮插话</div>}
            {m.text}
          </div>
        ))}
        {((id !== 0 && id !== 4) || messages.length > 0) &&
          status !== "审批" &&
          status !== "拒绝" && (
            <p
              className={
                running ? "review-action text-xs" : "text-xs text-secondary"
              }
            >
              {running
                ? "正在处理最新指令"
                : status === "停止"
                  ? "已停止"
                  : "已完成"}
            </p>
          )}
        {running && queue.length > 0 && !editing && (
          <button
            className="text-xs text-secondary underline"
            onClick={() => finish(false)}
          >
            模拟本轮完成
          </button>
        )}
        {!!queue.length && (
          <QueueTray
            items={queue}
            queueState={paused ? "paused" : "active"}
            queuePauseReason={paused ? "user_stop" : null}
            canSteer={running && !editing}
            editingInputId={editing}
            onPromoteToSteer={(key) => promote(key, true)}
            onResumeQueue={() => promote(queue[0]!.id, false)}
            onCancel={(key) => {
              if (key === editing) restore();
              replace(queue.filter((i) => i.id !== key));
              if (queue.length === 1) pause(false);
            }}
            onReorder={(key, to) => {
              const next = queue.filter((i) => i.id !== key);
              next.splice(
                to,
                0,
                queue.find((i) => i.id === key)!,
              );
              replace(next);
            }}
            onEdit={edit}
            onCancelEdit={restore}
          />
        )}
      </ReviewTranscript>
      <footer className="mx-auto w-full max-w-[792px] px-4 pb-2 pt-1">
        {status === "审批" && (
          <ReviewApproval
            request={data.approval}
            onAction={(a) => change(a === "批准" ? "运行" : "拒绝")}
          />
        )}
        <DeskInput
          id={id}
          active={active}
          waiting={status === "审批"}
          running={running}
          paused={paused}
          files={data.turn.items.map((f) => f.path)}
          members={id === 0 ? members : []}
          editing={queue.find((item) => item.id === editing)?.prompt}
          history={messages.map((m) => m.text)}
          submit={send}
          stop={() => finish(true)}
          resume={() => promote(queue[0]!.id, false)}
          cancel={restore}
        />
      </footer>
    </>
  );
}
export function ReviewDesk({
  data,
  initial = 0,
}: {
  data: ProjectData;
  initial?: number;
}) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [active, choose] = useState(initial),
    [seen, visit] = useState([initial]);
  const [sidebar, show] = useState(() => window.innerWidth >= 1000);
  const [states, setStates] = useState([
    "运行",
    "运行",
    "审批",
    "完成",
    "完成",
  ]);
  const members = data.members.map((m) =>
    m.running && states[0] !== "运行"
      ? {
          ...m,
          running: false,
          activity: states[0] === "停止" ? "已中断检查" : "已核对快捷键",
        }
      : m,
  );
  useEffect(() => {
    const screen = window.matchMedia("(min-width: 1000px)");
    const sync = () => show(screen.matches);
    screen.addEventListener("change", sync);
    return () => screen.removeEventListener("change", sync);
  }, []);
  function select(id: number) {
    choose(id);
    visit((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (window.innerWidth < 1000) show(false);
  }
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <div className="flex h-dvh overflow-hidden bg-surface text-sm text-primary">
          {sidebar && (
            <div className="max-[999px]:absolute max-[999px]:inset-y-0 max-[999px]:left-0 max-[999px]:z-30 max-[999px]:bg-surface">
              <ProjectList
                states={states}
                active={active}
                choose={select}
                hide={() => show(false)}
              />
            </div>
          )}
          {seen.map((id) => (
            <div
              key={id}
              className="min-w-0 flex-1"
              style={{ display: active === id ? "flex" : "none" }}
            >
              <ChangeReview
                turn={id === 3 ? data.bulk : data.turn}
                history={data.earlier}
                members={id === 0 ? members : []}
                flow={(slots) => (
                  <Chat
                    {...slots}
                    active={active === id}
                    id={id}
                    status={states[id]!}
                    change={(next) =>
                      setStates((prev) =>
                        prev.map((v, i) => (i === id ? next : v)),
                      )
                    }
                    data={{ ...data, members }}
                    hiddenNav={!sidebar}
                    openNav={() => show(true)}
                  />
                )}
                initialOpen={id === 0 || id === 3}
              />
            </div>
          ))}
        </div>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
