import { ProviderDetailSurface } from "@/features/providers/provider-detail-surface";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { useQuery } from "@tanstack/react-query";
import { Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { Layers, Activity, Settings, Sun, Moon, PanelRight, X } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { Kbd } from "../ui/kbd";
import { HostStatus } from "./host-overview";
import { ResizeHandle } from "./resize-handle";
import { SettingsDialog } from "./settings-dialog";

function RightSurfacePane() {
  const id = useUiStore(s => s.selectedProviderId);
  const { data: selected } = useQuery({ ...providersQueryOptions(), select: data => data.providers.some(p => p.instanceId === id) });
  const rightSurfaceOpen = useUiStore((s) => s.rightSurfaceOpen);
  const rightSurfaceWidth = useUiStore((s) => s.rightSurfaceWidth);
  const setRightSurfaceOpen = useUiStore((s) => s.setRightSurfaceOpen);

  if (!rightSurfaceOpen) {
    return null;
  }

  return (
    <aside
      style={{ width: rightSurfaceWidth }}
      className="max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-10 max-w-full md:relative flex min-h-0 shrink-0 flex-col border-l border-hairline bg-surface"
    >
      <ResizeHandle />
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline px-3">
        <h2 className="flex-1 text-xs font-semibold">{selected ? "Provider 详情" : "运行概览"}</h2>
        <Kbd>⌘\</Kbd>
        <Tooltip content="关闭面板" side="bottom">
          <Button size="iconSm" aria-label="关闭面板" onClick={() => setRightSurfaceOpen(false)}>
            <X />
          </Button>
        </Tooltip>
      </header>
      <div className="overflow-auto p-3">
        <ProviderDetailSurface />
      </div>
    </aside>
  );
}

export function WorkbenchShell() {
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const rightSurfaceOpen = useUiStore((s) => s.rightSurfaceOpen);
  const toggleRightSurface = useUiStore((s) => s.toggleRightSurface);
  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen);
  const navigate = useNavigate();
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (useUiStore.getState().settingsOpen) {
        return;
      }
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,[contenteditable='true']")) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && (e.code === "Backslash" || e.key === "\\")) {
        e.preventDefault();
        if (!e.repeat) {
          toggleRightSurface();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleRightSurface]);

  const themeLabel = theme === "dark" ? "切换到浅色主题" : "切换到深色主题";
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-primary">
      <nav aria-label="工作台" className="flex w-[44px] shrink-0 flex-col items-center gap-2 border-r border-hairline bg-canvas py-2">
        <Tooltip content="Workloom 首页">
          <Button size="icon" variant="ink" aria-label="Workloom 首页" onClick={() => void navigate({ to: "/" })}>
            <Layers />
          </Button>
        </Tooltip>
        <Tooltip content="Provider 状态">
          <Button
            size="icon"
            aria-current="page"
            className="bg-active"
            aria-label="Provider 状态"
            onClick={() => {
              content.current?.focus();
              content.current?.scrollTo(0, 0);
            }}
          >
            <Activity />
          </Button>
        </Tooltip>
        <div className="flex-1" />
        <Tooltip content={themeLabel}>
          <Button size="icon" aria-label={themeLabel} onClick={toggleTheme}>
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
        </Tooltip>
        <Tooltip content="设置">
          <Button
            size="icon"
            aria-label="设置"
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings />
          </Button>
        </Tooltip>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[40px] shrink-0 items-center justify-between border-b border-hairline bg-canvas px-3">
          <h1 className="text-sm font-semibold">Provider 状态</h1>
          <div className="flex items-center gap-3">
            <HostStatus />
            <Tooltip content="切换右侧面板" side="bottom" shortcut="⌘\">
              <Button size="iconSm" aria-expanded={rightSurfaceOpen} aria-label="切换右侧面板" onClick={toggleRightSurface}>
                <PanelRight />
              </Button>
            </Tooltip>
          </div>
        </header>
        <div className="relative flex min-h-0 flex-1">
          <div ref={content} tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto bg-canvas">
            <Outlet />
          </div>
          <RightSurfacePane />
        </div>
      </div>
      <SettingsDialog />
    </div>
  );
}
