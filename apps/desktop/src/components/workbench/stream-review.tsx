import { LiveTask, UserProgress } from "@/features/thread/latest-process";
import { Collapsible } from "@base-ui/react/collapsible";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { TurnStats } from "./change-review";
import { ReviewText, ReviewTranscript } from "./review-transcript";
import { ReviewApproval, ReviewComposer } from "./review-composer";
import {
  ReviewMemberPane,
  MemberRows,
  type ReviewMember,
} from "./review-member";
import { ReviewCalls } from "./review-calls";

import { useRef, useState, useLayoutEffect } from "react";
import type { LivePlan, PendingRequest, ThreadToolCall } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { TurnDiffTreeCard } from "@/features/thread/turn-diff-tree-card";
import { Inspector, type ReviewScope } from "./stream-review-inspector";
export type { ReviewScope } from "./stream-review-inspector";
export type Phase =
  | "连接中断"
  | "执行失败"
  | "运行中"
  | "等待审批"
  | "等待输入"
  | "并行委派"
  | "已完成"
  | "已停止";
type ActiveTab = number | { thread: string; report: boolean };
interface Props {
  plan?: LivePlan;
  concise?: boolean;
  members: readonly ReviewMember[];
  approval: PendingRequest;

  history?: React.ReactNode;
  prompt: string;
  first: string;
  last: string;
  answered: boolean;
  calls: readonly ThreadToolCall[];
  turn: ReviewScope;
  phase: Phase;
  elapsed: string;
  onAction: (action: string) => void;
  open?: boolean;
}
export function StreamReview({
  members,
  approval,
  history,
  prompt,
  first,
  last,
  answered,
  calls,
  turn: main,
  phase,
  elapsed,
  onAction,
  plan,
  concise = false,
  open = false,
}: Props) {
  const [openedMembers, remember] = useState<string[]>([]);
  const [reports, openReport] = useState<string[]>([]);

  const reportTrigger = useRef(new Map<string, HTMLButtonElement>());
  function selectMember(member: ReviewMember, report = false) {
    remember((prev) =>
      prev.includes(member.childThreadId)
        ? prev
        : [...prev, member.childThreadId],
    );
    if (report)
      openReport((prev) =>
        prev.includes(member.childThreadId)
          ? prev
          : [...prev, member.childThreadId],
      );
    activate({ thread: member.childThreadId, report });
    show(true);
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }

  const [visible, show] = useState(open),
    [tab, activate] = useState<ActiveTab>(0),
    [width, resize] = useState(400),
    [expanded, expand] = useState(false);
  const [currentPath, locate] = useState(main.summary.files[0]!.path);
  const trigger = useRef<HTMLButtonElement | null>(null),
    heading = useRef<HTMLHeadingElement>(null),
    panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (visible)
      panel.current
        ?.querySelector('button[aria-pressed="true"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [visible, tab]);
  const [wide, measure] = useState(false);
  useLayoutEffect(() => {
    const node = panel.current!;
    const observer = new ResizeObserver(() => measure(node.offsetWidth >= 560));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  function close() {
    if (typeof tab !== "number" && tab.report) {
      openReport((prev) => prev.filter((id) => id !== tab.thread));
      activate({ ...tab, report: false });
      requestAnimationFrame(() =>
        reportTrigger.current.get(tab.thread)?.focus({ preventScroll: true }),
      );
      return;
    }
    show(false);
    requestAnimationFrame(() =>
      (trigger.current?.isConnected ? trigger.current : heading.current)?.focus(
        { preventScroll: true },
      ),
    );
  }
  function reveal(button: HTMLButtonElement, path?: string) {
    trigger.current = button;
    if (path) locate(path);
    visit(true);
    activate(0);
    show(true);
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }
  const [visited, visit] = useState(open);
  const failed = calls.filter((c) => c.status === "failed");
  const [failure, next] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const done = ["已完成", "已停止", "执行失败", "连接中断"].includes(phase);

  const current = calls.at(-1);
  const action =
    answered && phase === "运行中"
      ? "正在整理回答"
      : phase === "运行中"
        ? ({
            edit: "正在编辑",
            write: "正在写入",
            read: "正在读取",
            bash: "正在执行",
          }[current?.name ?? ""] ?? "执行中") +
          (current?.target ? " " + current.target : "")
        : phase === "并行委派"
          ? "主对话执行过程"
          : phase;
  return (
    <main className="flex min-h-0 flex-1 flex-col bg-surface text-sm text-primary">
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <ReviewTranscript
            history={history}
            revision={phase + ":" + calls.length + ":" + last + ":" + answered}
          >
            <p className="ml-auto w-fit rounded-xl bg-subtle px-4 py-3">
              {prompt}
            </p>
            {concise && (
              <UserProgress
                key={phase}
                calls={calls}
                label={
                  <>
                    {phase === "已完成"
                      ? "工作了"
                      : phase === "运行中"
                        ? "已工作"
                        : phase}{" "}
                    {elapsed.replace(/^(\d+):(\d{2})$/, "$1 分 $2 秒")}
                  </>
                }
              />
            )}
            <ReviewText text={first} />
            {!concise && (
              <Collapsible.Root open={expanded} onOpenChange={expand}>
                <div className="flex items-center gap-2 text-xs text-secondary">
                  <Collapsible.Trigger className="flex min-w-0 items-center gap-2 hover:text-primary">
                    <span
                      aria-hidden
                      className="transition-transform motion-reduce:transition-none data-[open=true]:rotate-90"
                      data-open={expanded}
                    >
                      ›
                    </span>
                    <span
                      title={action}
                      className={
                        phase === "运行中"
                          ? "review-action truncate"
                          : "truncate"
                      }
                    >
                      {action}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {elapsed} · {calls.length} 步
                    </span>
                  </Collapsible.Trigger>
                  {!!failed.length && (
                    <button
                      className="shrink-0 text-danger"
                      onClick={() => {
                        expand(true);
                        const call = failed[failure % failed.length]!;
                        next(failure + 1);
                        requestAnimationFrame(() => {
                          const item =
                            list.current?.querySelector<HTMLDetailsElement>(
                              `details[data-call="${CSS.escape(call.toolCallId)}"]`,
                            );
                          if (item) {
                            item.open = true;
                            item.querySelector("summary")?.focus();
                          }
                        });
                      }}
                    >
                      {failed.length} 次失败
                    </button>
                  )}
                  {!done && (
                    <button
                      className="shrink-0"
                      onClick={() => onAction("停止")}
                    >
                      停止
                    </button>
                  )}
                </div>
                <CollapsiblePanel keepMounted>
                  <div ref={list} className="pt-2">
                    <div className="border-l border-hairline pl-2 text-xs leading-6 text-secondary">
                      <ReviewCalls calls={calls} />
                    </div>
                  </div>
                </CollapsiblePanel>
              </Collapsible.Root>
            )}
            {phase === "等待输入" && (
              <Button variant="outline" onClick={() => onAction("继续")}>
                使用中文标题继续
              </Button>
            )}
            {members.length > 0 && (
              <MemberRows
                members={members}
                onOpen={(member, button) => {
                  trigger.current = button;
                  selectMember(member);
                }}
              />
            )}
            {answered && <ReviewText text={last} />}
            {concise && phase === "运行中" && (
              <LiveTask
                plan={plan}
                calls={calls}
                stop={() => onAction("停止")}
              />
            )}
            {phase === "连接中断" && (
              <output className="block text-sm text-secondary">
                尚未收到后续进度，已保留当前记录。{" "}
                <Button size="sm" onClick={() => onAction("重连")}>
                  重新连接
                </Button>
              </output>
            )}
            {concise && phase === "执行失败" && (
              <p role="alert">没能完成索引更新，验收入口仍需核对。</p>
            )}
            {(phase === "已停止" || phase === "执行失败") && (
              <Button onClick={() => onAction("重试")}>重试</Button>
            )}
            {(!concise || phase === "已完成") && (
              <TurnDiffTreeCard
                defaultOpen={!concise}
                heading={
                  <h2 tabIndex={-1} ref={heading} className="font-semibold">
                    本轮变更{" "}
                    {main.summary.total.truncated &&
                      `· 已显示 ${main.summary.files.length} / 总量 ${main.summary.total.fileCount}`}
                  </h2>
                }
                activePath={visible && tab === 0 ? currentPath : undefined}
                summary={main.summary}
                onOpenDiff={(b) => reveal(b)}
                onSelectFile={(path, b) => reveal(b, path)}
              />
            )}
          </ReviewTranscript>
          {phase === "等待审批" && (
            <div className="mx-auto w-full max-w-3xl px-4">
              <ReviewApproval request={approval} onAction={onAction} />
            </div>
          )}
          <ReviewComposer />
        </div>
        <aside
          aria-label={typeof tab === "number" ? "差异检查器" : "成员检查器"}
          ref={panel}
          tabIndex={-1}
          hidden={!visible}
          onKeyDownCapture={(e) => {
            if (
              e.key === "Escape" &&
              e.currentTarget.contains(e.target as Node) &&
              !e.defaultPrevented &&
              !panel.current?.querySelector(
                '[aria-expanded="true"][role="combobox"]',
              )
            )
              close();
          }}
          style={{ width }}
          className="relative flex max-w-full max-md:!w-full shrink-0 flex-col border-l border-hairline bg-surface outline-none max-md:absolute max-md:inset-y-0 max-md:right-0 [&[hidden]]:hidden"
        >
          <input
            aria-label="检查器宽度"
            type="range"
            min="320"
            max="680"
            value={width}
            className="sr-only focus:not-sr-only"
            onChange={(e) => resize(+e.target.value)}
          />
          <div
            className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none"
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(
                  Math.min(680, Math.max(320, window.innerWidth - e.clientX)),
                );
            }}
          />
          <div className="flex shrink-0 items-center border-b border-hairline">
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto whitespace-nowrap">
              {openedMembers.length ? (
                <button
                  className="px-3 py-3 text-secondary aria-pressed:text-primary aria-pressed:underline"
                  aria-pressed={tab === 0}
                  onClick={() => {
                    visit(true);
                    activate(0);
                  }}
                >
                  本轮变更
                </button>
              ) : (
                <div className="flex items-center gap-3 px-3 py-3">
                  <b>本轮变更</b>
                  <TurnStats total={main.summary.total} />
                </div>
              )}
              {members.map(
                (m) =>
                  openedMembers.includes(m.childThreadId) && (
                    <div className="flex" key={m.childThreadId}>
                      <button
                        className="px-3 py-3 text-secondary aria-pressed:text-primary aria-pressed:underline"
                        aria-pressed={
                          typeof tab !== "number" &&
                          tab.thread === m.childThreadId &&
                          !tab.report
                        }
                        onClick={() => selectMember(m)}
                      >
                        {m.title}
                      </button>
                      {reports.includes(m.childThreadId) && (
                        <button
                          className="px-3 py-3 text-secondary aria-pressed:text-primary aria-pressed:underline"
                          aria-pressed={
                            typeof tab !== "number" &&
                            tab.thread === m.childThreadId &&
                            tab.report
                          }
                          onClick={() => selectMember(m, true)}
                        >
                          {m.title} · 报告
                        </button>
                      )}
                    </div>
                  ),
              )}
            </div>
            <Button
              className="ml-auto"
              size="sm"
              variant="ghost"
              aria-label={
                typeof tab === "number"
                  ? "关闭差异"
                  : tab.report
                    ? "返回成员"
                    : "收起成员"
              }
              onClick={close}
            >
              ×
            </Button>
          </div>
          <div
            className="min-h-0 flex-1 flex-col"
            style={{ display: tab === 0 ? "flex" : "none" }}
          >
            {visited && (
              <Inspector
                scope={main}
                wide={wide}
                path={currentPath}
                select={locate}
              />
            )}
          </div>
          {members.map(
            (m) =>
              openedMembers.includes(m.childThreadId) && (
                <ReviewMemberPane
                  key={m.childThreadId}
                  member={m}
                  active={
                    typeof tab !== "number" && tab.thread === m.childThreadId
                  }
                  report={typeof tab !== "number" && tab.report}
                  hasReport={reports.includes(m.childThreadId)}
                  onReport={(button) => {
                    reportTrigger.current.set(m.childThreadId, button);
                    selectMember(m, true);
                  }}
                />
              ),
          )}
        </aside>
      </div>
    </main>
  );
}
