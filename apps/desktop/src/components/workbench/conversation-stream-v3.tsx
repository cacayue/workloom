import { Collapsible } from "@base-ui/react/collapsible";
import {
  AlertCircle,
  ArrowUpRight,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CornerUpRight,
  Eye,
  FilePenLine,
  GitBranch,
  Globe,
  ListChecks,
  LoaderCircle,
  Paperclip,
  Pencil,
  RotateCcw,
  Search,
  Square,
  Terminal,
  Undo2,
  Users,
  Wrench,
  X,
} from "lucide-react";
import {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import type { LivePlan, ThreadToolCall } from "@workloom/contracts";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { Dialog } from "@/components/ui/dialog";
import { Tooltip } from "@/components/ui/tooltip";
import { CollapsibleUserBubble } from "@/features/thread/assistant-turn-footer";
import { CopyText } from "@/features/thread/code-block";
import { CommandReading } from "@/features/thread/command-reading";
import { ComposerControl } from "@/features/thread/composer-control";
import { ComposerPrimaryAction } from "@/features/thread/composer-primary-action";
import {
  formatPromptFragmentsText,
  resolveExactPromptFragments,
} from "@/features/thread/composer-review";
import { MarkdownLinks } from "@/features/thread/markdown-links";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { canReviseQueued } from "@/features/thread/queue-actions";
import type { QueueTrayItem } from "@/features/thread/queue-tray";
import { actionLabel } from "@/features/thread/review-actions";
import {
  TurnActionMenu,
  TurnArtifactList,
  TurnReadingFrame,
  type TurnArtifactItem,
  type TurnMenuItem,
} from "@/features/thread/turn-reading-layout";
import { WorkingTime } from "@/features/thread/turn-run-details";
import { cn } from "@/lib/cn";
import "./conversation-stream-v3.css";

type ConversationTurnV3Status =
  | "thinking"
  | "running"
  | "completed"
  | "stopped"
  | "failed";

interface TurnInlineLink {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
  readonly onOpen?: ((trigger: HTMLButtonElement) => void) | undefined;
}

export interface ConversationTurnV3Data {
  readonly id: string;
  readonly threadId: string;
  readonly userPrompt?: string | undefined;
  readonly status: ConversationTurnV3Status;
  /** Fixed elapsed text (e.g. "工作了 35 秒", "4 秒", "运行失败 · 18 秒"). */
  readonly durationLabel: string;
  /** ISO start time for live ticking while `status` is `thinking` or `running`. */
  readonly startedAt?: string | undefined;
  /** Live human-readable status announcement shown directly under the timing line. */
  readonly announcement?: string | undefined;
  /** Brief label while `status === "thinking"`. */
  readonly thinkingText?: string | undefined;
  readonly plan?: LivePlan | undefined;
  /** Optional concise note shown only inside the expanded trace (e.g. unknown file count). */
  readonly traceSummaryNote?: string | undefined;
  readonly toolCalls?: readonly ThreadToolCall[] | undefined;
  /** Active tool call rendered simultaneously below the task plan while running. */
  readonly currentTool?: ThreadToolCall | undefined;
  /** Uncollapsed answer body rendered in full. */
  readonly markdown?: string | undefined;
  /** Optional known workspace file paths forwarded to `MessageMarkdown` for `InlineFileChip` resolution. */
  readonly knownFiles?: readonly string[] | undefined;
  /** Optional honest caution note under answer body. */
  readonly warning?: string | undefined;
  /** Honest failure message when `status === "failed"`. */
  readonly errorMessage?: string | undefined;
  /** Inline verifiable artifact links rendered once below the answer body (no borders). */
  readonly inlineLinks?: readonly TurnInlineLink[] | undefined;
  /** Verifiable turn artifacts rendered without top/bottom divider lines. */
  readonly artifacts?: readonly TurnArtifactItem[] | undefined;
  /** Optional live member verification progress disclosure shown once under artifacts. */
  readonly memberProgress?: ReactNode;
  readonly time?: string | undefined;
  readonly copyText?: string | undefined;
  readonly canResume?: boolean | undefined;
  readonly canRetry?: boolean | undefined;
  /** Instruction preview shown inside the resume confirmation dialog. */
  readonly originalInstruction?: string | undefined;
  readonly hasDetails?: boolean | undefined;
  readonly moreActions?: readonly TurnMenuItem[] | undefined;
}

const TOOL_ICONS = {
  read: Eye,
  edit: FilePenLine,
  command: Terminal,
  search: Search,
  web: Globe,
  mcp: Wrench,
  other: Wrench,
} as const;

function hasToolDetail(call: ThreadToolCall): boolean {
  const detail = call.detail;
  if (!detail) return false;
  return Boolean(
    detail.command?.trim() ||
      detail.inputSummary?.trim() ||
      detail.output?.trim() ||
      detail.diff?.trim() ||
      detail.errorSummary?.trim() ||
      detail.additions !== undefined ||
      detail.deletions !== undefined ||
      detail.exitCode !== undefined ||
      detail.files?.length,
  );
}

function ToolCallDetailBody({ call }: { call: ThreadToolCall }) {
  const { t } = useTranslation("workbench");
  const detail = call.detail;
  if (!detail) return null;
  const isCommand = call.actionKind === "command" || detail.command !== undefined;

  return (
    <div className="my-1 ml-[86px] space-y-1.5 rounded-lg bg-subtle px-3 py-2 text-xs text-secondary max-[480px]:ml-0">
      {detail.inputSummary && (
        <p data-i18n-preserve className="text-secondary">
          <span className="text-muted">{t("processInputLabel")}</span>
          {detail.inputSummary}
        </p>
      )}
      {isCommand ? (
        <CommandReading detail={detail} status={call.status} />
      ) : (
        <>
          {detail.errorSummary && (
            <p className="text-danger">
              {t("processErrorSummary")}: <span data-i18n-preserve>{detail.errorSummary}</span>
            </p>
          )}
          {detail.outputTruncated && <p className="text-muted">{t("processOutputTail")}</p>}
          {detail.output && (
            <pre
              data-i18n-preserve
              className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono-code text-[11px] text-primary"
            >
              {detail.output}
            </pre>
          )}
        </>
      )}
      {(detail.additions !== undefined || detail.deletions !== undefined) && (
        <p className="font-mono-code tabular-nums">
          {detail.additions !== undefined && (
            <span className="text-sage">+{detail.additions}</span>
          )}
          {detail.additions !== undefined && detail.deletions !== undefined && " "}
          {detail.deletions !== undefined && (
            <span className="text-danger">−{detail.deletions}</span>
          )}
        </p>
      )}
      {detail.files?.map((file) => (
        <p key={file.path} className="break-all font-mono-code text-[11px] text-primary">
          {file.path}
        </p>
      ))}
      {detail.diff && (
        <pre
          data-i18n-preserve
          className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono-code text-[11px] text-secondary"
        >
          {detail.diff}
        </pre>
      )}
      {!isCommand && detail.exitCode !== undefined && (
        <p className={cn("tabular-nums", detail.exitCode !== 0 ? "text-danger" : "text-muted")}>
          {t("exitCode", { code: detail.exitCode })}
        </p>
      )}
    </div>
  );
}

function PlanList({ plan }: { plan: LivePlan }) {
  return (
    <ol className="space-y-1 text-[13px] text-secondary">
      {plan.map((item, index) => (
        <li key={`${index}:${item.step}`} className="flex items-start gap-2">
          <span
            aria-hidden="true"
            className={cn(
              "mt-0.5 w-4 shrink-0 text-center text-xs leading-4",
              item.status === "completed"
                ? "text-sage"
                : item.status === "inProgress"
                  ? "text-blue"
                  : "text-muted",
            )}
          >
            {item.status === "completed" ? "✓" : item.status === "inProgress" ? "◉" : "○"}
          </span>
          <span
            className={cn(
              "min-w-0 break-words",
              item.status === "completed" ? "text-secondary" : "text-primary",
            )}
          >
            {item.step}
          </span>
        </li>
      ))}
    </ol>
  );
}

function LivePlanDisclosure({ plan }: { plan: LivePlan }) {
  const [open, setOpen] = useState(false);
  const done = plan.filter((item) => item.status === "completed").length;
  const active = plan.find((item) => item.status === "inProgress") ?? plan.find((item) => item.status === "pending");

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="my-1.5">
      <Collapsible.Trigger className="group inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-md py-0.5 text-left text-[13px] text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue">
        <ListChecks className="size-4 shrink-0" aria-hidden="true" />
        <span className="shrink-0 tabular-nums">
          任务 {done}/{plan.length}
        </span>
        {active && (
          <span className="min-w-0 truncate">· {active.step}</span>
        )}
        <ChevronRight
          className={cn(
            "size-3.5 shrink-0 transition-transform motion-reduce:transition-none",
            open && "rotate-90",
          )}
          aria-hidden="true"
        />
      </Collapsible.Trigger>
      <CollapsiblePanel className="mt-1.5 pl-6">
        <PlanList plan={plan} />
      </CollapsiblePanel>
    </Collapsible.Root>
  );
}

function CurrentToolRow({ call }: { call: ThreadToolCall }) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const Icon = TOOL_ICONS[call.actionKind ?? "other"];
  const label = actionLabel(call, t);
  const expandable = hasToolDetail(call);

  if (!expandable) {
    return (
      <div className="flex min-h-7 items-center gap-2 py-0.5 text-[13px] text-muted">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span data-i18n-preserve className="min-w-0 truncate" title={label}>
          {label}
        </span>
      </div>
    );
  }

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="my-0.5">
      <Collapsible.Trigger className="group inline-flex min-h-7 max-w-full cursor-pointer items-center gap-2 rounded-md py-0.5 text-left text-[13px] text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span data-i18n-preserve className="min-w-0 truncate" title={label}>
          {label}
        </span>
        <ChevronRight
          className={cn(
            "size-3.5 shrink-0 transition-transform motion-reduce:transition-none",
            open && "rotate-90",
          )}
          aria-hidden="true"
        />
      </Collapsible.Trigger>
      <CollapsiblePanel>
        <ToolCallDetailBody call={call} />
      </CollapsiblePanel>
    </Collapsible.Root>
  );
}

function AlignedStepRow({
  stepNumber,
  call,
}: {
  stepNumber: number;
  call: ThreadToolCall;
}) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const label = actionLabel(call, t);
  const expandable = hasToolDetail(call);

  const statusIcon =
    call.status === "failed" ? (
      <AlertCircle className="size-3.5 shrink-0 text-danger" aria-label="失败" />
    ) : call.status === "running" ? (
      <LoaderCircle
        className="size-3.5 shrink-0 text-sage motion-safe:animate-spin"
        aria-label="运行中"
      />
    ) : call.status === "declined" ? (
      <Square className="size-3 shrink-0 text-muted" aria-label="已停止" />
    ) : (
      <Check className="size-3.5 shrink-0 text-muted" aria-label="已完成" />
    );

  const cells = (
    <>
      <span className="flex w-[18px] items-center justify-center">{statusIcon}</span>
      <span className="w-[60px] shrink-0 whitespace-nowrap tabular-nums text-muted">
        第 {stepNumber} 步
      </span>
      <span
        data-i18n-preserve
        className="min-w-0 truncate text-left text-primary"
        title={label}
      >
        {label}
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
        {call.status === "failed" && !expandable && (
          <span className="whitespace-nowrap">无原始日志</span>
        )}
        {expandable && (
          <ChevronRight
            className={cn(
              "size-3.5 transition-transform motion-reduce:transition-none",
              open && "rotate-90",
            )}
            aria-hidden="true"
          />
        )}
      </span>
    </>
  );

  if (!expandable) {
    return (
      <div
        data-v3-step={stepNumber}
        className="grid grid-cols-[18px_60px_minmax(0,1fr)_auto] items-center gap-x-2 py-1 text-[13px]"
      >
        {cells}
      </div>
    );
  }

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <Collapsible.Trigger
        data-v3-step={stepNumber}
        className="grid w-full cursor-pointer grid-cols-[18px_60px_minmax(0,1fr)_auto] items-center gap-x-2 rounded-md py-1 text-[13px] transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
      >
        {cells}
      </Collapsible.Trigger>
      <CollapsiblePanel>
        <ToolCallDetailBody call={call} />
      </CollapsiblePanel>
    </Collapsible.Root>
  );
}

/**
 * Shared single-turn V3.1 component for both main conversations and member follow-ups.
 * Keeps timing strictly at the top with a single hairline underneath, shows announcement,
 * task plan, and active tool simultaneously while running, leaves answer body uncollapsed,
 * omits borders around artifacts, and reveals secondary actions without layout shift.
 */
export function ConversationTurnV3({
  turn,
  variant = "main",
  deniedFilePaths,
  onOpenDetails,
  onOpenFile,
  onResumeConfirm,
  onRetry,
  onFork,
  onUndo,
  className,
}: {
  turn: ConversationTurnV3Data;
  variant?: "main" | "member" | undefined;
  deniedFilePaths?: readonly string[] | undefined;
  onOpenDetails?: ((trigger?: HTMLButtonElement | null) => void) | undefined;
  onOpenFile?:
    | ((target: {
        path: string;
        threadId: string;
        line?: number | undefined;
        trigger?: HTMLButtonElement | null | undefined;
      }) => void)
    | undefined;
  onResumeConfirm?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  onFork?: (() => void) | undefined;
  onUndo?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [traceOpen, setTraceOpen] = useState(false);
  const [resumeDialogOpen, setResumeDialogOpen] = useState(false);
  const resumeTriggerRef = useRef<HTMLButtonElement>(null);
  const lastFileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const proseRef = useRef<HTMLDivElement>(null);
  const parentLinks = useContext(MarkdownLinks);

  useLayoutEffect(() => {
    const container = proseRef.current;
    if (!container) return;
    const deniedSet = new Set(
      (deniedFilePaths ?? []).map((item) =>
        item.trim().replaceAll("\\", "/").replace(/^\.\//, "").replace(/:\d+(?::\d+)?$/, ""),
      ),
    );
    for (const node of container.querySelectorAll<HTMLElement>("[data-file-reference]")) {
      const rawTitle = (node.getAttribute("title") ?? "")
        .trim()
        .replaceAll("\\", "/")
        .replace(/^\.\//, "")
        .replace(/:\d+(?::\d+)?$/, "");
      if (rawTitle && deniedSet.has(rawTitle)) {
        node.setAttribute("data-auth-expired", "true");
      } else {
        node.removeAttribute("data-auth-expired");
      }
    }
  }, [deniedFilePaths, turn.markdown]);

  const markdownLinksValue = useMemo(
    () =>
      onOpenFile
        ? {
            ...parentLinks,
            threadKey: turn.threadId,
            open: (path: string, threadId: string, line?: number) => {
              onOpenFile({
                path,
                threadId: threadId || turn.threadId,
                ...(line !== undefined ? { line } : {}),
                trigger: lastFileTriggerRef.current,
              });
            },
          }
        : parentLinks,
    [parentLinks, onOpenFile, turn.threadId],
  );

  const isLive = turn.status === "thinking" || turn.status === "running";
  const isCompleted = turn.status === "completed";
  const isStopped = turn.status === "stopped";
  const isFailed = turn.status === "failed";

  const plan = turn.plan ?? [];
  const toolCalls = turn.toolCalls ?? [];
  const failedStepCount = toolCalls.filter((call) => call.status === "failed").length;
  const completedPlanCount = plan.filter((item) => item.status === "completed").length;
  const hasTrace =
    !isLive &&
    !isStopped &&
    (plan.length > 0 ||
      toolCalls.length > 0 ||
      Boolean(turn.traceSummaryNote) ||
      Boolean(turn.hasDetails));

  const timingText = isLive ? (
    <>
      <StatusDot tone="sage" pulse />
      <span className="tabular-nums">
        {turn.startedAt ? (
          <>
            已工作 <WorkingTime compact start={turn.startedAt} />
          </>
        ) : (
          turn.durationLabel
        )}
      </span>
    </>
  ) : isStopped ? (
    <span className="tabular-nums">已取消 · {turn.durationLabel}</span>
  ) : isFailed ? (
    <>
      <StatusDot tone="danger" />
      <span className="tabular-nums">{turn.durationLabel}</span>
    </>
  ) : (
    <span className="tabular-nums">{turn.durationLabel}</span>
  );

  const headerNode = (
    <header className="mb-2.5 flex min-h-[28px] items-center gap-2 border-b border-hairline pb-2 text-[13px] text-muted">
      {hasTrace ? (
        <button
          type="button"
          data-v3-trace-toggle=""
          aria-expanded={traceOpen}
          onClick={() => setTraceOpen((prev) => !prev)}
          className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 rounded-md py-0.5 text-left text-[13px] text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
        >
          {timingText}
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 transition-transform motion-reduce:transition-none",
              traceOpen && "rotate-90",
            )}
            aria-hidden="true"
          />
        </button>
      ) : (
        <span className="inline-flex min-h-6 items-center gap-2 py-0.5 text-[13px] text-muted">
          {timingText}
        </span>
      )}
    </header>
  );

  const menuItems: TurnMenuItem[] = [
    ...(turn.moreActions ?? []),
    ...(onOpenDetails
      ? [
          {
            id: "run-details",
            label: "运行详情",
            icon: <ArrowUpRight className="size-3.5 text-secondary" aria-hidden="true" />,
            onSelect: (trigger: HTMLButtonElement | null) => onOpenDetails(trigger),
          },
        ]
      : []),
  ];

  const traceNode = hasTrace ? (
    <Collapsible.Root open={traceOpen} onOpenChange={setTraceOpen}>
      <CollapsiblePanel className="mb-4 space-y-2.5 pt-0.5 text-[13px] text-muted">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {plan.length > 0 ? (
            <span className="tabular-nums">
              {isFailed ? "任务中断" : completedPlanCount < plan.length ? "主任务进度" : "任务已完成"} · {completedPlanCount}/{plan.length}
            </span>
          ) : toolCalls.length > 0 ? (
            <span className="tabular-nums">共 {toolCalls.length} 步调用</span>
          ) : null}
          {failedStepCount > 0 && (
            <span className="tabular-nums text-danger">· {failedStepCount} 步失败</span>
          )}
          {turn.traceSummaryNote && (
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {(plan.length > 0 || toolCalls.length > 0) && "· "}
              {turn.traceSummaryNote}
            </span>
          )}
        </div>
        {plan.length > 0 && <PlanList plan={plan} />}
        {toolCalls.length > 0 && (
            <div className="min-w-0 space-y-0.5">
              {toolCalls.map((call, index) => (
                <AlignedStepRow
                  key={`${call.attemptId ?? ""}:${call.toolCallId}:${index}`}
                  stepNumber={index + 1}
                  call={call}
                />
              ))}
            </div>
        )}
        {onOpenDetails && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={(event) => onOpenDetails(event.currentTarget)}
              className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-1 text-[13px] font-medium text-sage transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
            >
              <span>查看完整运行详情</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        )}
      </CollapsiblePanel>
    </Collapsible.Root>
  ) : null;

  const processNode = (
    <>
      {headerNode}
      {turn.status === "thinking" && (
        <div className="flex items-center gap-2 py-1 text-[13.5px] text-muted">
          <Brain className="size-4 shrink-0" aria-hidden="true" />
          <span>{turn.thinkingText ?? "正在思考"}</span>
        </div>
      )}
      {turn.status === "running" && (
        <div className="space-y-1.5">
          {turn.announcement && (
            <p className="text-[14px] leading-[1.7] text-primary [overflow-wrap:anywhere]">
              {turn.announcement}
            </p>
          )}
          {plan.length > 0 && <LivePlanDisclosure plan={plan} />}
          {turn.currentTool && <CurrentToolRow call={turn.currentTool} />}
        </div>
      )}
      {traceNode}
      {isStopped && (
        <div className="flex flex-wrap items-center gap-2 py-1">
          {turn.canResume !== false && onResumeConfirm && (
            <button
              ref={resumeTriggerRef}
              type="button"
              data-v3-resume=""
              onClick={() => setResumeDialogOpen(true)}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[13.5px] font-medium text-sage transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
            >
              继续上次运行
            </button>
          )}
          {onOpenDetails && (
            <button
              type="button"
              onClick={(event) => onOpenDetails(event.currentTarget)}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[13px] text-muted transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
            >
              <span>运行详情</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {isFailed && (
        <div className="space-y-2.5 py-1">
          {turn.errorMessage && (
            <p className="border-l-2 border-danger pl-3 text-[13.5px] leading-6 text-danger [overflow-wrap:anywhere]">
              {turn.errorMessage}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {turn.canRetry !== false && onRetry && (
              <button
                type="button"
                data-v3-retry=""
                onClick={onRetry}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[13.5px] font-medium text-sage transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
              >
                <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                <span>重试</span>
              </button>
            )}
            {onOpenDetails && (
              <button
                type="button"
                onClick={(event) => onOpenDetails(event.currentTarget)}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[13px] text-muted transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
              >
                <span>运行详情</span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  const answerNode = turn.markdown ? (
    <div
      ref={proseRef}
      onClickCapture={(event) => {
        const btn =
          event.target instanceof Element
            ? event.target.closest<HTMLButtonElement>("button[data-file-link]")
            : null;
        if (btn) lastFileTriggerRef.current = btn;
      }}
      className={cn(
        "reply-prose v3-turn-prose min-w-0 max-w-full text-[14px] leading-[1.75] text-primary [--reply-measure:100%] [overflow-wrap:anywhere]",
        "[&>*]:min-w-0 [&>*]:max-w-full",
        "[&_p]:min-w-0 [&_p]:[overflow-wrap:anywhere]",
        "[&_li]:min-w-0 [&_li]:[overflow-wrap:anywhere]",
        "[&_ol]:min-w-0 [&_ol]:max-w-full [&_ul]:min-w-0 [&_ul]:max-w-full",
        "[&_a]:[overflow-wrap:anywhere]",
        "[&_code]:whitespace-normal [&_code]:[overflow-wrap:break-word] [&_code]:[word-break:normal]",
        "[&_pre_code]:whitespace-pre [&_pre_code]:[overflow-wrap:normal] [&_pre_code]:[word-break:normal]",
        turn.status === "running" && "mt-3",
      )}
    >
      <MarkdownLinks.Provider value={markdownLinksValue}>
        <MessageMarkdown
          text={turn.markdown}
          threadId={turn.threadId}
          files={turn.knownFiles ?? []}
        />
      </MarkdownLinks.Provider>
      {turn.warning && (
        <p className="mt-2.5 border-l-2 border-amber pl-3 text-xs leading-5 text-amber">
          {turn.warning}
        </p>
      )}
    </div>
  ) : null;

  const hasInlineLinks = isCompleted && Boolean(turn.inlineLinks?.length);
  const hasArtifacts = isCompleted && Boolean(turn.artifacts?.length);
  const artifactsNode =
    hasInlineLinks || hasArtifacts || turn.memberProgress ? (
      <div className="min-w-0">
        {hasInlineLinks && (
          <div
            aria-label="本轮成果链接"
            className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px]"
          >
            {turn.inlineLinks!.map((link) => (
              <button
                key={link.id}
                type="button"
                disabled={link.disabled || !link.onOpen}
                onClick={(event) => link.onOpen?.(event.currentTarget)}
                className="inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1 rounded-md text-left font-medium text-sage transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{link.label}</span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
        {hasArtifacts && (
          <TurnArtifactList
            ariaLabel="本轮成果"
            className="-mx-1 mt-2.5 divide-y-0 border-y-0"
            items={turn.artifacts!}
          />
        )}
        {turn.memberProgress && <div className="mt-3 min-w-0">{turn.memberProgress}</div>}
      </div>
    ) : null;

  const footerNode = isCompleted ? (
    <footer
      data-v3-turn-footer=""
      className="mt-1.5 flex h-8 items-center gap-0.5 text-xs text-muted opacity-0 transition-opacity duration-150 group-hover/turn:opacity-100 group-focus-within/turn:opacity-100 group-has-[button[aria-expanded=true]]/turn:opacity-100 [@media(hover:none)]:opacity-100 motion-reduce:transition-none"
    >
      <span className="-ml-1 inline-flex items-center gap-0.5">
        <CopyText
          text={turn.copyText ?? turn.markdown ?? ""}
          label={t("streamCopyMessage")}
        />
        {onFork && (
          <Button
            native
            size="iconSm"
            variant="ghost"
            aria-label="分支"
            title="从此处分支"
            className="text-muted hover:text-primary"
            onClick={onFork}
          >
            <GitBranch className="size-3.5" aria-hidden="true" />
          </Button>
        )}
        {onUndo && (
          <Button
            native
            size="iconSm"
            variant="ghost"
            aria-label="撤销"
            title="撤销"
            className="text-muted hover:text-primary"
            onClick={onUndo}
          >
            <Undo2 className="size-3.5" aria-hidden="true" />
          </Button>
        )}
        {menuItems.length > 0 && (
          <TurnActionMenu ariaLabel="更多消息操作" items={menuItems} />
        )}
      </span>
      {turn.time && (
        <time className="ml-2 shrink-0 tabular-nums text-muted">{turn.time}</time>
      )}
    </footer>
  ) : null;

  return (
    <>
      <article
        className={cn("group/turn min-w-0", className)}
        data-turn-v3={turn.id}
        data-turn-status={turn.status}
        data-turn-variant={variant}
      >
        {turn.userPrompt && (
          <div className="mb-7">
            <CollapsibleUserBubble entryId={`q-${turn.id}`} source={turn.userPrompt}>
              <p className="whitespace-pre-wrap text-[14px] leading-6 text-primary [overflow-wrap:anywhere]">
                {turn.userPrompt}
              </p>
            </CollapsibleUserBubble>
          </div>
        )}

        <TurnReadingFrame
          dataTurnId={turn.id}
          dataTurnVariant={variant}
          process={processNode}
          answer={answerNode}
          artifacts={artifactsNode}
          footer={footerNode}
        />
      </article>

      {isStopped && onResumeConfirm && (
        <Dialog
          open={resumeDialogOpen}
          title="继续上次运行？"
          finalFocus={() => resumeTriggerRef.current ?? true}
          onOpenChange={setResumeDialogOpen}
        >
          <div className="space-y-3 text-sm text-secondary">
            <p className="leading-6">
              将按上一轮指令另起一次运行。当前草稿与待发队列保留原样，不会发送。
            </p>
            {turn.originalInstruction && (
              <blockquote className="rounded-lg bg-subtle px-3 py-2 text-[13px] leading-5 text-primary [overflow-wrap:anywhere]">
                {turn.originalInstruction}
              </blockquote>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="outline"
                size="md"
                onClick={() => setResumeDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                variant="ink"
                size="md"
                onClick={() => {
                  setResumeDialogOpen(false);
                  onResumeConfirm();
                }}
              >
                确认继续
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

/**
 * Weak-surface pending queue strip with 8px spacing between items and composer.
 * Preserves edit, remove, reorder, and immediate steer actions without outer borders.
 */
export function QueuedMessagesV3({
  items,
  canSteer,
  busy = false,
  editingInputId = null,
  onEdit,
  onCancelEdit,
  onReorder,
  onCancel,
  onPromoteToSteer,
  className,
}: {
  items: readonly QueueTrayItem[];
  canSteer: boolean;
  busy?: boolean | undefined;
  editingInputId?: string | null | undefined;
  onEdit?: ((inputId: string) => void) | undefined;
  onCancelEdit?: (() => void) | undefined;
  onReorder?: ((inputId: string, nextIndex: number) => void) | undefined;
  onCancel?: ((inputId: string) => void) | undefined;
  onPromoteToSteer?: ((inputId: string) => void) | undefined;
  className?: string | undefined;
}) {
  if (items.length === 0) return null;

  return (
    <ol
      aria-label="待发队列"
      data-v3-queue=""
      className={cn("mb-2 flex flex-col gap-2", className)}
    >
      {items.map((item, index) => {
        const canRevise = canReviseQueued(item);
        const isEditing = editingInputId === item.id;
        const isFirst = index === 0;
        const isLast = index === items.length - 1;
        const fragments = resolveExactPromptFragments(item, item.prompt);
        const displayPrompt = fragments ? formatPromptFragmentsText(fragments) : item.prompt;
        const steerDisabled =
          busy || !canSteer || !canRevise || Boolean(item.steerDisabledReason);

        return (
          <li
            key={item.id}
            data-v3-queue-item={item.id}
            data-editing={isEditing ? "true" : undefined}
            className={cn(
              "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-subtle px-3 py-1.5 text-[13px] text-primary",
              isEditing && "bg-draft ring-1 ring-amber/30",
            )}
          >
            <span
              className={cn(
                "shrink-0 text-xs tabular-nums",
                isEditing ? "font-medium text-amber" : "text-muted",
              )}
            >
              {isEditing ? "编辑中" : `待发 ${index + 1}`}
            </span>

            <span
              className="min-w-[120px] flex-1 truncate text-primary"
              title={displayPrompt}
            >
              {displayPrompt}
            </span>

            {item.attachmentCount != null && item.attachmentCount > 0 && (
              <Badge tone="neutral">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Paperclip className="size-3" aria-hidden="true" />
                  {item.attachmentCount}
                </span>
              </Badge>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              {isEditing ? (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={busy}
                  onClick={onCancelEdit}
                  className="text-secondary hover:text-primary"
                >
                  取消编辑
                </Button>
              ) : (
                <>
                  {onPromoteToSteer && canRevise && (
                    <Tooltip
                      content={
                        item.steerDisabledReason ??
                        (canSteer ? "插话（立即插入）" : "当前状态暂不支持插话")
                      }
                      side="top"
                    >
                      <span className="inline-flex">
                        <Button
                          size="iconSm"
                          variant="ghost"
                          disabled={steerDisabled}
                          aria-label={`插话：${displayPrompt}`}
                          className="text-muted hover:text-sage"
                          onClick={() => onPromoteToSteer(item.id)}
                        >
                          <CornerUpRight className="size-3.5" aria-hidden="true" />
                        </Button>
                      </span>
                    </Tooltip>
                  )}
                  {onEdit && canRevise && (
                    <Tooltip content="编辑" side="top">
                      <span className="inline-flex">
                        <Button
                          size="iconSm"
                          variant="ghost"
                          disabled={busy || Boolean(editingInputId)}
                          aria-label={`编辑：${displayPrompt}`}
                          className="text-muted hover:text-primary"
                          onClick={() => onEdit(item.id)}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </Button>
                      </span>
                    </Tooltip>
                  )}
                  {onReorder && (
                    <>
                      <Tooltip content="上移" side="top">
                        <span className="inline-flex">
                          <Button
                            size="iconSm"
                            variant="ghost"
                            disabled={busy || isFirst || item.targetRunId != null}
                            aria-label={`上移：${displayPrompt}`}
                            className="text-muted hover:text-primary"
                            onClick={() => onReorder(item.id, index - 1)}
                          >
                            <ChevronUp className="size-3.5" aria-hidden="true" />
                          </Button>
                        </span>
                      </Tooltip>
                      <Tooltip content="下移" side="top">
                        <span className="inline-flex">
                          <Button
                            size="iconSm"
                            variant="ghost"
                            disabled={busy || isLast || item.targetRunId != null}
                            aria-label={`下移：${displayPrompt}`}
                            className="text-muted hover:text-primary"
                            onClick={() => onReorder(item.id, index + 1)}
                          >
                            <ChevronDown className="size-3.5" aria-hidden="true" />
                          </Button>
                        </span>
                      </Tooltip>
                    </>
                  )}
                  {onCancel && (
                    <Tooltip content="移除" side="top">
                      <span className="inline-flex">
                        <Button
                          size="iconSm"
                          variant="ghost"
                          disabled={busy || item.targetRunId != null}
                          aria-label={`移除：${displayPrompt}`}
                          className="text-muted hover:text-danger"
                          onClick={() => onCancel(item.id)}
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </Button>
                      </span>
                    </Tooltip>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Shared V3.1 composer box. While executing, Stop and Queue coexist cleanly inside the
 * composer toolbar whenever draft text is present—with no extra running status bar.
 */
export function ConversationComposerV3({
  value,
  onChange,
  live,
  stopping = false,
  canSteer = false,
  editingQueueId = null,
  placeholder = "输入指令或问题，@ 引用文件，/ 输入命令",
  ariaLabel = "输入消息",
  contextLabel,
  modelLabel,
  footerMeta,
  disabled = false,
  textareaRef: externalTextareaRef,
  onSubmit,
  onStop,
  onQueue,
  onSteer,
  onAttach,
  onCancelEdit,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  live: boolean;
  stopping?: boolean | undefined;
  canSteer?: boolean | undefined;
  editingQueueId?: string | null | undefined;
  placeholder?: string | undefined;
  ariaLabel?: string | undefined;
  contextLabel?: string | undefined;
  modelLabel?: string | undefined;
  footerMeta?: ReactNode;
  disabled?: boolean | undefined;
  textareaRef?: RefObject<HTMLTextAreaElement | null> | undefined;
  onSubmit: () => void;
  onStop: () => void;
  onQueue: () => void;
  onSteer?: (() => void) | undefined;
  onAttach?: (() => void) | undefined;
  onCancelEdit?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalTextareaRef ?? internalRef;
  const hasDraft = value.trim().length > 0;

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "44px";
    el.style.height = `${Math.min(150, Math.max(44, el.scrollHeight))}px`;
  }, [value, textareaRef]);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (disabled) return;
    if (editingQueueId) {
      if (hasDraft) onSubmit();
      return;
    }
    if (live) {
      if (!hasDraft) return;
      if ((event.metaKey || event.ctrlKey) && canSteer && onSteer) {
        onSteer();
      } else {
        onQueue();
      }
      return;
    }
    if (hasDraft) onSubmit();
  }

  return (
    <div className={cn("min-w-0", className)}>
      <div
        data-v3-composer=""
        className="rounded-[19px] border border-strong bg-surface px-3.5 pt-3 pb-2.5 shadow-composer transition-colors focus-within:border-primary/70"
      >
        <textarea
          ref={textareaRef}
          rows={1}
          disabled={disabled}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className="block min-h-[44px] max-h-[150px] w-full resize-none bg-transparent text-[14px] leading-6 text-primary placeholder:text-muted focus:outline-none disabled:opacity-60"
        />
        <div
          data-composer-footer=""
          tabIndex={-1}
          className="flex items-center gap-1.5 pt-1 text-[13px] text-muted focus:outline-none"
        >
          {onAttach && (
            <ComposerControl
              size="xs"
              aria-label="附件"
              disabled={disabled}
              onClick={onAttach}
            >
              <Paperclip className="size-3.5" aria-hidden="true" />
            </ComposerControl>
          )}
          {contextLabel && (
            <span className="hidden min-w-0 items-center gap-1.5 truncate text-[13px] text-muted min-[600px]:inline-flex">
              <Users className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{contextLabel}</span>
            </span>
          )}
          <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5">
            {modelLabel && (
              <span className="max-w-[160px] truncate text-[12px] text-muted min-[600px]:max-w-none min-[600px]:text-[13px]">
                {modelLabel}
              </span>
            )}
            {editingQueueId ? (
              <>
                {onCancelEdit && (
                  <Button size="xs" variant="ghost" onClick={onCancelEdit}>
                    取消
                  </Button>
                )}
                <ComposerPrimaryAction
                  mode="edit_save"
                  type="button"
                  onAction={() => {
                    if (hasDraft) onSubmit();
                  }}
                />
              </>
            ) : live ? (
              <>
                <ComposerPrimaryAction
                  mode={stopping ? "stop_cooldown" : "stop"}
                  stopping={stopping}
                  type="button"
                  onAction={onStop}
                />
                {hasDraft && (
                  <ComposerPrimaryAction
                    mode="queue"
                    type="button"
                    canSteer={canSteer}
                    onAction={(inverted) => {
                      if (inverted && canSteer && onSteer) {
                        onSteer();
                      } else {
                        onQueue();
                      }
                    }}
                  />
                )}
              </>
            ) : (
              <ComposerPrimaryAction
                mode="send"
                type="button"
                onAction={() => {
                  if (hasDraft) onSubmit();
                }}
              />
            )}
          </div>
        </div>
      </div>

      {footerMeta && (
        <div className="flex min-h-[28px] items-center gap-1.5 px-1 pt-1.5 pb-1 text-[12px] text-muted">
          {footerMeta}
        </div>
      )}
    </div>
  );
}

/**
 * Shared V3.1 conversation frame composing scrollable turns, persistent pending approval dock
 * (never folded into history), weak-surface queue strip, and unified composer.
 */
export function ConversationStreamV3({
  turns,
  pendingDock,
  queue,
  composer,
  header,
  backgroundInert = false,
  className,
}: {
  turns: ReactNode;
  pendingDock?: ReactNode;
  queue?: ReactNode;
  composer: ReactNode;
  header?: ReactNode;
  backgroundInert?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <div
      inert={backgroundInert}
      className={cn(
        "@container flex h-full min-h-0 flex-col bg-surface text-sm text-primary",
        className,
      )}
    >
      {header}
      <main className="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col px-4 min-[600px]:px-6">
        <div className="min-h-0 flex-1 overflow-y-auto pt-5 pb-3 min-[600px]:pt-7">
          {turns}
        </div>
        <div className="shrink-0 pt-1">
          {pendingDock}
          {queue}
          {composer}
        </div>
      </main>
    </div>
  );
}
