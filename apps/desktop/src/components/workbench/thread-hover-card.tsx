import { useTranslation } from "react-i18next";
import { PreviewCard } from "@base-ui/react/preview-card";
import { AlertTriangle } from "lucide-react";
import type { ThreadSummary, Project } from "@workloom/contracts";
import { popoverSurfaceClass } from "../ui/popover-surface";
import { ProjectBadge } from "./project-badge";

export interface SidebarThread {
  thread: ThreadSummary;
  state: "attention" | "working" | "failed" | "unread" | "idle";
  branch: string | null;
  path: string | null;
  model: string | null;
  warning?: string;
  completed: boolean;
  worktreeCleaned?: boolean;
}
export type HoverPayload = { row: SidebarThread; project: Project | undefined };
export function ThreadHoverCard({ handle }: { handle: ReturnType<typeof PreviewCard.createHandle<HoverPayload>> }) {
  const { t } = useTranslation("workbench");
  return <PreviewCard.Root handle={handle}>{({ payload }) => {
    if (!payload) return null;
    const { row, project } = payload;
    const branch = row.branch;
    const name = project?.name ?? t(row.thread.projectId ? "projectMissing" : "noProject");
    return <PreviewCard.Portal><PreviewCard.Positioner side="right" align="start" sideOffset={8} className="pointer-events-none z-20">
      <PreviewCard.Popup render={<section />} aria-label={t("threadDetails")} className={popoverSurfaceClass("pointer-events-none w-72 max-w-[calc(100vw-16px)] space-y-3 bg-elevated p-3.5")}>
        <div className="flex items-center gap-1.5 text-xs text-secondary"><ProjectBadge projectId={row.thread.projectId} name={name} compact />{name}</div>
        <h3 className="break-words text-sm font-semibold">{row.thread.title}</h3>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs [&_dt]:text-muted [&_dd]:break-all [&_dd]:font-mono-code">
          <dt>{t("branchName")}</dt><dd className="flex min-w-0" title={branch ?? undefined}>{branch && branch.length > 30 ? <><span className="truncate">{branch.slice(0, -12)}</span><span className="shrink-0">{branch.slice(-12)}</span></> : branch ?? "—"}</dd>
          <dt>Worktree</dt>
          <dd>
            {row.path ?? "—"}
            {row.worktreeCleaned && <span className="ml-1.5 font-sans text-muted">· {t("worktreeCleaned")}</span>}
          </dd>
          <dt>Provider</dt><dd>{row.thread.latestProvider ?? "—"}</dd><dt>Model</dt><dd>{row.model ?? "—"}</dd>
        </dl>
        {row.warning && <p className="flex gap-2 border-t border-hairline pt-2 text-xs text-amber"><AlertTriangle className="size-3.5 shrink-0" />{row.warning}</p>}
      </PreviewCard.Popup></PreviewCard.Positioner></PreviewCard.Portal>;
  }}</PreviewCard.Root>;
}
