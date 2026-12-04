import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { ArrowUp, CheckCircle2, FileDiff, Layers, Paperclip } from "lucide-react";
import { threadLiveStreamEventSchema } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { CardFrame } from "@/features/thread/card-frame";
import { CodeBlock, MessageOutput } from "@/features/thread/code-block";
import { InlineFileChip } from "@/features/thread/inline-file-chip";
import { aggregateChanges } from "@/features/thread/aggregate-changes";
import { MarkdownTable } from "@/features/thread/markdown-table";
import { HighlightedCode, MermaidCodeBlock, StaticHtmlCodeBlock } from "@/features/thread/rich-code-previews";
import { TurnChangedFilesCard } from "@/features/thread/turn-changed-files-card";
import { ReturnToBottom, TurnProgressRail } from "@/features/thread/turn-progress-rail";
import { RuntimeRequestCard } from "@/features/thread/runtime-request-card";
import { approval, question, row } from "./story-data";
import { storyTransport } from "./story-transport";

const turns = [
  ["limits", "核对部分退款的入账规则。", "单笔退款不能超过剩余可退余额。下表列出拆单后每笔交易使用的核对字段。"],
  ["ledger", "哪些记录会影响可退余额？", "成功退款记入已退金额；待确认流水单独列示。"],
  ["rounding", "金额舍入应在哪一步执行？", "以分为单位累加，展示时再转换为元。"],
  ["review", "列出待复核的结算差异。", "原始凭证与退款流水按交易号逐条配对。"],
].map(([runId, summary, body]) => ({ runId: runId!, summary: summary!, body: body! }));

const paths = ["src/refund.ts", "docs/fees, rounding.md"];

const tsSource = [
  "// 计算剩余可退余额（单位：分）",
  "export function availableRefundCents(order: Readonly<OrderLedger>): number {",
  "  const refunded = order.refunds",
  "    .filter(item => item.status === \"succeeded\")",
  "    .reduce((sum, item) => sum + item.amountCents, 0);",
  "  const pending = order.pendingRefundCents ?? 0;",
  "  return Math.max(0, order.paidCents - refunded - pending);",
  "}",
  "",
  "export function assertRefundWithinLimit(order: OrderLedger, requestCents: number) {",
  "  const limit = availableRefundCents(order);",
  "  if (requestCents > limit) {",
  "    throw new Error(\"Refund exceeds available balance\");",
  "  }",
  "  return { remainingCents: limit - requestCents, currency: order.currency };",
  "}",
].join("\n");

const mermaidSource = `flowchart LR
  A["用户发起退款"] --> B{"校验可退余额"}
  B -->|"通过"| C["写入待确认流水"]
  B -->|"超额"| D["拒绝并返回剩余额度"]
  C --> E["结算入账"]`;

const badMermaidSource = `flowchart LR
  A["用户发起退款"] --> --> B["语法缺失节点"]`;

const htmlSource = `<style>
  body { font-family: system-ui, sans-serif; margin: 16px; color: #1f2328; background: #fff; }
  .card { border: 1px solid #d0d7de; border-radius: 10px; padding: 14px; }
  .row { display: flex; justify-content: space-between; font-size: 13px; padding: 6px 0; border-bottom: 1px solid #eef1f4; }
  .row:last-child { border-bottom: 0; font-weight: 600; }
  .ok { color: #1a7f37; }
</style>
<div class="card">
  <div class="row"><span>原订单实付</span><span>¥ 120.00</span></div>
  <div class="row"><span>已退金额</span><span>− ¥ 25.00</span></div>
  <div class="row"><span>当前剩余可退</span><span class="ok">¥ 95.00</span></div>
</div>`;

const columns = ["transaction_id", "original_amount", "refunded_amount", "pending_amount", "available_balance", "settlement_reference", "currency"];
const tableRows = [
  ["TX-1041", "120.00", "25.00", "0.00", "95.00", "SET-014", "CNY"],
  ["TX-1042", "360.00", "100.00", "40.00", "220.00", "SET-015", "CNY"],
  ["TX-1043", "88.50", "88.50", "0.00", "0.00", "SET-016", "CNY"],
];
const tableMarkdown = [columns, columns.map(() => "---"), ...tableRows].map(r => "| " + r.join(" | ") + " |").join("\n");

function changes(missing: boolean) {
  const event = threadLiveStreamEventSchema.parse({
    type: "live.tool_call",
    threadId: row.id,
    runId: "limits",
    attemptId: "attempt-limits",
    toolCall: {
      providerTurnId: "provider-limits",
      toolCallId: "edit-rules",
      name: "fileChange",
      status: "completed",
      actionKind: "edit",
      detail: {
        files: paths.map((path, i) => ({ path, ...(!missing || !i ? { additions: 8 - i, deletions: 2 } : {}) })),
      },
    },
  });
  if (event.type !== "live.tool_call") throw new Error(event.type);
  const entry = { runId: event.runId, call: event.toolCall };
  return aggregateChanges("limits", [entry, entry]);
}

function SampleMermaidSvg() {
  return (
    <svg viewBox="0 0 680 120" className="h-auto w-full max-w-[660px]" aria-label="退款校验流程图">
      <title>退款校验流程图</title>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" className="text-muted" />
        </marker>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted">
        <line x1="138" y1="60" x2="184" y2="60" markerEnd="url(#arrow)" />
        <line x1="322" y1="45" x2="386" y2="30" markerEnd="url(#arrow)" />
        <line x1="322" y1="75" x2="386" y2="90" markerEnd="url(#arrow)" />
        <line x1="524" y1="30" x2="564" y2="30" markerEnd="url(#arrow)" />
      </g>
      <g className="text-xs">
        <rect x="8" y="40" width="130" height="40" rx="8" className="fill-subtle stroke-hairline" strokeWidth="1.2" />
        <text x="73" y="64" textAnchor="middle" className="fill-primary">用户发起退款</text>

        <rect x="188" y="38" width="134" height="44" rx="8" className="fill-subtle stroke-blue" strokeWidth="1.4" />
        <text x="255" y="64" textAnchor="middle" className="fill-primary">校验可退余额</text>

        <rect x="390" y="10" width="134" height="40" rx="8" className="fill-subtle stroke-sage" strokeWidth="1.2" />
        <text x="457" y="34" textAnchor="middle" className="fill-primary">写入待确认流水</text>

        <rect x="390" y="70" width="154" height="40" rx="8" className="fill-subtle stroke-danger" strokeWidth="1.2" />
        <text x="467" y="94" textAnchor="middle" className="fill-primary">拒绝并返回剩余额度</text>

        <rect x="568" y="10" width="102" height="40" rx="8" className="fill-subtle stroke-hairline" strokeWidth="1.2" />
        <text x="619" y="34" textAnchor="middle" className="fill-primary">结算入账</text>
      </g>
    </svg>
  );
}

function ComposerShell({ dock }: { dock?: React.ReactNode }) {
  return (
    <div className="shrink-0 border-t border-hairline bg-surface px-4 pb-3 pt-2.5 sm:px-6">
      <div className="mx-auto max-w-[760px] space-y-2.5">
        {dock}
        <div className="rounded-xl border border-hairline bg-elevated px-3.5 py-2.5 shadow-xs">
          <p className="text-xs text-muted">输入开发指令或问题…（@ 引用文件 · / 斜杠命令）</p>
          <div className="mt-2 flex items-center justify-between text-[11px] text-secondary">
            <span className="inline-flex items-center gap-2">
              <Paperclip className="size-3.5 text-muted" aria-hidden="true" />
              <span className="font-mono">Codex · gpt-5.4 · fix/partial-refund</span>
            </span>
            <Button size="iconSm" variant="ink" aria-label="发送">
              <ArrowUp className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Page({
  edge = false,
  narrow = false,
  incoming = false,
  terminal = false,
  dockMode = "approval",
  richPreviews = false,
  expandChanges = false,
}: {
  edge?: boolean;
  narrow?: boolean;
  incoming?: boolean;
  terminal?: boolean;
  dockMode?: "none" | "approval" | "question";
  richPreviews?: boolean;
  expandChanges?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState("limits");
  const [offBottom, setOffBottom] = useState(incoming);
  const [arrived, setArrived] = useState(false);
  const [unread, setUnread] = useState(incoming);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [codeExpanded, setCodeExpanded] = useState(false);
  const [selected, setSelected] = useState("");
  const [dockVisible, setDockVisible] = useState(dockMode !== "none");

  useEffect(() => {
    if (!incoming) return;
    const timer = setTimeout(() => {
      const el = viewport.current;
      const pinned = el && el.scrollHeight - el.clientHeight - el.scrollTop < 50;
      setArrived(true);
      if (pinned) requestAnimationFrame(() => el.scrollTo(0, el.scrollHeight));
      else setUnread(true);
    }, 300);
    return () => clearTimeout(timer);
  }, [incoming]);

  const dockRequest = dockMode === "question" ? question : dockMode === "approval" ? approval : null;

  return (
    <main className={`relative mx-auto flex h-screen min-w-0 flex-col bg-surface text-primary ${narrow ? "max-w-[400px]" : "max-w-5xl"}`}>
      <header className="flex items-center justify-between border-b border-hairline px-5 py-3">
        <span className="truncate text-section font-semibold">{row.title}</span>
        {!narrow && (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-subtle px-2.5 py-1 font-mono text-[11px] text-secondary">
            <FileDiff className="size-3.5 text-sage" aria-hidden="true" />
            <span>右侧 Diff Surface 入口</span>
            <span className="text-sage">+15</span>
            <span className="text-danger">−4</span>
          </span>
        )}
      </header>

      <div className="relative flex min-h-0 flex-1">
        <aside className="pt-5 pl-1">
          <TurnProgressRail
            turns={turns}
            active={active}
            onSelect={id => {
              setActive(id);
              viewport.current?.querySelector(`#${id}`)?.scrollIntoView({ block: "start" });
            }}
          />
        </aside>

        <div
          ref={viewport}
          className="min-w-0 flex-1 overflow-y-auto"
          onScroll={e => {
            const el = e.currentTarget;
            const off = el.scrollHeight - el.scrollTop - el.clientHeight >= 50;
            setOffBottom(off);
            if (!off) setUnread(false);
            const top = el.getBoundingClientRect().top;
            const visible = [...el.querySelectorAll("article")].find(a => a.getBoundingClientRect().bottom > top + 1);
            if (visible) setActive(visible.id);
          }}
        >
          <div className="mx-auto max-w-[760px]">
            {richPreviews ? (
              <article id="rich" className="space-y-5 px-4 py-5 sm:px-6">
                <p className="ml-auto w-fit rounded-xl bg-subtle px-4 py-2 text-sm">
                  请展示代码高亮、Mermaid 流程图（含报错降级）与 HTML 静态隔离预览。
                </p>
                <div className="space-y-4">
                  <CodeBlock source={tsSource} language="typescript" expanded={codeExpanded} onExpandedChange={setCodeExpanded}>
                    <HighlightedCode source={tsSource} collapsed={!codeExpanded} />
                  </CodeBlock>
                  <MermaidCodeBlock source={mermaidSource} diagramSvg={<SampleMermaidSvg />} />
                  <MermaidCodeBlock source={badMermaidSource} error="Unexpected token '-->'" />
                  <StaticHtmlCodeBlock source={htmlSource} initialPreview />
                  <StaticHtmlCodeBlock source={htmlSource} initialPreview={false} />
                </div>
              </article>
            ) : (
              turns.map(({ runId, summary, body }, i) => {
                const first = i === 0;
                const note = Array.from({ length: 10 }, (_, n) => `- TX-${1041 + n}：${body}`).join("\n");
                const reference = paths[0] + ":24";
                const tail = i === turns.length - 1 && (arrived || terminal)
                  ? (terminal ? "复核完成。" : "正在比对最后一笔结算凭证…")
                  : "";
                const markdown = [body, ...(first ? [tableMarkdown, "```ts\n" + tsSource + "\n```", "`" + reference + "` · `refund.balance`"] : []), note, tail]
                  .filter(Boolean)
                  .join("\n\n");

                const excerpt = (
                  <div className="space-y-3.5">
                    <p className="text-[13.5px]/6">{body}</p>
                    {tail && <p className="text-[13.5px]/6 text-secondary">{tail}</p>}
                    {first && (
                      <>
                        <MarkdownTable headers={columns} rows={tableRows} markdown={tableMarkdown} />
                        <CodeBlock expanded={codeExpanded} onExpandedChange={setCodeExpanded} source={tsSource} language="typescript">
                          <HighlightedCode source={tsSource} collapsed={!codeExpanded} />
                        </CodeBlock>
                        <p className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                          <InlineFileChip raw={reference} files={paths} onOpen={(path, line) => setSelected(`${path}:${line ?? 1}`)} />
                          <InlineFileChip raw="refund.balance" files={paths} onOpen={setSelected} />
                          {selected && <output className="font-mono text-[11px] text-primary">已定位 → {selected}</output>}
                        </p>
                      </>
                    )}
                  </div>
                );

                return (
                  <article id={runId} key={runId} className="space-y-4 border-b border-hairline px-4 py-5 sm:px-6">
                    <p className="ml-auto w-fit rounded-xl bg-subtle px-4 py-2 text-sm">{summary}</p>
                    <MessageOutput
                      markdown={markdown}
                      expanded={!!expanded[runId]}
                      onExpandedChange={v => setExpanded({ ...expanded, [runId]: v })}
                      preview={excerpt}
                    >
                      {excerpt}
                      <div className="space-y-1 text-xs text-secondary">
                        <Markdown skipHtml>{note}</Markdown>
                      </div>
                    </MessageOutput>

                    {first && (
                      <TurnChangedFilesCard
                        {...changes(edge)}
                        defaultOpen={expandChanges}
                        onSelectFile={path => setSelected(`打开右侧 Diff → ${path}`)}
                      />
                    )}

                    {first && dockMode === "question" && (
                      <CardFrame
                        title={
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                            <Layers className="size-3.5 text-sage" aria-hidden="true" />
                            <span>结构化记录（统一 CardFrame 外壳示例）</span>
                          </span>
                        }
                        actions={
                          <span className="inline-flex items-center gap-1 text-[11px] text-sage">
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                            <span>已确认</span>
                          </span>
                        }
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-secondary">
                          <span>结算口径：按实付金额扣减（对话流仅留只读历史，待回答提问浮于底部输入框上方）</span>
                          <span className="font-mono text-[11px] text-muted">kind: user_input_resolved</span>
                        </div>
                      </CardFrame>
                    )}
                  </article>
                );
              })
            )}
            <div className="h-8" />
          </div>
        </div>

        {offBottom && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <div className="pointer-events-auto">
              <ReturnToBottom
                unread={unread}
                onReturn={() => {
                  setUnread(false);
                  setOffBottom(false);
                  viewport.current?.scrollTo({
                    top: viewport.current.scrollHeight,
                    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
                  });
                }}
              />
            </div>
          </div>
        )}
      </div>

      <ComposerShell
        dock={
          dockVisible && dockRequest ? (
            <div className="rounded-xl border border-strong bg-elevated">
              <RuntimeRequestCard request={dockRequest} threadId={row.id} refresh={() => setDockVisible(false)} />
            </div>
          ) : undefined
        }
      />
    </main>
  );
}

export default {
  title: "Workbench/Stream Ergonomics",
  component: Page,
  parameters: { layout: "fullscreen" },
  beforeEach: () => storyTransport("stream-ergonomics", "approval"),
} satisfies Meta<typeof Page>;

type Story = StoryObj<typeof Page>;

export const Reading: Story = {
  args: { dockMode: "approval", expandChanges: true },
};

export const ComposerQuestionDock: Story = {
  args: { dockMode: "question", expandChanges: false },
};

export const RichPreviews: Story = {
  args: { richPreviews: true, dockMode: "none" },
};

export const AwayFromBottom: Story = {
  args: { incoming: true, dockMode: "none" },
};

export const TurnNavigation: Story = {
  args: { dockMode: "none" },
  play: async ({ canvasElement }) => {
    canvasElement.querySelectorAll<HTMLButtonElement>("nav button")[1]?.click();
  },
};

export const NarrowAndPartial: Story = {
  args: { edge: true, narrow: true, incoming: true, terminal: false, dockMode: "none", expandChanges: true },
};
