import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LoaderCircle, Pin } from "lucide-react";
import type { ThreadSummary } from "@workloom/contracts";
import { cn } from "@/lib/cn";
import { SidebarTime } from "./sidebar-items";
import { indicators, needsAttention, sidebarStatus, statusText, type SidebarStatus } from "./sidebar-status";

export function ActivityHeading({ visible }: { visible: ThreadSummary[] }) {
  const { t } = useTranslation("workbench");
  const count = visible.filter(needsAttention).length;
  return <h2 className="mb-1 flex items-center gap-2 px-2 text-xs font-medium text-secondary">
    {t("activityTitle")} <span>{visible.length}</span>
    {count > 0 && <span className="ml-auto text-amber">{t("activityPending", { count })}</span>}
  </h2>;
}

type Props = {
  thread: ThreadSummary; projectLabel: string; active: boolean; onOpen: (id: string) => void;
  actions?: ReactNode;
  status?: SidebarStatus;
  branch?: string | null;
  pinned?: boolean;
};

export function ActivityRow({ thread, projectLabel, active, onOpen, actions, status, branch, pinned = false }: Props) {
  const { t, i18n } = useTranslation("workbench");
  const detailId = useId();
  const kind = status ?? sidebarStatus(thread, undefined);
  const { icon: Icon, ink } = indicators[kind];
  const members = thread.activeDelegationCount ?? 0;
  const label = statusText(t, kind, members);
  const extraMembers = kind !== "members" && members > 0 ? t("membersExecuting", { count: members }) : null;
  const resolvedBranch = branch === undefined ? thread.sidebarMeta?.branch : branch;
  const description = [thread.title, label, extraMembers, projectLabel, resolvedBranch,
    new Date(thread.updatedAt).toLocaleString(i18n.language)].filter(Boolean).join(" · ");
  return <div className="group/activity @container relative">
    <button type="button" id={"sidebar-thread-" + thread.id} aria-current={active || undefined}
      aria-describedby={detailId} title={description} onClick={() => onOpen(thread.id)}
      className={cn("workspace-item motion-interactive block w-full cursor-pointer rounded-lg px-2 py-2 text-left",
        active ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary")}>
      <span className="flex min-w-0 items-center gap-1">
        <span data-i18n-preserve className={cn("min-w-0 flex-1 truncate text-sm/5", active && "font-semibold")}>{thread.title}</span>
        {pinned && <Pin aria-hidden className="size-3 shrink-0 text-muted" />}
      </span>
      <span className="flex items-center gap-1 text-xs/[18px]">
        <span className={cn("flex shrink-0 items-center gap-1", ink)}>
          <Icon aria-hidden className={cn("size-3.5 shrink-0", Icon === LoaderCircle && "motion-safe:animate-spin")} />
          {label}{extraMembers && <span aria-label={extraMembers}>↳{members}</span>}
        </span>
        <span className={cn("flex min-w-0 flex-1 items-center gap-1 text-secondary",
          actions && "group-hover/activity:invisible group-focus-within/activity:invisible [@media(hover:none)]:invisible")}>
          <span data-i18n-preserve className="truncate">· {projectLabel}</span>
          <span className="ml-auto hidden shrink-0 whitespace-nowrap @[204px]:block"><SidebarTime value={thread.updatedAt} /></span>
        </span>
      </span>
    </button>
    <span hidden id={detailId}>{description}</span>
    {actions && <div className={cn(
      "absolute right-1 bottom-0.5 flex invisible items-center rounded-md px-0.5 group-hover/activity:visible group-focus-within/activity:visible [@media(hover:none)]:visible [&_button]:size-6 [&_svg]:size-3.5",
      active ? "workspace-item-actions bg-active" : "bg-surface group-hover/activity:bg-hover",
    )}>{actions}</div>}
  </div>;
}
