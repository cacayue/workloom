import { useTranslation } from "react-i18next";
import { PanelLeft, PanelRight } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { ProjectBadge } from "./project-badge";

export function WorkbenchTopBar({ onLifecycleTarget, title, projectId, projectName, sidebarOpen, toggleSidebar, onFocusTarget }: {
  onLifecycleTarget: (node: HTMLDivElement | null) => void;
  title: string | null;
  projectId: string | null;
  projectName: string;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  onFocusTarget: (node: HTMLElement | null) => void;
}) {
  const { t } = useTranslation("workbench");
  const surfaceOpen = useUiStore(s => s.rightSurfaceOpen);
  const toggleSurface = useUiStore(s => s.toggleRightSurface);
  return (
    <header className="flex h-10 min-w-0 shrink-0 items-center border-b border-hairline bg-surface">
      {!sidebarOpen && <div className="flex h-full shrink-0 items-center border-r border-hairline px-2">
        <Tooltip content={t("sidebar")} side="bottom" shortcut="⌘B">
          <Button id="thread-sidebar-toggle" size="iconSm" className="size-7 aria-expanded:text-primary" aria-label={t("sidebar")}
            aria-controls="thread-sidebar" aria-expanded={false} aria-keyshortcuts="Meta+B Control+B" onClick={toggleSidebar}>
            <PanelLeft aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>}
      <div ref={onFocusTarget} tabIndex={-1} aria-label={title ? `${projectName} / ${title}` : t("workspace")}
        className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[12px]">
        {title && <>
          {projectId && <ProjectBadge projectId={projectId} name={projectName} compact />}
          <span className="max-w-[45%] truncate text-secondary" title={projectName}>{projectName}</span>
          <span className="text-muted">/</span>
          <span className="truncate font-medium" title={title}>{title}</span>
        </>}
      </div>
      <div ref={onLifecycleTarget} className="flex h-full shrink-0 items-center px-2 empty:hidden" />
      <div className="flex h-full shrink-0 items-center border-l border-hairline px-2">
        <Tooltip content={t("surface")} side="bottom" shortcut="⌘\">
          <Button id="right-surface-toggle" size="iconSm" className="size-7 aria-expanded:bg-active aria-expanded:text-primary"
            aria-expanded={surfaceOpen} aria-controls={surfaceOpen ? "right-surface" : undefined}
            aria-label={t("surface")} aria-keyshortcuts="Meta+\ Control+\" onClick={toggleSurface}>
            <PanelRight aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}
