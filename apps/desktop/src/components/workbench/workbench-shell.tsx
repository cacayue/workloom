import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Activity, MessageSquare, Settings, Sun, Moon, PanelRight } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { HostStatus } from "@/features/host/host-status";
import { healthQueryOptions } from "@/features/host/api";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { SettingsDialog } from "./settings-dialog";
import { RightSurface } from "./right-surface";

export function WorkbenchShell() {
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const rightSurfaceOpen = useUiStore((s) => s.rightSurfaceOpen);
  const toggleRightSurface = useUiStore((s) => s.toggleRightSurface);
  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen);
  const pathname = useRouterState({ select: state => state.location.pathname });
  const queryClient = useQueryClient();
  const health = useQuery(healthQueryOptions());
  const hostOk = health.isSuccess && health.data.status === "ok";

  useEffect(() => {
    if (hostOk) void queryClient.invalidateQueries({ queryKey: providersQueryOptions().queryKey });
  }, [hostOk, queryClient]);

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
        {([
          { to: "/", label: "Provider 状态", Icon: Activity },
          { to: "/threads", label: "线程对话", Icon: MessageSquare },
        ] as const).map(({ to, label, Icon }) => (
          <Tooltip key={to} content={label}>
            <Link to={to} aria-label={label} activeOptions={{ exact: true, includeSearch: false }}
              className="grid size-8 place-items-center rounded-sm text-secondary hover:bg-hover aria-[current=page]:border aria-[current=page]:border-strong aria-[current=page]:bg-active">
              <Icon className="size-4" aria-hidden="true" />
            </Link>
          </Tooltip>
        ))}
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
          <h1 className="text-sm font-semibold">{pathname === "/threads" ? "线程对话" : "Provider 状态"}</h1>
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
          <div className="min-w-0 flex-1 overflow-y-auto bg-canvas">
            <Outlet />
          </div>
          <RightSurface />
        </div>
      </div>
      <SettingsDialog />
    </div>
  );
}
