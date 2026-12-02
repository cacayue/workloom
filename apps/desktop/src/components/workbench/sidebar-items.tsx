import { useTranslation } from "react-i18next";
import { Check, CircleCheck, CircleDashed, Pin, PinOff, SquarePen, Terminal, Undo2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import type { DraftSession } from "@/features/thread/draft-store";
import { threadStatus, threadTitle, type ThreadContext } from "@/features/thread/thread-index";
import { cn } from "@/lib/cn";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { ProjectBadge } from "./project-badge";
import type { RowKind } from "./sidebar-status";

function formatTime(value: string, locale: string, now: string) {
  const relativeTime = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "narrow" });
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 1) return now;
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  if (minutes < 1440) return relativeTime.format(-Math.floor(minutes / 60), "hour");
  return relativeTime.format(-Math.floor(minutes / 1440), "day");
}

const rowActionStyle = "absolute pointer-events-none transition-opacity group-hover:pointer-events-auto group-focus-within:pointer-events-auto [@media(hover:none)]:pointer-events-auto opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

function Shimmer({ title }: { title: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => node.style.setProperty("--visible-animation-state", entry.isIntersecting ? "running" : "paused"));
    observer.observe(node.parentElement ?? node);
    return () => observer.disconnect();
  }, []);
  return <span ref={ref} aria-hidden="true" className="sidebar-shimmer pointer-events-none absolute inset-0 overflow-hidden select-none text-primary"><span className="block truncate">{title}</span></span>;
}

function ThreadRightStatus({ thread, kind, canSettle }: { thread: ThreadSummary; kind: RowKind; canSettle: boolean }) {
  const { t, i18n } = useTranslation("workbench");
  if (kind === "unread") return <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-sage group-hover:opacity-0 group-focus-within:opacity-0 [@media(hover:none)]:opacity-0"><CircleCheck className="size-3" aria-hidden="true" />{t("done")}</span>;
  if (kind === "running" || kind === "queued") {
    const running = kind === "running";
    return (
      <span className={cn("inline-flex shrink-0 items-center gap-1 text-[11px]", running ? "font-medium text-blue" : "text-secondary")}>
        <CircleDashed className="size-3 motion-safe:animate-spin" aria-hidden="true" />
        <span>{running ? t("running") : t("queued")}</span>
      </span>
    );
  }
  return (
    <time
      dateTime={thread.updatedAt}
      title={new Date(thread.updatedAt).toLocaleString(i18n.language)}
      className={cn(
        "shrink-0 font-mono-code text-[10.5px] text-muted",
        canSettle && "group-hover:opacity-0 group-focus-within:opacity-0 [@media(hover:none)]:opacity-0",
      )}
    >
      {formatTime(thread.updatedAt, i18n.language, t("now"))}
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
  const { t } = useTranslation("workbench");
  return (
    <div className="group relative">
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        aria-label={t("draftLabel", { project, title })}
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
          <span data-i18n-preserve className="min-w-0 truncate text-secondary">{project}</span>
          {draft.pending && <span className="shrink-0 text-[10.5px] text-amber">{t("pending")}</span>}
        </span>
        <span data-i18n-preserve className="truncate text-[13px]/4.5 font-medium text-primary">
          {title}
        </span>
      </button>
      {!draft.pending && (
        <Tooltip content={t("discard")} side="right">
          <Button
            size="iconSm"
            aria-label={t("namedAction", { action: t("discard"), title })}
            className={cn(rowActionStyle, "top-1.5 right-1.5 size-6 text-muted hover:text-primary")}
            onClick={onDiscard}
          >
            <X className="size-3" aria-hidden="true" />
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

export function ThreadRow({ thread, kind, context, active, showProject, pinned, onTogglePin, settling, open, onSettle }: {
  thread: ThreadSummary;
  kind: RowKind;
  context: ThreadContext | undefined;
  active: boolean;
  showProject: boolean;
  pinned: boolean;
  onTogglePin: (id: string) => void;
  settling: boolean;
  open: (id: string) => void;
  onSettle: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const title = threadTitle(thread);
  const project = context?.projectName ?? t("noProject");
  const branch = context?.branch;
  const pinLabel = pinned ? t("unpin") : t("pin");
  const PinIcon = pinned ? PinOff : Pin;
  const provider = thread.latestProvider;
  const status = threadStatus(thread);
  const contextLabel = showProject
    ? (thread.projectId ? (branch ? `${project} · ${branch}` : project) : t("noProject"))
    : (branch ?? (thread.worktreeId ? t("branchUnknown") : thread.projectId ? t("directory") : t("noBranch")));

  return (
    <div className="group relative">
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        aria-label={`${title} · ${kind === "unread" ? t("done") : t(status.key)} · ${project}${provider ? ` · ${provider}` : ""}`}
        title={title}
        className="grid w-full grid-cols-[minmax(0,1fr)] gap-0.5 rounded-md px-2 py-1.5 text-left font-normal transition-colors hover:bg-hover aria-[current=true]:bg-active"
        onClick={() => open(thread.id)}
      >
        <span className="flex w-full items-center gap-2">
          {pinned && <Pin className="size-3 shrink-0 text-muted" aria-hidden="true" />}
          <span data-i18n-preserve className={cn("relative min-w-0 flex-1 truncate text-[12.5px]/4.5 font-medium", !active && (kind === "running" || kind === "queued") ? "text-secondary" : "text-primary")}>
            {!active && kind === "running" && <Shimmer title={title} />}
            {title}
          </span>
          <ThreadRightStatus kind={kind} thread={thread} canSettle={!thread.activeRun} />
        </span>
        <span className="flex w-full min-w-0 items-center justify-between gap-2 text-[11px]/4 text-muted">
          {pinned && <ProjectBadge projectId={thread.projectId} name={project} compact />}
          <span data-i18n-preserve className="min-w-0 flex-1 truncate font-mono-code text-[10.5px]/4" title={contextLabel}>
            {contextLabel}
          </span>
          {provider && (
            <span className="inline-flex max-w-[42%] shrink-0 items-center gap-1 text-[10.5px]/4 text-muted" title={t("providerLabel", { provider })}>
              <Terminal className="size-2.5 shrink-0" aria-hidden="true" />
              <span data-i18n-preserve className="truncate font-mono-code">{provider}</span>
            </span>
          )}
        </span>
      </button>
      <div className={cn(rowActionStyle, "top-1 right-1 flex items-center gap-0.5 rounded-sm bg-hover/90 pl-0.5")}>
        <Tooltip content={pinLabel} side="right">
          <Button size="iconSm" aria-label={pinLabel} className="size-6 text-muted hover:text-primary" onClick={() => onTogglePin(thread.id)}>
            <PinIcon className="size-3" aria-hidden="true" />
          </Button>
        </Tooltip>
        {!thread.activeRun && (
          <Tooltip content={t("settle")} side="right">
            <Button
              size="iconSm"
              aria-label={t("namedAction", { action: t("settle"), title })}
              disabled={settling}
              className="size-6 text-muted hover:text-primary"
              onClick={() => onSettle(thread.id)}
            >
              <Check className="size-3" aria-hidden="true" />
            </Button>
          </Tooltip>
        )}
      </div>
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
  const { t, i18n } = useTranslation("workbench");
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
        <span data-i18n-preserve className="min-w-0 flex-1 truncate text-[12px] text-primary">{title}</span>
        {project && <span title={project} className="max-w-[28%] truncate text-[11px] text-muted">{project}</span>}
        <time
          dateTime={thread.updatedAt}
          title={new Date(thread.updatedAt).toLocaleString(i18n.language)}
          className="shrink-0 font-mono-code text-[10px] text-muted group-hover:opacity-0 group-focus-within:opacity-0 [@media(hover:none)]:opacity-0"
        >
          {formatTime(thread.updatedAt, i18n.language, t("now"))}
        </time>
      </button>
      <Tooltip content={t("unsettle")} side="right">
        <Button
          size="iconSm"
          aria-label={t("namedAction", { action: t("unsettle"), title })}
          disabled={settling}
          className={cn(rowActionStyle, "top-1 right-1 size-6 text-muted hover:text-primary")}
          onClick={onUnsettle}
        >
          <Undo2 className="size-3" aria-hidden="true" />
        </Button>
      </Tooltip>
    </div>
  );
}
