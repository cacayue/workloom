import { useRef, useState, useLayoutEffect } from "react";
import type { ThreadToolCall } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { TurnDiffTreeCard } from "@/features/thread/turn-diff-tree-card";
import { Inspector, type ReviewScope } from "./stream-review-inspector";
export type { ReviewScope } from "./stream-review-inspector";
export type Phase =
  "运行中" | "等待审批" | "等待输入" | "并行委派" | "已完成" | "已停止";
interface Props {
  prompt: string;
  first: string;
  last: string;
  answered: boolean;
  calls: readonly ThreadToolCall[];
  scopes: ReviewScope[];
  phase: Phase;
  elapsed: string;
  onAction: (action: string) => void;
  open?: boolean;
}
export function StreamReview({
  prompt,
  first,
  last,
  answered,
  calls,
  scopes,
  phase,
  elapsed,
  onAction,
  open = false,
}: Props) {
  const main = scopes[0]!;
  const [visible, show] = useState(open),
    [tab, activate] = useState(0),
    [width, resize] = useState(400),
    [expanded, expand] = useState(false);
  const [paths, setPaths] = useState(() =>
    scopes.map((s) => s.summary.files[0]!.path),
  );
  function locate(index: number, path: string) {
    setPaths((prev) => prev.map((v, i) => (index === i ? path : v)));
  }
  const trigger = useRef<HTMLButtonElement | null>(null),
    heading = useRef<HTMLHeadingElement>(null),
    panel = useRef<HTMLElement>(null);
  const [wide, measure] = useState(false);
  useLayoutEffect(() => {
    const node = panel.current!;
    const observer = new ResizeObserver(() => measure(node.offsetWidth >= 560));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  function close() {
    show(false);
    requestAnimationFrame(() =>
      (trigger.current?.isConnected ? trigger.current : heading.current)?.focus(
        { preventScroll: true },
      ),
    );
  }
  function reveal(button: HTMLButtonElement, path?: string) {
    trigger.current = button;
    if (path) locate(0, path);
    visit((prev) => new Set(prev).add(0));
    activate(0);
    show(true);
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }
  const [visited, visit] = useState(new Set(open ? [0] : []));
  const failed = calls.filter((c) => c.status === "failed");
  const [failure, next] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const done = phase === "已完成" || phase === "已停止";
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
        : phase;
  return (
    <main className="flex min-h-0 flex-1 flex-col bg-surface text-sm text-primary">
      <div className="relative flex min-h-0 flex-1">
        <article className="min-w-0 flex-1 overflow-auto">
          <div className="mx-auto max-w-3xl space-y-6 px-5 py-10 leading-6">
            <p className="ml-auto w-fit rounded-xl bg-subtle px-4 py-3">
              {prompt}
            </p>
            <p>{first}</p>
            <div className="flex items-center gap-2 text-xs text-secondary">
              <button
                aria-expanded={expanded}
                className="flex min-w-0 items-center gap-2 hover:text-primary"
                onClick={() => expand(!expanded)}
              >
                <span>{expanded ? "⌄" : "›"}</span>
                <span className="truncate">{action}</span>
                <span className="shrink-0 tabular-nums">
                  {elapsed} · {calls.length} 步
                </span>
              </button>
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
                <button className="shrink-0" onClick={() => onAction("停止")}>
                  停止
                </button>
              )}
            </div>
            {phase === "等待审批" && (
              <div className="border-l-2 border-hairline pl-3">
                允许更新计划索引？{" "}
                <Button size="sm" onClick={() => onAction("批准")}>
                  批准
                </Button>{" "}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onAction("拒绝")}
                >
                  拒绝
                </Button>
              </div>
            )}
            {phase === "等待输入" && (
              <Button variant="outline" onClick={() => onAction("继续")}>
                使用中文标题继续
              </Button>
            )}
            {phase === "并行委派" && (
              <p>文档审阅 · 已完成　链接核对 · 进行中</p>
            )}
            <div
              ref={list}
              hidden={!expanded}
              className="text-xs leading-6 text-secondary"
            >
              {groupCalls(calls).map(({ start, items }) => {
                const first = items[0]!;
                const key = first.toolCallId;
                const rows = items.map((call, index) => (
                  <CallRow
                    key={call.toolCallId}
                    call={call}
                    step={start + index}
                  />
                ));
                if (first.status === "failed" || first.status === "declined")
                  return rows;
                return (
                  <details key={key}>
                    <summary className="cursor-pointer rounded-sm px-2 py-0.5 hover:bg-subtle">
                      <span className="inline-block w-20 tabular-nums">
                        {items.length === 1
                          ? "第 " + start + " 步"
                          : start + "–" + (start + items.length - 1) + " 步"}
                      </span>
                      <span className="text-primary">
                        {{
                          read: "读取文件",
                          bash: "执行命令",
                          write: "写入文件",
                          edit: "编辑文件",
                        }[first.name] ?? first.name}
                      </span>{" "}
                      · {items.length} 次
                    </summary>
                    <div className="pl-5">{rows}</div>
                  </details>
                );
              })}
            </div>
            {answered && <p>{last}</p>}
            {phase === "已停止" && (
              <Button onClick={() => onAction("重试")}>重试</Button>
            )}
            <h2 tabIndex={-1} ref={heading} className="font-medium">
              本轮变更{" "}
              {main.summary.total.truncated &&
                `· 已显示 ${main.summary.files.length} / 总量 ${main.summary.total.fileCount}`}
            </h2>
            <TurnDiffTreeCard
              activePath={visible && tab === 0 ? paths[0] : undefined}
              summary={main.summary}
              duration={elapsed}
              onOpenDiff={(b) => reveal(b)}
              onSelectFile={(path, b) => reveal(b, path)}
            />
          </div>
        </article>
        <aside
          aria-label="差异检查器"
          ref={panel}
          tabIndex={-1}
          hidden={!visible}
          onKeyDownCapture={(e) => {
            if (e.key === "Escape") close();
          }}
          style={{ width }}
          className="relative flex max-w-full shrink-0 flex-col border-l border-hairline bg-surface outline-none max-md:absolute max-md:inset-y-0 max-md:right-0 [&[hidden]]:hidden"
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
          <div className="flex items-center border-b border-hairline">
            {scopes.map((s, i) => (
              <button
                key={s.summary.runId ?? s.label}
                className="border-b-2 border-transparent px-3 py-3 text-secondary aria-pressed:border-current aria-pressed:text-primary"
                aria-pressed={tab === i}
                onClick={() => {
                  visit((prev) => new Set(prev).add(i));
                  activate(i);
                }}
              >
                {s.label}
              </button>
            ))}
            <Button
              className="ml-auto"
              size="sm"
              variant="ghost"
              aria-label="关闭差异"
              onClick={close}
            >
              ×
            </Button>
          </div>
          {scopes.map((s, i) => (
            <div
              key={s.summary.runId ?? s.label}
              className="min-h-0 flex-1 flex-col"
              style={{ display: tab === i ? "flex" : "none" }}
            >
              {visited.has(i) && (
                <Inspector
                  scope={s}
                  wide={wide}
                  path={paths[i]!}
                  select={(path) => locate(i, path)}
                />
              )}
            </div>
          ))}
        </aside>
      </div>
      <footer className="mx-auto w-full max-w-3xl p-4">
        <textarea
          aria-label="消息草稿"
          placeholder="继续对话…"
          className="w-full resize-none rounded-xl border border-hairline bg-surface p-4"
        />
      </footer>
    </main>
  );
}

function groupCalls(calls: readonly ThreadToolCall[]) {
  const groups: { start: number; items: ThreadToolCall[] }[] = [];
  calls.forEach((call, i) => {
    const group = groups.at(-1);
    const previous = group?.items.at(-1);
    if (
      group &&
      previous?.name === call.name &&
      previous.providerTurnId === call.providerTurnId &&
      previous.status === "completed" &&
      (call.status === "completed" || call.status === "running")
    )
      group.items.push(call);
    else groups.push({ start: i + 1, items: [call] });
  });
  return groups;
}

function CallRow({ call, step }: { call: ThreadToolCall; step: number }) {
  const detail = call.detail;
  return (
    <details data-call={call.toolCallId}>
      <summary className="cursor-pointer break-all rounded-sm px-2 py-0.5 hover:bg-subtle">
        第 {step} 步　{call.name}　{call.target}{" "}
        {call.status === "failed" && <span className="text-danger">失败</span>}
        {call.status === "declined" && "已拒绝"}
        {call.status === "running" && "执行中"}
      </summary>
      <div className="space-y-1 rounded-md bg-subtle px-3 py-2">
        {detail?.command && (
          <code className="break-all">$ {detail.command}</code>
        )}
        {detail?.inputSummary && <p>输入：{detail.inputSummary}</p>}
        {detail?.output && (
          <pre className="whitespace-pre-wrap break-all text-primary">
            {detail.output}
          </pre>
        )}
        {detail?.exitCode !== undefined && <p>退出码 {detail.exitCode}</p>}
        {detail?.diff && (
          <pre className="whitespace-pre-wrap break-all">{detail.diff}</pre>
        )}
      </div>
    </details>
  );
}
