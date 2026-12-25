import { ReviewMemberPane, type ReviewMember } from "./review-member";
import { useState, useRef, useLayoutEffect, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Maximize2,
  Minimize2,
  X,
  Files,
  Search,
  Folder,
  GitBranch,
  ArrowUpRight,
  PanelLeft,
  WrapText,
  FileDiff,
} from "lucide-react";
import type { RunDiffSummary } from "@workloom/contracts";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { ReviewFile } from "./review-file";
import { ChangeBody } from "./change-body";
import { cn } from "@/lib/cn";

export interface Change {
  path: string;
  oldPath?: string;
  rows: readonly (readonly [string | null, string | null])[];
  kind?: string;
}
interface Scope {
  id: string;
  items: Change[];
  summary: RunDiffSummary;
}
function Tool({
  label,
  children,
  click,
  active,
  disabled,
}: {
  label: string;
  children: ReactNode;
  click: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={click}
      className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-xs text-secondary hover:bg-hover hover:text-primary disabled:opacity-30 aria-pressed:bg-active aria-pressed:text-primary [&_svg]:size-4"
    >
      {children}
    </button>
  );
}
function FileList({
  scope,
  selected,
  choose,
  compact = false,
}: {
  scope: Scope;
  selected: string;
  choose: (p: string) => void;
  compact?: boolean;
}) {
  const [tree, group] = useState(false),
    [all, more] = useState(false),
    [query, filter] = useState("");
  const files = scope.summary.files;
  const matches = files.filter((f) =>
    f.path.toLowerCase().includes(query.toLowerCase()),
  );
  const rows = compact && !all ? matches.slice(0, 5) : matches;
  const folders = new Map<string, typeof rows>();
  for (const file of rows) {
    const dir = file.path.slice(0, file.path.lastIndexOf("/"));
    const groupRows = folders.get(dir) ?? [];
    groupRows.push(file);
    folders.set(dir, groupRows);
  }
  function row(f: (typeof files)[number]) {
    return (
      <button
        key={f.path}
        className={cn(
          "block w-full rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover aria-pressed:bg-active",
          compact &&
            "[&>span>span:nth-child(2)]:flex [&>span>span:nth-child(2)]:items-baseline [&>span>span:nth-child(2)]:gap-2",
        )}
        aria-pressed={selected === f.path}
        onClick={() => choose(f.path)}
      >
        <ReviewFile file={f} />
      </button>
    );
  }
  return (
    <div className="p-1.5">
      {(!compact || files.length > 5) && (
        <div className="mb-1 flex items-center gap-1 px-1">
          <Search size={14} className="shrink-0 text-secondary" />
          <input
            className="min-w-0 flex-1 bg-transparent py-1 text-xs"
            placeholder="搜索文件"
            aria-label="搜索文件"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          <Tool label="目录树" active={tree} click={() => group(!tree)}>
            <Folder />
          </Tool>
        </div>
      )}
      {!matches.length && (
        <p className="p-3 text-xs text-secondary">没有匹配的文件</p>
      )}
      {tree
        ? Array.from(folders).map(([dir, items]) => (
            <details key={dir} open>
              <summary className="cursor-pointer p-1 text-xs text-secondary">
                {dir}
              </summary>
              <div className="pl-2">{items.map(row)}</div>
            </details>
          ))
        : rows.map(row)}
      {compact && matches.length > 5 && (
        <button
          className="w-full py-2 text-xs text-secondary"
          onClick={() => more(!all)}
        >
          {all ? "收起" : "展开其余 " + (matches.length - 5) + " 个文件"}
        </button>
      )}
    </div>
  );
}
export function TurnStats({ total }: { total: RunDiffSummary["total"] }) {
  return (
    <span className="inline-flex items-baseline gap-2 whitespace-nowrap text-xs tabular-nums text-secondary">
      {total.fileCount} 个文件
      {total.additions !== undefined && (
        <span className="font-mono text-sage">+{total.additions}</span>
      )}
      {total.deletions !== undefined && (
        <span className="font-mono text-danger">−{total.deletions}</span>
      )}
    </span>
  );
}
function ReviewCard({
  initiallyCollapsed = false,
  turn,
  selected,
  reveal,
}: {
  initiallyCollapsed?: boolean;
  turn: Scope;
  selected: string;
  reveal: (path?: string) => void;
}) {
  const [collapsed, collapse] = useState(initiallyCollapsed);
  return (
    <section className="overflow-hidden rounded-xl border border-hairline shadow-sm">
      <header className="flex flex-wrap items-center gap-2 bg-subtle px-3 py-2">
        <button
          className="flex items-center gap-1 font-semibold"
          aria-expanded={!collapsed}
          onClick={() => collapse(!collapsed)}
        >
          <ChevronDown size={15} className={collapsed ? "-rotate-90" : ""} />
          本轮变更
        </button>
        <TurnStats total={turn.summary.total} />
        <button
          onClick={() => reveal()}
          className="ml-auto flex items-center gap-1 rounded-md border border-hairline bg-surface px-2 py-1 text-xs hover:bg-hover"
        >
          审阅变更 <ArrowUpRight size={14} />
        </button>
      </header>
      <div hidden={collapsed}>
        <FileList compact scope={turn} selected={selected} choose={reveal} />
      </div>
    </section>
  );
}
interface FlowSlots {
  current: ReactNode;
  earlier: ReactNode;
  openMember: (member: ReviewMember, button: HTMLButtonElement) => void;
  openChanges: () => void;
}
export function ChangeReview({
  turn,
  history,
  flow,
  initialOpen = true,
  members = [],
  focus = false,
  progress,
}: {
  turn: Scope;
  history?: Scope;
  initialOpen?: boolean;
  flow?: (slots: FlowSlots) => ReactNode;
  members?: readonly ReviewMember[];
  focus?: boolean;
  progress?: ReactNode;
}) {
  const host = useRef<HTMLElement>(null);
  const [memberId, chooseMember] = useState<string>();
  const [report, showReport] = useState(false);
  const [opened, keep] = useState<string[]>([]);
  const [reports, storeReport] = useState<string[]>([]);
  const reportButton = useRef<HTMLButtonElement | null>(null);
  function openMember(member: ReviewMember, button: HTMLButtonElement) {
    trigger.current = button;
    const id = member.childThreadId;
    keep((prev) => (prev.includes(id) ? prev : [...prev, id]));
    chooseMember(id);
    showReport(false);
    show(true);
    find(false);
  }
  const [full, maximize] = useState(focus),
    [open, show] = useState(
      initialOpen && (!flow || window.innerWidth >= 1100),
    ),
    [width, resize] = useState(440);
  const [active, showTurn] = useState(turn.id),
    [paths, remember] = useState<Record<string, string>>({});
  const [split, compare] = useState(true),
    [all, continuous] = useState(false),
    [wrap, toggle] = useState(true),
    [preview, render] = useState(false),
    [rail, sidebar] = useState(true),
    [search, find] = useState(false),
    [viewport, measure] = useState(window.innerWidth);
  const scope = history?.id === active ? history : turn,
    path = paths[scope.id] ?? scope.items[0]!.path,
    files = scope.summary.files;
  const index = files.findIndex((f) => f.path === path),
    file = scope.items[index]!;
  const area = useRef<HTMLDivElement>(null),
    positions = useRef(new Map<string, number>()),
    trigger = useRef<HTMLElement | null>(null);
  const mobile = !full && viewport < 760,
    wide = (full || mobile ? viewport : Math.min(width, viewport - 330)) >= 560;
  const showTree = wide && rail && (full ? viewport >= 840 : true);
  const canSplit =
    wide && (full ? viewport : width) - (showTree ? 224 : 0) >= 540;
  const key = scope.id + ":" + (all ? "*" : path);
  useLayoutEffect(() => {
    const node = host.current!;
    const observer = new ResizeObserver(() => {
      if (node.clientWidth) measure(node.clientWidth);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = area.current!;
    el.scrollTop = positions.current.get(key) ?? 0;
  }, [key]);
  function select(p: string, which = scope.id) {
    remember((prev) => ({ ...prev, [which]: p }));
    showTurn(which);
    find(false);
    if (all)
      requestAnimationFrame(() =>
        document
          .getElementById("review-" + p)
          ?.scrollIntoView({ block: "start" }),
      );
  }
  function reveal(source: Scope, p?: string) {
    chooseMember(undefined);
    showReport(false);
    trigger.current = document.activeElement as HTMLElement;
    show(true);
    select(p ?? paths[source.id] ?? source.items[0]!.path, source.id);
  }
  function close() {
    if (report) {
      showReport(false);
      requestAnimationFrame(() => reportButton.current?.focus());
      return;
    }
    if (full) {
      maximize(false);
      return;
    }
    show(false);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  useLayoutEffect(() => {
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        host.current?.clientWidth &&
        !document.querySelector('[role="dialog"],[role="listbox"]')
      ) {
        if (search) find(false);
        else if (open) close();
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });

  return (
    <main
      ref={host}
      className={cn(
        "flex min-w-0 flex-1 overflow-hidden bg-surface text-sm text-primary",
        full ? "fixed inset-0 z-20" : "h-dvh",
      )}
    >
      <section
        className="min-w-0 flex-1 flex-col"
        style={{ display: full || (mobile && open) ? "none" : "flex" }}
      >
        {flow ? (
          <FlowContent
            render={flow}
            slots={{
              openMember,
              openChanges: () => reveal(turn),
              current: (
                <ReviewCard
                  turn={turn}
                  selected={open && !memberId && active === turn.id ? path : ""}
                  reveal={(p) => reveal(turn, p)}
                />
              ),
              earlier: history && (
                <ReviewCard
                  turn={history}
                  initiallyCollapsed
                  selected={
                    open && !memberId && active === history.id ? path : ""
                  }
                  reveal={(p) => reveal(history, p)}
                />
              ),
            }}
          />
        ) : (
          <>
            <header className="flex h-12 shrink-0 items-center gap-2 border-b border-hairline px-5 text-xs text-secondary">
              <GitBranch size={15} /> MyAgent <ChevronRight size={13} />
              <b className="truncate text-sm text-primary">优化文件审阅导航</b>
            </header>
            <article className="min-h-0 flex-1 overflow-auto">
              <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
                {history && (
                  <section className="space-y-3 border-b border-hairline pb-5">
                    <p className="ml-auto w-fit rounded-2xl bg-subtle px-4 py-3">
                      先写一份文件审阅说明。
                    </p>
                    <p className="text-base leading-7">
                      已创建 <code>docs/review.md</code>
                      ，说明如何从列表选择文件。
                    </p>
                    <ReviewCard
                      turn={history}
                      selected={open && active === history.id ? path : ""}
                      reveal={(p) => reveal(history, p)}
                    />
                  </section>
                )}
                <p className="ml-auto w-fit rounded-2xl bg-subtle px-4 py-3">
                  支持连续审阅，切换文件时保留阅读位置。
                </p>
                {progress ?? (
                  <p className="text-xs text-secondary">
                    已完成　1 分 37 秒 · 11 步
                  </p>
                )}
                <p className="text-base leading-7">
                  {progress
                    ? "我在逐项更新导航、说明和图标。可以先审阅已有变更。"
                    : "已修复文件切换的边界问题。现在可以向前或向后浏览，切换文件后也能回到原来的位置。"}
                </p>
                <ReviewCard
                  turn={turn}
                  selected={open && active === turn.id ? path : ""}
                  reveal={(p) => reveal(turn, p)}
                />
              </div>
            </article>
            <footer className="mx-auto w-full max-w-3xl p-5">
              <div className="rounded-2xl border border-hairline bg-subtle/40 p-3">
                <textarea
                  aria-label="消息草稿"
                  className="w-full resize-none bg-transparent"
                  placeholder="继续对话…"
                />
                <div className="flex items-center justify-between text-xs text-secondary">
                  <span className="flex items-center gap-2">
                    <GitBranch size={14} />
                    milestone/m1.10
                  </span>
                  GPT-6.3-Astra
                </div>
              </div>
            </footer>
          </>
        )}
      </section>
      <aside
        aria-label={memberId ? "成员对话" : "变更审阅"}
        className="relative min-w-0 shrink-0 flex-col border-l border-hairline"
        style={{
          display: open ? "flex" : "none",
          width: full || mobile ? "100%" : Math.min(width, viewport - 330),
        }}
      >
        {!full && !mobile && (
          <button
            aria-label="调整审阅宽度"
            className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none"
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(
                  Math.max(
                    320,
                    Math.min(
                      680,
                      viewport - 330,
                      host.current!.getBoundingClientRect().right - e.clientX,
                    ),
                  ),
                );
            }}
          />
        )}
        <header className="flex h-12 shrink-0 items-center gap-1 border-b border-hairline px-2">
          {opened.length && !full ? (
            <div className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap text-[13px]">
              <button
                aria-pressed={!memberId}
                className="border-b-2 border-transparent px-2 py-3 text-secondary aria-pressed:border-primary aria-pressed:text-primary"
                onClick={() => {
                  chooseMember(undefined);
                  showReport(false);
                }}
              >
                本轮变更
              </button>
              {members
                .filter((m) => opened.includes(m.childThreadId))
                .map((m) => (
                  <button
                    key={m.childThreadId}
                    aria-pressed={memberId === m.childThreadId && !report}
                    className="border-b-2 border-transparent px-2 py-3 text-secondary aria-pressed:border-primary aria-pressed:text-primary"
                    onClick={() => {
                      chooseMember(m.childThreadId);
                      showReport(false);
                      find(false);
                    }}
                  >
                    {m.title}
                  </button>
                ))}
              {report && (
                <button
                  className="border-b-2 border-primary px-2 py-3"
                  onClick={() => close()}
                >
                  报告 ×
                </button>
              )}
            </div>
          ) : (
            <>
              {" "}
              <h2 className="mx-2 font-semibold">本轮变更</h2>
              <TurnStats total={scope.summary.total} />
            </>
          )}
          <span className="flex-1" />
          {!mobile && !memberId && (
            <Tool
              label={full ? "退出专注" : "专注审阅"}
              click={() => maximize(!full)}
            >
              {full ? <Minimize2 /> : <Maximize2 />}
            </Tool>
          )}
          <Tool
            label={memberId ? "关闭成员" : "关闭审阅"}
            click={() => {
              maximize(false);
              showReport(false);
              show(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          >
            <X />
          </Tool>
        </header>
        {members
          .filter((m) => opened.includes(m.childThreadId))
          .map((m) => (
            <ReviewMemberPane
              key={m.childThreadId}
              member={m}
              active={memberId === m.childThreadId}
              report={report}
              hasReport={reports.includes(m.childThreadId)}
              onReport={(button) => {
                reportButton.current = button;
                storeReport((prev) =>
                  prev.includes(m.childThreadId)
                    ? prev
                    : [...prev, m.childThreadId],
                );
                showReport(true);
              }}
            />
          ))}
        <div
          style={{ display: memberId ? "none" : "flex" }}
          className="min-h-0 flex-1 flex-col"
        >
          {!!opened.length && !full && (
            <div className="border-b border-hairline px-3 py-1">
              <TurnStats total={scope.summary.total} />
            </div>
          )}
          <div className="flex min-h-0 flex-1">
            {showTree && (
              <nav className="w-56 shrink-0 overflow-auto border-r border-hairline">
                <FileList
                  key={scope.id}
                  scope={scope}
                  selected={path}
                  choose={select}
                />
              </nav>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex flex-wrap items-center gap-1 border-b border-hairline p-2">
                {wide && (
                  <Tool
                    label="文件栏"
                    active={showTree}
                    click={() => sidebar(!rail)}
                  >
                    <PanelLeft />
                  </Tool>
                )}
                {showTree ? (
                  <span className="min-w-0 flex-1 truncate px-2 font-mono text-xs">
                    {path}
                  </span>
                ) : (
                  <SettingsSelect
                    aria-label="定位文件"
                    className="h-11 min-w-36 flex-1 [&_span[data-i18n-preserve]]:w-full"
                    options={files.map((f) => ({
                      value: f.path,
                      textValue: f.path,
                      preserveI18n: true,
                      label: <ReviewFile file={f} />,
                    }))}
                    value={path}
                    onValueChange={(p) => select(p)}
                  />
                )}
                {!showTree && (
                  <Tool
                    label="搜索文件"
                    active={search}
                    click={() => find(!search)}
                  >
                    <Search />
                  </Tool>
                )}
                <div className="flex items-center">
                  <Tool
                    label="上一文件"
                    disabled={!index}
                    click={() => select(files[index - 1]!.path)}
                  >
                    <ChevronLeft />
                  </Tool>
                  <span className="text-xs tabular-nums">
                    {index + 1} / {files.length}
                  </span>
                  <Tool
                    label="下一文件"
                    disabled={index === files.length - 1}
                    click={() => select(files[index + 1]!.path)}
                  >
                    <ChevronRight />
                  </Tool>
                </div>
              </div>
              {search && !showTree && (
                <div className="max-h-[40vh] overflow-auto border-b border-hairline">
                  <FileList scope={scope} selected={path} choose={select} />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1 border-b border-hairline px-2 py-1.5">
                <Tool
                  label="连续审阅"
                  active={all}
                  click={() => {
                    continuous(!all);
                    if (!all)
                      requestAnimationFrame(() =>
                        document
                          .getElementById("review-" + path)
                          ?.scrollIntoView({ block: "start" }),
                      );
                  }}
                >
                  <Files />
                  连续审阅
                </Tool>
                {canSplit && (
                  <Tool
                    label="并排对比"
                    active={split}
                    click={() => compare(!split)}
                  >
                    <FileDiff />
                    并排
                  </Tool>
                )}
                <Tool
                  label="自动换行"
                  active={wrap}
                  click={() => toggle(!wrap)}
                >
                  <WrapText />
                  自动换行
                </Tool>
                {(all || path.endsWith(".md")) && (
                  <Tool
                    label="预览文档"
                    active={preview}
                    click={() => render(!preview)}
                  >
                    文档预览
                  </Tool>
                )}
              </div>
              <div
                ref={area}
                onScroll={(e) =>
                  positions.current.set(key, e.currentTarget.scrollTop)
                }
                className="@container min-h-0 flex-1 overflow-auto"
              >
                {(all ? scope.items : [file]).map((f) => (
                  <section
                    id={"review-" + f.path}
                    key={scope.id + ":" + f.path}
                    className="border-b border-hairline"
                  >
                    {(all ||
                      (canSplit &&
                        split &&
                        f.rows.length > 0 &&
                        !(preview && f.path.endsWith(".md")))) && (
                      <div className="sticky top-0 z-10 flex items-center border-b border-hairline bg-surface px-3 py-2 text-xs text-secondary">
                        {all ? (
                          <b>{f.path}</b>
                        ) : (
                          <>
                            <span className="w-1/2">修改前</span>
                            <span>修改后</span>
                          </>
                        )}
                      </div>
                    )}
                    <ChangeBody
                      file={f}
                      split={canSplit && split}
                      wrap={wrap}
                      preview={preview}
                    />
                  </section>
                ))}
              </div>
            </div>
          </div>
        </div>{" "}
      </aside>
    </main>
  );
}
function FlowContent({
  render,
  slots,
}: {
  render: (slots: FlowSlots) => ReactNode;
  slots: FlowSlots;
}) {
  return render(slots);
}
