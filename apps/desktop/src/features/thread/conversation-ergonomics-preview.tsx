import { ReadingOutline, useOutlineGutter } from "./reading-outline";
import { ArrowUp, Brain, ChevronDown, Eye, FilePenLine, GitBranch, Image, Info, Paperclip, Terminal } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  AssistantTurnFooter,
  CollapsibleUserBubble,
  TurnProcessFold,
} from "./assistant-turn-footer";
import { ProgressiveOutlineRail } from "./progressive-outline-rail";

interface PreviewProcessStep {
  readonly id: string;
  readonly kind: "narration" | "thinking" | "read" | "edit" | "command";
  readonly summary: string;
  readonly detail?: string;
}

interface PreviewUserImage {
  readonly id: string;
  readonly label: string;
}

export interface PreviewTurn {
  readonly runId: string;
  readonly index: number;
  readonly timeDivider?: string;
  readonly timestampLabel: string;
  readonly userText: string;
  readonly userImages?: readonly PreviewUserImage[];
  readonly status: "completed" | "running";
  readonly durationLabel: string;
  readonly modelLabel: string;
  readonly runMeta: {
    readonly instanceId: string;
    readonly branch: string;
    readonly checkoutRoot: string;
  };
  readonly processSteps: readonly PreviewProcessStep[];
  readonly assistantMarkdown: string;
  readonly answerSnippet: string;
  readonly forkSupported?: boolean;
  readonly forkDisabledReason?: string;
  readonly branchCount?: number;
}

export interface ConversationErgonomicsPreviewProps {
  readonly projectName: string;
  readonly threadTitle: string;
  readonly branchOrigin?: {
    readonly sourceTitle: string;
    readonly sourceTurnIndex: number;
  };
  readonly turns: readonly PreviewTurn[];
  readonly readingOutline?: "open" | "closed";
  readonly outlineMode?: "auto" | "bar" | "blog";
  readonly initialActiveRunId?: string;
  readonly initialHoverIndex?: number | null;
  readonly onForkTurn?: (runId: string) => void;
  readonly onRetryTurn?: (runId: string) => void;
}

const stepIcons = {
  narration: Info,
  thinking: Brain,
  read: Eye,
  edit: FilePenLine,
  command: Terminal,
} as const;


export function ConversationErgonomicsPreview({
  projectName,
  threadTitle,
  branchOrigin,
  turns,
  readingOutline,
  outlineMode = "auto",
  initialActiveRunId,
  initialHoverIndex = null,
  onForkTurn,
  onRetryTurn,
}: ConversationErgonomicsPreviewProps) {
  const { paneRef, sideGutter } = useOutlineGutter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeRunId, setActiveRunId] = useState(initialActiveRunId ?? turns.at(-1)?.runId ?? "");
  const [atBottom, setAtBottom] = useState(false);
  const [branchCounts, setBranchCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(turns.map(t => [t.runId, t.branchCount ?? 0])),
  );
  const [feedback, setFeedback] = useState("");

  const outlineItems = useMemo(
    () =>
      turns.map(turn => ({
        runId: turn.runId,
        index: turn.index,
        promptSummary: turn.userText.trim().split("\n", 1)[0]?.slice(0, 40) || turn.runId,
        answerSnippet: turn.answerSnippet,
        status: turn.status,
      })),
    [turns],
  );

  function handleScroll() {
    const view = scrollRef.current;
    if (!view) return;
    setAtBottom(view.scrollHeight - view.clientHeight - view.scrollTop < 48);
    const top = view.getBoundingClientRect().top;
    const nodes = Array.from(view.querySelectorAll<HTMLElement>("[data-run-id]"));
    const anchor = nodes.find(node => node.getBoundingClientRect().bottom > top + 24);
    if (anchor?.dataset.runId) setActiveRunId(anchor.dataset.runId);
  }

  function jumpToRun(runId: string) {
    const view = scrollRef.current;
    const target = view?.querySelector<HTMLElement>(`[data-run-id="${runId}"]`);
    if (view && target) {
      const delta = target.getBoundingClientRect().top - view.getBoundingClientRect().top - 16;
      view.scrollTo({ top: Math.max(0, view.scrollTop + delta), behavior: "smooth" });
    }
    setActiveRunId(runId);
  }

  function scrollToBottom() {
    const view = scrollRef.current;
    if (!view) return;
    view.scrollTo({ top: view.scrollHeight, behavior: "smooth" });
  }

  function handleFork(runId: string) {
    setBranchCounts(prev => ({ ...prev, [runId]: (prev[runId] ?? 0) + 1 }));
    setFeedback(`已从 ${runId} 创建新对话分支（UI 演示回调）`);
    onForkTurn?.(runId);
  }

  function handleRetry(runId: string) {
    setFeedback(`已触发重试 ${runId}（UI 演示回调）`);
    onRetryTurn?.(runId);
  }

  return (
    <div className="relative flex h-[740px] w-full flex-col overflow-hidden rounded-xl border border-hairline bg-surface text-primary">
      {readingOutline && (
        <div className={cn("pointer-events-none absolute inset-0", sideGutter >= 268 && "top-10")}>
          <ReadingOutline turns={outlineItems} activeRunId={activeRunId} sideGutter={sideGutter}
            onSelect={jumpToRun} initiallyOpen={readingOutline === "open"} />
        </div>
      )}
      <header style={readingOutline && sideGutter < 268 ? { paddingLeft: 44 } : undefined} className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded-sm bg-subtle px-1.5 py-0.5 font-mono-code text-[11px] font-medium text-secondary">
            {projectName}
          </span>
          <span className="text-muted" aria-hidden="true">/</span>
          <h1 className="truncate font-medium text-primary">{threadTitle}</h1>
        </div>
        <Button size="xs" variant="outline">收尾会话</Button>
      </header>

      {/* Full-bleed conversation pane: transcript flows smoothly behind the frosted-glass floating composer */}
      <div ref={paneRef} className="relative flex min-h-0 flex-1 flex-col">
        {!readingOutline && <ProgressiveOutlineRail
          turns={outlineItems}
          activeRunId={activeRunId}
          sideGutter={sideGutter}
          forceMode={outlineMode}
          initialHoverIndex={initialHoverIndex}
          onSelect={jumpToRun}
        />}

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="min-h-0 flex-1 overflow-y-auto px-4 pt-6 pb-36 sm:px-6"
        >
          <div className="mx-auto flex max-w-[760px] flex-col">
            {branchOrigin && (
              <div className="mb-6 flex items-center gap-2 text-[11px] text-muted">
                <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
                <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-subtle/60 px-2.5 py-1 text-secondary">
                  <GitBranch className="size-3" aria-hidden="true" />
                  分支自「{branchOrigin.sourceTitle}」· 第 {branchOrigin.sourceTurnIndex} 轮
                </span>
                <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
              </div>
            )}

            {turns.map((turn, idx) => (
              <section
                key={turn.runId}
                data-run-id={turn.runId}
                className={cn(
                  "space-y-3",
                  idx > 0 && "mt-7 border-t border-hairline/50 pt-7",
                )}
              >
                {turn.timeDivider && (
                  <div className="pb-2 text-center font-mono-code text-[11px] text-muted tabular-nums">
                    {turn.timeDivider}
                  </div>
                )}

                <CollapsibleUserBubble attachments={turn.userImages?.length ? (<div className="flex flex-wrap justify-end gap-2">
                  {turn.userImages.map(img => (
                    <div
                      key={img.id}
                      className="flex h-20 w-28 flex-col items-center justify-center gap-1 rounded-xl border border-hairline bg-subtle/80 px-2 text-center"
                    >
                      <Image className="size-5 text-secondary" aria-hidden="true" />
                      <span className="max-w-full truncate font-mono-code text-[10px] text-muted">
                        {img.label}
                      </span>
                    </div>
                  ))}
                </div>) : null}><p className="whitespace-pre-wrap">{turn.userText}</p></CollapsibleUserBubble>
                <TurnProcessFold running={turn.status === "running"} count={turn.processSteps.length} duration={turn.durationLabel}>
                  {turn.processSteps.map(step => {
                    const Icon = stepIcons[step.kind];
                    return (
                      <div key={step.id} className="space-y-1">
                        <div className="flex items-start gap-2">
                          <Icon className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
                          <span className="min-w-0 break-words">{step.summary}</span>
                        </div>
                        {step.detail && (
                          <pre className="ml-5 overflow-x-auto rounded-md bg-subtle px-2.5 py-1.5 font-mono-code text-[11px] text-secondary">
                            {step.detail}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </TurnProcessFold>

                <div className="space-y-2.5 text-[13.5px]/[23px] text-primary [overflow-wrap:anywhere] [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3 [&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_code]:text-[0.92em] [&_h3]:pt-1 [&_h3]:text-[15px] [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-hairline [&_pre]:bg-subtle [&_pre]:p-3 [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_td]:border [&_td]:border-hairline [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-hairline [&_th]:bg-subtle [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_ul]:list-disc [&_ul]:pl-5">
                  <Markdown remarkPlugins={[remarkGfm]}>{turn.assistantMarkdown}</Markdown>
                </div>

                <AssistantTurnFooter
                  markdown={turn.assistantMarkdown} timestamp={turn.timestampLabel} model={turn.modelLabel} duration={turn.durationLabel}
                  details={<><p>Run {turn.runId} · {turn.timestampLabel}</p><p>{turn.runMeta.instanceId} · {turn.modelLabel} · {turn.runMeta.branch}</p><p>{turn.runMeta.checkoutRoot}</p></>}
                  forkReason={turn.forkDisabledReason}
                  branchCount={branchCounts[turn.runId] ?? 0}
                  onFork={turn.status !== "running" && turn.forkSupported !== false ? () => handleFork(turn.runId) : undefined}
                  onRetry={turn.status !== "running" ? () => handleRetry(turn.runId) : undefined}
                />
              </section>
            ))}
          </div>
        </div>

        {/* T3-style floating frosted-glass composer: no hard cut-off line, no redundant bottom text strip */}
        <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pb-3.5 sm:px-6">
          <div className="mx-auto max-w-[760px] space-y-2.5">
            {!atBottom && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={scrollToBottom}
                  className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-hairline bg-surface/85 px-3 py-1 text-xs text-secondary shadow-popover backdrop-blur-md transition-colors hover:bg-surface hover:text-primary"
                >
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                  <span>滚动到底部</span>
                </button>
              </div>
            )}
            {feedback && (
              <div className="pointer-events-auto flex items-center justify-between rounded-lg border border-hairline bg-surface/85 px-3 py-1.5 text-xs text-secondary shadow-popover backdrop-blur-md">
                <span>{feedback}</span>
                <button
                  type="button"
                  onClick={() => setFeedback("")}
                  className="text-muted hover:text-primary"
                >
                  关闭
                </button>
              </div>
            )}
            <div className="pointer-events-auto rounded-composer border border-hairline bg-elevated/80 px-4 py-3 shadow-composer backdrop-blur-xl backdrop-saturate-150">
              <div className="min-h-10 text-[13.5px] text-muted">
                想问什么都可以。@ 引用文件，/ 输入命令
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-secondary">
                <Button size="iconSm" variant="ghost" aria-label="添加附件">
                  <Paperclip className="size-3.5" aria-hidden="true" />
                </Button>
                <div className="flex items-center gap-2">
                  <span className="font-mono-code text-[11px] text-muted">GPT-6.2-Astra · 低</span>
                  <Button size="iconSm" variant="ink" aria-label="发送">
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
