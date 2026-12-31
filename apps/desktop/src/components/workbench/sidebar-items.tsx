import { useTranslation } from "react-i18next";
import { CircleDot, SquarePen, Undo2, X } from "lucide-react";
import type { ThreadSummary } from "@workloom/contracts";
import { canDiscardDraft, type DraftSession } from "@/features/thread/draft-store";
import { cn } from "@/lib/cn";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { ProjectBadge } from "./project-badge";

const rowActionStyle = "motion-crossfade absolute pointer-events-none group-hover:pointer-events-auto group-focus-within:pointer-events-auto [@media(hover:none)]:pointer-events-auto opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

export function SidebarTime({ value }: { value: string }) {
  const { t, i18n } = useTranslation("workbench");
  return <time dateTime={value} title={new Date(value).toLocaleString(i18n.language)} className="shrink-0 font-mono-code text-micro font-normal text-muted group-hover:invisible">
    {formatTime(value, i18n.language, t("now"))}
  </time>;
}

let formatter: { locale: string; relative: Intl.RelativeTimeFormat } | undefined;
function formatTime(value: string, locale: string, now: string) {
  if (formatter?.locale !== locale) formatter = { locale, relative: new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "narrow" }) };
  const relativeTime = formatter.relative;
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 1) return now;
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  if (minutes < 1440) return relativeTime.format(-Math.floor(minutes / 60), "hour");
  return relativeTime.format(-Math.floor(minutes / 1440), "day");
}

function ProjectCaption({ label, compact }: { label: string; compact: string }) {
  return <span data-i18n-preserve title={label} className="min-w-0 [overflow-wrap:anywhere]">
    <span aria-hidden="true">{compact}</span>
    <span className="sr-only">{label}</span>
  </span>;
}

export function DraftCard({ draft, title, project, compactProject, projectId, active, onOpen, onDiscard }: {
  draft: DraftSession;
  title: string;
  project: string;
  compactProject?: string | undefined;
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
        title={title}
        data-draft-return={draft.id}
        onClick={onOpen}
        className={cn(
          "motion-interactive grid w-full cursor-pointer grid-cols-[minmax(0,1fr)] gap-1 rounded-md border border-draft-border bg-draft px-2 py-1.5 text-left",
          "hover:bg-draft-hover",
          "aria-[current=true]:border-draft-border-active aria-[current=true]:bg-draft-active",
        )}
      >
        <span className={cn("flex w-full items-center gap-1.5 text-meta text-secondary", canDiscardDraft(draft) && "pr-5")}>
          <span className="sr-only">{t("drafts")}</span>
          <SquarePen className="size-3 shrink-0 text-amber" strokeWidth={1.8} aria-hidden="true" />
          {projectId && <ProjectBadge projectId={projectId} name={project} compact />}
          {compactProject ? <ProjectCaption label={project} compact={compactProject} />
            : <span data-i18n-preserve className="min-w-0 truncate text-secondary">{project}</span>}
          {draft.pending && <span className="shrink-0 text-action-notice text-amber">{t("pending")}</span>}
        </span>
        <span data-i18n-preserve className="truncate text-ui leading-5 text-primary">
          {title}
        </span>
      </button>
      {canDiscardDraft(draft) && (
        <Tooltip content={t("discard")} side="right">
          <Button
            size="iconSm"
            aria-label={t("namedAction", { action: t("discard"), title: compactProject ? `${project} · ${title}` : title })}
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

export function CompactThreadRow({ thread, project, compactProject, active, settling, onOpen, onUnsettle }: {
  thread: ThreadSummary;
  project: string | undefined;
  compactProject?: string | undefined;
  active: boolean;
  settling?: boolean;
  onOpen: () => void;
  onUnsettle?: () => void;
}) {
  const { t, i18n } = useTranslation("workbench");
  const title = thread.title;
  const button = <button
    id={onUnsettle ? `sidebar-thread-${thread.id}` : undefined}
    type="button"
    aria-current={active ? "true" : undefined}
    title={thread.archivedAt ? [title, project, new Date(thread.archivedAt).toLocaleString(i18n.language)].join(" · ") : title}
    onClick={onOpen}
    className={cn("workspace-item motion-interactive flex h-8 w-full cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 text-left text-xs text-secondary hover:bg-hover hover:text-primary aria-[current=true]:border-hairline aria-[current=true]:bg-active aria-[current=true]:text-primary",
      compactProject && "h-auto min-h-8 py-1", onUnsettle && "pr-7")}
  >
    <span data-i18n-preserve className="min-w-0 flex-1 truncate text-ui font-normal text-primary">
      {title}
      {project && compactProject && <span className="block text-meta whitespace-normal text-secondary">
        <ProjectCaption label={project} compact={compactProject} />
      </span>}
    </span>
    {(thread.pendingRequestCount ?? 0) > 0 && <span className="shrink-0 text-amber" title={t("activityAttention")}>
      <CircleDot className="size-3.5" aria-hidden="true" />
      <span className="sr-only">{t("activityAttention")}</span>
    </span>}
    {project && !compactProject && <span title={project} className="max-w-[28%] truncate text-meta text-muted">{project}</span>}
    <SidebarTime value={thread.archivedAt ?? thread.updatedAt} />
  </button>;
  if (!onUnsettle) return button;
  return (
    <div className="group relative focus-within:[&_time]:invisible">
      {button}
      <Tooltip content={t("unsettle")} side="right">
        <Button
          size="iconSm"
          aria-label={t("namedAction", { action: t("unsettle"), title: compactProject ? `${project} · ${title}` : title })}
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
