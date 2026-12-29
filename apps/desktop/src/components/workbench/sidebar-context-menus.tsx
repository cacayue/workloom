import { MaterialPortal } from "@/components/ui/material-portal";
import { ContextMenu as Menu } from "@base-ui/react/context-menu";
import { Archive, Download, Check, ChevronRight, Copy, Filter, GitBranch, Mail, Pencil, Pin, Settings, SquarePen } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { popoverSurfaceClass } from "../ui/popover-surface";

const popup = popoverSurfaceClass("z-40 min-w-44 max-w-[calc(100vw-16px)] max-h-[var(--available-height)] overflow-auto p-1");
const item = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs data-highlighted:bg-hover data-disabled:text-muted [&_svg]:size-3.5";
function Action({ children, onClick, disabled, danger }: { children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return <Menu.Item className={cn(item, danger && "text-danger")} disabled={!!disabled} onClick={onClick}>{children}</Menu.Item>;
}
function ContextActions({ children, items, label, finalFocus, onOpen }: {
  children: ReactNode; items: ReactNode; label: string; finalFocus?: () => HTMLElement | null; onOpen?: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  function restoreFocus() {
    // A closing menu must not take focus back from the editor or a new popup.
    if (document.activeElement !== document.body && !menu.current?.contains(document.activeElement)) return false;
    return finalFocus?.() ?? false;
  }
  return <Menu.Root onOpenChange={open => { if (open) onOpen?.(); }}><Menu.Trigger>{children}</Menu.Trigger>
    <MaterialPortal as={Menu.Portal}><Menu.Positioner className="z-40"><Menu.Popup ref={menu} aria-label={label} finalFocus={finalFocus ? restoreFocus : undefined} className={popup}>{items}</Menu.Popup></Menu.Positioner></MaterialPortal>
  </Menu.Root>;
}
export type ProjectAction = "newThread" | "copyPath" | "pin" | "settings" | "import";
export function ProjectContextMenu({ children, pinned, onAction }: {
  children: ReactNode; pinned: boolean; onAction: (action: ProjectAction) => void;
}) {
  const { t } = useTranslation("workbench");
  return <ContextActions label={t("projectActions")} items={<>
    <Action onClick={() => onAction("newThread")}><SquarePen />{t("newThread")}</Action>
    <Action onClick={() => onAction("copyPath")}><Copy />{t("copyPath")}</Action>
    <Action onClick={() => onAction("pin")}><Pin />{pinned ? t("unpinProject") : t("pinProject")}</Action>
    <Menu.Separator className="my-1 border-t border-hairline" />
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger className={item}><Settings />{t("projectManagement")}<ChevronRight className="ml-auto" /></Menu.SubmenuTrigger>
      <MaterialPortal as={Menu.Portal}><Menu.Positioner className="z-40" sideOffset={3}>
        <Menu.Popup aria-label={t("projectManagement")} className={popup}>
          <Action onClick={() => onAction("settings")}><Settings />{t("projectSettings")}</Action>
          <Action onClick={() => onAction("import")}><Download />{t("importLocalSessions")}</Action>
        </Menu.Popup>
      </Menu.Positioner></MaterialPortal>
    </Menu.SubmenuRoot>
  </>}>{children}</ContextActions>;
}

export type ThreadAction = "sameBranch" | "pin" | "settle" | "rename" | "unread" | "filter" | "copyReference" | "copyTitle" | "copyId" | "copyBranch" | "copyPath" | "archive";
type ThreadMenuProps = {
  pinned: boolean; busy: boolean; completed: boolean; branch: string | null; path: string | null;
  settled: boolean; filtered: boolean; hasProject: boolean; pending: boolean;
  onAction: (action: ThreadAction) => void;
};

export function ThreadContextMenu({ children, threadId, ...props }: ThreadMenuProps & { children: ReactNode; threadId: string }) {
  const { t } = useTranslation("workbench");
  // Pinning can unmount the menu in this same click, before a state update could commit.
  const restore = useRef(true);
  return <ContextActions label={t("threadActions")} onOpen={() => { restore.current = true; }}
    finalFocus={() => restore.current ? document.getElementById(`sidebar-thread-${threadId}`) : null}
    items={<ThreadMenuItems {...props} onAction={action => {
      restore.current = action === "unread" || action === "filter" || action.startsWith("copy");
      props.onAction(action);
    }} />}>{children}</ContextActions>;
}

function ThreadMenuItems({ pinned, busy, completed, branch, path, settled, filtered, hasProject, pending, onAction }: ThreadMenuProps) {
  const { t } = useTranslation("workbench");
  return <>
    <Action disabled={!hasProject} onClick={() => onAction("sameBranch")}><GitBranch />{t("newSameBranch")}</Action>
    <Action disabled={settled} onClick={() => onAction("pin")}><Pin />{t(pinned ? "unpin" : "pin")}</Action>
    <Action disabled={busy || pending} onClick={() => onAction("settle")}><Check />{t(settled ? "unsettle" : "settle")}</Action>
    <Action onClick={() => onAction("rename")}><Pencil />{t("renameThreadAction")}</Action>
    <Action disabled={busy || !completed} onClick={() => onAction("unread")}><Mail />{t("markUnread")}</Action>
    <Action onClick={() => onAction("filter")}><Filter />{t(filtered ? "allProjects" : "filterProject")}</Action>
    <Menu.SubmenuRoot><Menu.SubmenuTrigger className={item}><Copy />{t("copyMenu")}<ChevronRight className="ml-auto" /></Menu.SubmenuTrigger>
      <MaterialPortal as={Menu.Portal}><Menu.Positioner className="z-40" sideOffset={3}><Menu.Popup aria-label={t("copyMenu")} className={popup}>
        <Action onClick={() => onAction("copyReference")}>{t("threadReference")}</Action>
        <Action onClick={() => onAction("copyTitle")}>{t("threadTitle")}</Action><Action onClick={() => onAction("copyId")}>{t("threadId")}</Action>
        <Action disabled={!branch} onClick={() => onAction("copyBranch")}>{t("branchName")}</Action><Action disabled={!path} onClick={() => onAction("copyPath")}>{t("workspacePath")}</Action>
      </Menu.Popup></Menu.Positioner></MaterialPortal>
    </Menu.SubmenuRoot>
    <Menu.Separator className="my-1 border-t border-hairline" />
    <Action danger disabled={busy || pending} onClick={() => onAction("archive")}><Archive />{t("archiveThread")}</Action>
  </>;
}
