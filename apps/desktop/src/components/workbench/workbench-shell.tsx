import { Tabs } from "@base-ui/react/tabs";
import { getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, MessageSquare, Moon, Settings, Sun } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { Conversation } from "@/features/thread/Threads";
import { useThreadIndex } from "@/features/thread/thread-index";
import { healthQueryOptions } from "@/features/host/api";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { providerSignal } from "@/features/providers/provider-format";
import { StatusDot } from "../ui/badge";
import { Banner } from "../ui/banner";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { SettingsDialog } from "./settings-dialog";
import { RightSurface } from "./right-surface";
import { ThreadSidebar } from "./thread-sidebar";
import { useThreadTabs } from "./use-thread-tabs";
import { WorkbenchTopBar } from "./workbench-top-bar";

function useProviderSignal() {
  const health = useQuery(healthQueryOptions());
  const hostOk = !health.error && health.data?.status === "ok";
  const providers = useQuery({ ...providersQueryOptions(), enabled: hostOk });
  if (health.isPending) return { tone: "muted", label: "正在检查 Host" } as const;
  if (!hostOk) return { tone: "danger", label: "Host 不可用" } as const;
  if (providers.error) return { tone: "muted", label: "Provider 状态未知" } as const;
  if (providers.data) return providerSignal(providers.data.providers);
  return { tone: "muted", label: "正在读取 Provider 状态" } as const;
}

function IconRail({ running, returnToConversation }: {
  running: boolean;
  returnToConversation: () => void;
}) {
  const diagnostics = useProviderSignal();
  const theme = useUiStore(s => s.theme);
  const toggleTheme = useUiStore(s => s.toggleTheme);
  const openSurface = useUiStore(s => s.setRightSurfaceOpen);
  const settingsOpen = useUiStore(s => s.settingsOpen);
  const setSettingsOpen = useUiStore(s => s.setSettingsOpen);
  const themeLabel = theme === "dark" ? "切换到 T3 Light" : "切换到 Orca Dark";

  return (
    <nav aria-label="工作台" className="flex w-11 shrink-0 flex-col items-center gap-1.5 border-r border-hairline bg-canvas py-2">
      <Tooltip content="Workloom · 返回对话">
        <Button size="icon" className="mb-1 text-primary" aria-label="Workloom · 返回对话" onClick={returnToConversation}>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
            <rect x="1.5" y="1.5" width="13" height="13" rx="3" stroke="currentColor" strokeOpacity=".32" strokeWidth="1.2" />
            <path d="M4.3 5.5L6.3 10.5L8 7L9.7 10.5L11.7 5.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="12.5" cy="3.5" r="1.4" className="fill-sage" />
          </svg>
        </Button>
      </Tooltip>
      <Tooltip content={running ? "对话与执行 · 有运行中线程" : "对话与执行"}>
        <Button size="icon" aria-current="page" aria-label={running ? "对话与执行 · 有运行中线程" : "对话与执行"}
          className="relative rounded-md bg-active text-primary" onClick={returnToConversation}>
          <MessageSquare aria-hidden="true" />
          {running && <span className="absolute top-1 right-1 flex"><StatusDot tone="sage" pulse /></span>}
        </Button>
      </Tooltip>
      <div className="mt-auto flex flex-col gap-1">
        <Tooltip content={`Provider 诊断 · ${diagnostics.label}`}>
          <Button size="icon" aria-label="Provider 诊断" className="relative" onClick={() => openSurface(true)}>
            <Activity aria-hidden="true" />
            <span className="absolute top-1 right-1 flex"><StatusDot tone={diagnostics.tone} /></span>
          </Button>
        </Tooltip>
        <Tooltip content={themeLabel}>
          <Button size="icon" aria-label={themeLabel} onClick={toggleTheme}>
            {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
        </Tooltip>
        <Tooltip content="设置">
          <Button id="workbench-settings-trigger" size="icon" aria-label="设置" aria-haspopup="dialog"
            aria-expanded={settingsOpen} onClick={() => setSettingsOpen(true)}>
            <Settings aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    </nav>
  );
}

function useWorkbenchShortcuts({ create, creating, toggleSidebar, toggleSurface }: {
  create: () => void;
  creating: boolean;
  toggleSidebar: () => void;
  toggleSurface: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"]')) return;
      const actions: Readonly<Record<string, () => void>> = {
        b: toggleSidebar,
        n: () => { if (!creating) create(); },
        "\\": toggleSurface,
      };
      const action = actions[event.code === "Backslash" ? "\\" : event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      if (!event.repeat) action();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [create, creating, toggleSidebar, toggleSurface]);
}

const workbenchRoute = getRouteApi("/");

export function WorkbenchShell() {
  const { threadId } = workbenchRoute.useSearch();
  const navigate = workbenchRoute.useNavigate();
  const tabs = useThreadTabs(threadId);
  const index = useThreadIndex(tabs.open);
  const latestTabs = useRef(tabs);
  useEffect(() => { latestTabs.current = tabs; }, [tabs]);
  const providerList = useQuery(providersQueryOptions());
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia("(max-width: 767px)").matches);
  const [providerId, setProviderId] = useState<string | null>(null);
  const focusTarget = useRef<HTMLElement>(null);
  const autoBooted = useRef(false);
  const onFocusTarget = useCallback((node: HTMLElement | null) => { focusTarget.current = node; }, []);
  const toggleRightSurface = useUiStore(s => s.toggleRightSurface);
  const { activeId, open: openTab, close: closeTab, replace: replaceTab } = tabs;
  useEffect(() => {
    if (threadId !== (activeId ?? undefined)) {
      void navigate({ search: activeId === null ? {} : { threadId: activeId }, replace: true });
    }
  }, [activeId, navigate, threadId]);

  const toggleSidebar = useCallback(() => {
    if (document.getElementById("thread-sidebar")?.contains(document.activeElement)) {
      document.getElementById("thread-sidebar-toggle")?.focus();
    }
    setSidebarOpen(open => !open);
  }, []);
  const toggleSurface = useCallback(() => {
    if (document.getElementById("right-surface")?.contains(document.activeElement)) {
      document.getElementById("right-surface-toggle")?.focus();
    }
    toggleRightSurface();
  }, [toggleRightSurface]);

  const { create, createAndHandle, creating } = index;
  useWorkbenchShortcuts({ create, creating, toggleSidebar, toggleSurface });

  useEffect(() => {
    if (autoBooted.current || activeId !== null || index.loading || index.error) return;
    autoBooted.current = true;
    const latest = index.rows.find(row => row.settledAt === null);
    if (latest) openTab(latest.id);
    else create();
  }, [activeId, create, index.error, index.loading, index.rows, openTab]);

  function isBlankThread(id: string) {
    const row = index.byId.get(id);
    const context = index.contexts[id];
    return row?.settledAt === null && !row.title && !row.projectId && !row.block && context?.hasRuns === false;
  }

  function canCloseTab(id: string) {
    return tabs.ids.length > 1 || !isBlankThread(id);
  }

  function handleCloseTab(id: string, settled = false) {
    const { ids } = latestTabs.current;
    if (!ids.includes(id)) return;
    if (ids.length > 1) {
      closeTab(id);
      return;
    }
    if ((!settled && isBlankThread(id)) || creating) return;
    void createAndHandle(newId => replaceTab(id, newId)).catch(() => {});
  }

  async function handleSettle(id: string) {
    const updated = await index.settle(id);
    if (updated) handleCloseTab(id, true);
    return updated;
  }

  function returnToConversation() {
    if (tabs.activeId !== null) {
      focusTarget.current?.focus();
      return;
    }
    const latest = index.rows.find(row => row.settledAt === null);
    if (latest) openTab(latest.id);
    else if (!index.loading && !index.error && !creating) create();
  }

  const running = index.rows.some(row => row.block?.kind === "threadBusy" && row.block.status === "running");
  return (
    <Tabs.Root value={tabs.activeId} onValueChange={value => { if (typeof value === "string") openTab(value); }}
      className="relative flex h-dvh w-full overflow-hidden bg-canvas text-primary">
      <IconRail running={running} returnToConversation={returnToConversation} />
      <ThreadSidebar index={index} activeId={tabs.activeId} open={openTab} create={create} expanded={sidebarOpen} onSettle={id => void handleSettle(id)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <WorkbenchTopBar tabs={tabs} rows={index.byId} sidebarOpen={sidebarOpen} toggleSidebar={toggleSidebar}
          create={create} creating={creating} onClose={handleCloseTab} canClose={canCloseTab} onFocusTarget={onFocusTarget} />
        {index.createError && <div className="border-b border-hairline p-2"><Banner tone="danger" role="alert">{index.createError}</Banner></div>}
        {index.lifecycleError && <div className="border-b border-hairline p-2"><Banner tone="amber" role="alert">{index.lifecycleError}</Banner></div>}
        <div className="relative flex min-h-0 flex-1">
          <main aria-label="对话工作台" className="relative min-w-0 flex-1 bg-canvas">
            {tabs.activeId === null && (
              <div className="grid h-full place-content-center justify-items-center gap-3 p-4">
                {index.error || index.createError ? (
                  <>
                    <Banner tone="amber" role="alert">{index.error ?? index.createError}</Banner>
                    <Button variant="ink" disabled={creating} onClick={create}>新建对话</Button>
                  </>
                ) : (
                  <p role="status" className="text-[13px] text-secondary">正在进入工作台…</p>
                )}
              </div>
            )}
            {tabs.ids.map(id => (
              <Tabs.Panel key={id} value={id} keepMounted hidden={tabs.activeId !== id} className="absolute inset-0 outline-offset-[-3px]">
                <Conversation id={id} active={tabs.activeId === id} onSnapshot={index.recordSnapshot} onThreadChange={index.recordThread}
                  onSettle={handleSettle} onUnsettle={index.unsettle} settling={index.settlingIds.has(id)} onSendAccepted={index.refreshList}
                  providers={providerList.data?.providers ?? []} providersLoading={providerList.isPending} />
              </Tabs.Panel>
            ))}
          </main>
          <RightSurface providerId={providerId} selectProvider={setProviderId} />
        </div>
      </div>
      <SettingsDialog />
    </Tabs.Root>
  );
}
