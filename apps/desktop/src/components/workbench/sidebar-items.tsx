import { Check, LoaderCircle, SquarePen, Terminal, Undo2, X } from "lucide-react";
import type { ThreadSummary } from "@workloom/contracts";
import type { DraftSession } from "@/features/thread/draft-store";
import { threadStatus, threadTitle, type ThreadContext } from "@/features/thread/thread-index";
import { cn } from "@/lib/cn";
import { StatusDot } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { ProjectBadge } from "./project-badge";

const relativeTime = new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto", style: "narrow" });

function formatTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  if (minutes < 1440) return relativeTime.format(-Math.floor(minutes / 60), "hour");
  return relativeTime.format(-Math.floor(minutes / 1440), "day");
}

const rowActionStyle = "absolute opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

function ThreadRightStatus({ thread, canSettle }: { thread: ThreadSummary; canSettle: boolean }) {
  if (thread.block?.kind === "needsReconciliation") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber">
        <StatusDot tone="amber" />
        <span>待核对</span>
      </span>
    );
  }
  if (thread.block?.kind === "threadBusy") {
    const running = thread.block.status === "running";
    return (
      <span className={cn("inline-flex shrink-0 items-center gap-1 text-[11px]", running ? "font-medium text-blue" : "text-secondary")}>
        <LoaderCircle className="size-3 motion-safe:animate-spin" aria-hidden="true" />
        <span>{running ? "运行中" : "排队中"}</span>
      </span>
    );
  }
  return (
    <time
      dateTime={thread.updatedAt}
      title={new Date(thread.updatedAt).toLocaleString()}
      className={cn(
        "shrink-0 font-mono-code text-[10.5px] text-muted",
        canSettle && "group-hover:opacity-0 group-focus-within:opacity-0 [@media(hover:none)]:opacity-0",
      )}
    >
      {formatTime(thread.updatedAt)}
    </time>
  );
}

export function DraftCard({ draft, title, project, projectId, active, onOpen, onDiscard }: {
  draft: DraftSession;
  title: string;
  project: string;
  projectId: string | null;
  active: boolean;
  onOpen: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="group relative">
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        aria-label={`草稿 · ${project} · ${title}`}
        title={title}
        onClick={onOpen}
        className={cn(
          "grid w-full grid-cols-[minmax(0,1fr)] gap-1 rounded-[10px] border border-draft-border bg-draft px-2.5 py-2 text-left transition-colors",
          "hover:bg-draft-hover",
          "aria-[current=true]:border-draft-border-active aria-[current=true]:bg-draft-active",
        )}
      >
        <span className={cn("flex w-full items-center gap-1.5 text-[11.5px]/4 text-secondary", !draft.pending && "pr-5")}>
          <SquarePen className="size-3 shrink-0 text-amber" strokeWidth={1.8} aria-hidden="true" />
          {projectId && <ProjectBadge projectId={projectId} name={project} compact />}
          <span className="min-w-0 truncate text-secondary">{project}</span>
          {draft.pending && <span className="shrink-0 text-[10.5px] text-amber">· 发送未确认</span>}
        </span>
        <span className="truncate text-[13px]/4.5 font-medium text-primary">
          {title}
        </span>
      </button>
      {!draft.pending && (
        <Tooltip content="丢弃草稿" side="right">
          <Button
            size="iconSm"
            aria-label={`丢弃草稿：${title}`}
            className={cn(rowActionStyle, "top-1.5 right-1.5 size-5 text-muted hover:text-primary")}
            onClick={onDiscard}
          >
            <X className="size-3" aria-hidden="true" />
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

export function ThreadRow({ thread, context, active, showProject, settling, open, onSettle }: {
  thread: ThreadSummary;
  context: ThreadContext | undefined;
  active: boolean;
  showProject: boolean;
  settling: boolean;
  open: (id: string) => void;
  onSettle: (id: string) => void;
}) {
  const title = threadTitle(thread);
  const project = context?.projectName ?? "无项目";
  const branch = context?.branch;
  const provider = thread.latestProvider;
  const status = threadStatus(thread);
  const contextLabel = showProject
    ? (thread.projectId ? (branch ? `${project} · ${branch}` : project) : "无项目")
    : (branch ?? (thread.worktreeId ? "Worktree 分支未知" : thread.projectId ? "项目目录" : "无分支"));

  return (
    <div className="group relative">
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        aria-label={`${title} · ${status.label} · ${project}${provider ? ` · ${provider}` : ""}`}
        title={title}
        className="grid w-full grid-cols-[minmax(0,1fr)] gap-0.5 rounded-md px-2 py-1.5 text-left font-normal transition-colors hover:bg-hover aria-[current=true]:bg-active"
        onClick={() => open(thread.id)}
      >
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[12.5px]/4.5 font-medium text-primary">
            {title}
          </span>
          <ThreadRightStatus thread={thread} canSettle={!thread.block} />
        </span>
        <span className="flex w-full min-w-0 items-center justify-between gap-2 text-[11px]/4 text-muted">
          <span className="min-w-0 truncate font-mono-code text-[10.5px]/4" title={contextLabel}>
            {contextLabel}
          </span>
          {provider && (
            <span className="inline-flex max-w-[42%] shrink-0 items-center gap-1 text-[10.5px]/4 text-muted" title={`Provider: ${provider}`}>
              <Terminal className="size-2.5 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono-code">{provider}</span>
            </span>
          )}
        </span>
      </button>
      {!thread.block && (
        <Tooltip content="收尾会话" side="right">
          <Button
            size="iconSm"
            aria-label="收尾会话"
            disabled={settling}
            className={cn(rowActionStyle, "top-1 right-1 size-5 text-muted hover:text-primary")}
            onClick={() => onSettle(thread.id)}
          >
            <Check className="size-3" aria-hidden="true" />
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

export function SettledRow({ thread, project, active, settling, onOpen, onUnsettle }: {
  thread: ThreadSummary;
  project: string | undefined;
  active: boolean;
  settling: boolean;
  onOpen: () => void;
  onUnsettle: () => void;
}) {
  const title = threadTitle(thread);
  return (
    <div className="group relative">
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        title={title}
        onClick={onOpen}
        className="flex h-8 w-full items-center gap-1.5 rounded-sm px-2 pr-7 text-left text-xs text-secondary transition-colors hover:bg-hover aria-[current=true]:bg-active"
      >
        <span className="min-w-0 flex-1 truncate text-[12px] text-primary">{title}</span>
        {project && <span title={project} className="max-w-[28%] truncate text-[11px] text-muted">{project}</span>}
        <time
          dateTime={thread.updatedAt}
          title={new Date(thread.updatedAt).toLocaleString()}
          className="shrink-0 font-mono-code text-[10px] text-muted group-hover:opacity-0 group-focus-within:opacity-0 [@media(hover:none)]:opacity-0"
        >
          {formatTime(thread.updatedAt)}
        </time>
      </button>
      <Tooltip content="取消收尾" side="right">
        <Button
          size="iconSm"
          aria-label="取消收尾"
          disabled={settling}
          className={cn(rowActionStyle, "top-1.5 right-1 size-5 text-muted hover:text-primary")}
          onClick={onUnsettle}
        >
          <Undo2 className="size-3" aria-hidden="true" />
        </Button>
      </Tooltip>
    </div>
  );
}
