import { Info, AlertTriangle } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import type { ThreadSummary, Project } from "@workloom/contracts";
import { ProjectBadge } from "./project-badge";

export function InspectThread(props: ThreadFactsProps) {
  const { t } = useTranslation(["workbench", "settings"]);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <Button ref={trigger} size="iconSm" aria-label={t("namedAction", { action: t("threadDetails"), title: props.row.thread.title })} onClick={() => setOpen(true)}><Info /></Button>
    <Dialog open={open} title={t("threadDetails")} onOpenChange={setOpen} closeLabel={t("settings:close")} finalFocus={() => trigger.current}>
      <div className="space-y-3 text-sm"><ThreadFacts {...props} /></div>
    </Dialog>
  </>;
}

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
type ThreadFactsProps = { row: SidebarThread; project: Project | undefined };
function ThreadFacts(payload: ThreadFactsProps) {
  const { t } = useTranslation(["workbench", "settings"]);
  const { row, project } = payload;
  const branch = row.branch;
  const name = project?.name ?? t(row.thread.projectId ? "projectMissing" : "noProject");
  return <>
    <div className="flex items-center gap-1.5 text-xs text-secondary"><ProjectBadge projectId={row.thread.projectId} name={name} compact />{name}</div>
    <h3 className="break-words text-sm font-semibold">{row.thread.title}</h3>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs [&_dt]:text-muted [&_dd]:break-all [&_dd]:font-mono-code">
      <dt>{t("branchName")}</dt><dd className="flex min-w-0" title={branch ?? undefined}>{branch ?? "—"}</dd>
      <dt>{t("workingDirectory")}</dt>
      <dd>
        {row.path ?? "—"}
        {row.worktreeCleaned && <span className="ml-1.5 font-sans text-muted">· {t("worktreeCleaned")}</span>}
      </dd>
      <dt>{t("settings:sectionProviders")}</dt><dd>{row.thread.latestProvider ?? "—"}</dd><dt>{t("usageModel")}</dt><dd>{row.model ?? "—"}</dd>
    </dl>
    {row.warning && <p className="flex gap-2 border-t border-hairline pt-2 text-xs text-amber"><AlertTriangle className="size-3.5 shrink-0" />{row.warning}</p>}
  </>;
}
