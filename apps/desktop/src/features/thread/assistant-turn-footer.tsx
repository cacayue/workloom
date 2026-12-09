import { Collapsible } from "@base-ui/react/collapsible";
import { Popover } from "@base-ui/react/popover";
import {
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  Eye,
  FilePenLine,
  GitBranch,
  Image,
  Info,
  RotateCcw,
  Terminal,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";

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

const USER_COLLAPSE_THRESHOLD_PX = 216;

export function CollapsibleUserBubble({
  text,
  images,
}: {
  readonly text: string;
  readonly images?: readonly PreviewUserImage[] | undefined;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => setOverflowing(el.scrollHeight > USER_COLLAPSE_THRESHOLD_PX);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  const clipped = overflowing && !expanded;

  return (
    <div className="ml-auto flex w-fit max-w-[82%] flex-col items-end gap-1.5">
      {images && images.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2">
          {images.map(img => (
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
        </div>
      )}
      <div className="relative w-full rounded-xl bg-subtle px-3.5 py-2.5 text-[13.5px]/[22px] text-primary">
        <div
          ref={contentRef}
          className={cn(
            "whitespace-pre-wrap break-words",
            clipped && "max-h-44 overflow-hidden",
          )}
        >
          {text}
        </div>
        {clipped && (
          <div className="mt-2 border-t border-hairline/70 pt-1 text-right font-mono-code text-[11px] text-muted">
            内容较长，已折叠显示
          </div>
        )}
      </div>
      {overflowing && (
        <Button
          size="xs"
          variant="ghost"
          aria-expanded={expanded}
          onClick={() => setExpanded(prev => !prev)}
          className="text-muted hover:text-primary"
        >
          {expanded ? "收起输入" : "展开全部输入"}
          <ChevronDown
            className={cn("size-3 motion-chevron", expanded && "rotate-180")}
            aria-hidden="true"
          />
        </Button>
      )}
    </div>
  );
}

const stepIcons = {
  narration: Info,
  thinking: Brain,
  read: Eye,
  edit: FilePenLine,
  command: Terminal,
} as const;

export function TurnProcessFold({ turn }: { readonly turn: PreviewTurn }) {
  const isRunning = turn.status === "running";
  if (turn.processSteps.length === 0) return null;

  return (
    <Collapsible.Root defaultOpen={isRunning}>
      <div className="border-b border-hairline/70 pb-2">
        <Collapsible.Trigger className="group inline-flex min-h-6 items-center gap-1.5 rounded-sm text-xs text-secondary transition-colors hover:text-primary">
          <StatusDot tone={isRunning ? "sage" : "muted"} pulse={isRunning} />
          <span className="tabular-nums">
            {isRunning
              ? `正在思考与执行 · ${turn.durationLabel} · ${turn.processSteps.length} 步`
              : `思考与执行了 ${turn.durationLabel} · ${turn.processSteps.length} 步过程`}
          </span>
          <ChevronRight
            className="size-3.5 text-muted motion-chevron group-data-[panel-open]:rotate-90"
            aria-hidden="true"
          />
        </Collapsible.Trigger>
        <CollapsiblePanel className="mt-2 space-y-1.5 border-l border-hairline pl-3 text-xs text-secondary">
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
        </CollapsiblePanel>
      </div>
    </Collapsible.Root>
  );
}

export function AssistantTurnFooter({
  turn,
  branchCount,
  onFork,
  onRetry,
}: {
  readonly turn: PreviewTurn;
  readonly branchCount: number;
  readonly onFork: () => void;
  readonly onRetry: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isRunning = turn.status === "running";
  const canFork = !isRunning && turn.forkSupported !== false;
  const forkReason = isRunning
    ? "回答生成中，完成后可创建分支"
    : turn.forkDisabledReason ?? "当前模型暂不支持历史分叉";

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <div className="space-y-2 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex items-center gap-0.5">
          <Button
            size="iconSm"
            variant="ghost"
            aria-label="复制回答"
            title="复制回答"
            onClick={() => {
              void navigator.clipboard?.writeText(turn.assistantMarkdown).catch(() => undefined);
              setCopied(true);
            }}
          >
            {copied ? <Check className="size-3.5 text-sage" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          </Button>
          <Button
            size="iconSm"
            variant="ghost"
            aria-label="重试此轮"
            title="重试此轮"
            disabled={isRunning}
            onClick={onRetry}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </Button>
          <Popover.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <Popover.Trigger
              render={
                <Button size="iconSm" variant="ghost" aria-label="更多消息操作" title="更多操作" />
              }
            >
              <Ellipsis className="size-3.5" aria-hidden="true" />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner side="bottom" align="start" sideOffset={6} className="z-50">
                <Popover.Popup className={popoverSurfaceClass("w-52 p-1.5 text-xs")}>
                  <div className="px-2 py-1.5 font-mono-code text-[11px] text-muted tabular-nums">
                    {turn.timestampLabel}
                  </div>
                  <div className="my-1 h-px bg-hairline" />
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      setMenuOpen(false);
                      onRetry();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover disabled:opacity-50"
                  >
                    <RotateCcw className="size-3.5 text-secondary" aria-hidden="true" />
                    <span>重试</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canFork}
                    title={!canFork ? forkReason : undefined}
                    onClick={() => {
                      setMenuOpen(false);
                      onFork();
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-2">
                      <GitBranch className="size-3.5 text-secondary" aria-hidden="true" />
                      <span>创建对话分支</span>
                    </span>
                    <ChevronRight className="size-3 text-muted" aria-hidden="true" />
                  </button>
                  {!canFork && (
                    <p className="px-2 pt-0.5 pb-1 text-[11px] text-muted">{forkReason}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setDetailsOpen(prev => !prev);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover"
                  >
                    <Info className="size-3.5 text-secondary" aria-hidden="true" />
                    <span>{detailsOpen ? "收起运行详情" : "查看运行详情"}</span>
                  </button>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          {branchCount > 0 && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-hairline bg-subtle px-2 py-0.5 text-[11px] text-secondary tabular-nums">
              <GitBranch className="size-3" aria-hidden="true" />
              已派生 {branchCount} 个分支
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono-code text-[11px] text-muted tabular-nums">
          <span>{turn.modelLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{turn.durationLabel}</span>
        </div>
      </div>

      {detailsOpen && (
        <div className="space-y-1 rounded-lg border border-hairline bg-subtle/60 px-3 py-2 font-mono-code text-[11px]/5 text-secondary">
          <p>
            Run <span className="text-primary">{turn.runId}</span> · {turn.timestampLabel}
          </p>
          <p>
            {turn.runMeta.instanceId} · {turn.modelLabel} · {turn.runMeta.branch}
          </p>
          <p className="truncate text-muted">{turn.runMeta.checkoutRoot}</p>
        </div>
      )}
    </div>
  );
}
