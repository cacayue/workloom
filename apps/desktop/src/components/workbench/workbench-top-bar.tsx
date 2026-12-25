import { useTranslation } from "react-i18next";
import { ChartNoAxesColumn, PanelLeft, PanelRight } from "lucide-react";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { ProjectBadge } from "./project-badge";

export function WorkbenchTopBar({ threadTitle, threadKey, onLifecycleTarget, title, projectId, projectName, sidebarOpen, toggleSidebar, onFocusTarget }: {
  threadTitle?: boolean;
  threadKey: string;
  onLifecycleTarget: (node: HTMLDivElement | null) => void;
  title: string | null;
  projectId: string | null;
  projectName: string;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  onFocusTarget: (node: HTMLElement | null) => void;
}) {
  const { t } = useTranslation("workbench");
  const Title = threadTitle ? "h1" : "span";
  const surfaceOpen = useRightPanelStore(s => s.byThreadId[threadKey]?.open ?? false);
  const toggleSurface = useRightPanelStore(s => s.togglePanel);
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
        className="@container flex h-full min-w-0 flex-1 items-center text-meta outline-none">
        {title && <div className="flex min-w-0 flex-1 flex-col justify-center px-2.5 @[240px]:flex-row @[240px]:items-center @[240px]:justify-start @[240px]:gap-2 @[240px]:px-3">
          <span className="flex min-w-0 items-center gap-1 text-[10px] leading-tight text-secondary @[240px]:max-w-[45%] @[240px]:gap-1.5 @[240px]:text-meta">
            {projectId && <ProjectBadge projectId={projectId} name={projectName} compact />}
            <span className="min-w-0 truncate" data-i18n-preserve={projectId ? true : undefined} title={projectName}>{projectName}</span>
          </span>
          <span aria-hidden="true" className="hidden shrink-0 text-muted @[240px]:inline">/</span>
          <Title className="min-w-0 truncate font-medium leading-tight text-primary @[240px]:leading-normal" data-i18n-preserve title={title}>{title}</Title>
        </div>}
      </div>
      {threadTitle && <Tooltip content={t("reviewTitle")} side="bottom">
        <Button data-insights="" size="iconSm" aria-label={t("reviewTitle")} onClick={() => useRightPanelStore.getState().openRunReview(threadKey, "thread")}>
          <ChartNoAxesColumn aria-hidden="true" />
        </Button>
      </Tooltip>}
      <div ref={onLifecycleTarget} className="flex h-full shrink-0 items-center gap-1.5 px-2 empty:hidden" />
      <div className="flex h-full shrink-0 items-center border-l border-hairline px-2">
        <Tooltip content={t("surface")} side="bottom" shortcut="⌘\">
          <Button id="right-surface-toggle" size="iconSm" className="size-7 aria-expanded:bg-active aria-expanded:text-primary"
            aria-expanded={surfaceOpen} aria-controls={surfaceOpen ? "thread-inspector-panel" : undefined}
            aria-label={t("surface")} aria-keyshortcuts="Meta+\ Control+\" onClick={() => toggleSurface(threadKey)}>
            <PanelRight aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}
