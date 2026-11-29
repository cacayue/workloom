import { Tabs } from "@base-ui/react/tabs";
import { getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ThreadBinding, ThreadSummary } from "@workloom/contracts";
import { Activity, MessageSquare, Moon, Settings, Sun } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { Conversation } from "@/features/thread/Threads";
import { discardDraft, generalBinding, openOrReuseDraft, reusableDraft, useDraftStore } from "@/features/thread/draft-store";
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
import { parseTabId, useThreadTabs, type WorkbenchTabId } from "./use-thread-tabs";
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

function useWorkbenchShortcuts({ openNew, toggleSidebar, toggleSurface }: {
  openNew: () => void;
  toggleSidebar: () => void;
  toggleSurface: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"]')) return;
      const actions: Readonly<Record<string, () => void>> = {
        b: toggleSidebar,
        n: openNew,
        "\\": toggleSurface,
      };
      const action = actions[event.code === "Backslash" ? "\\" : event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      if (!event.repeat) action();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openNew, toggleSidebar, toggleSurface]);
}

const workbenchRoute = getRouteApi("/");

export function WorkbenchShell() {
  const { threadId } = workbenchRoute.useSearch();
  const navigate = workbenchRoute.useNavigate();
  const tabs = useThreadTabs(threadId === undefined ? undefined : `thread:${threadId}`);
  const { activeId, open: openTab, close: closeTab, replace: replaceTab, promoteTab } = tabs;
  const onPromoted = useCallback((draftId: string, thread: ThreadSummary) => {
    promoteTab(`draft:${draftId}`, `thread:${thread.id}`);
  }, [promoteTab]);
  const index = useThreadIndex(onPromoted);
  const drafts = useDraftStore(state => state.drafts);
  const latestTabs = useRef(tabs);
  useEffect(() => { latestTabs.current = tabs; }, [tabs]);
  const providerList = useQuery(providersQueryOptions());
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia("(max-width: 767px)").matches);
  const [providerId, setProviderId] = useState<string | null>(null);
  const focusTarget = useRef<HTMLElement>(null);
  const autoBooted = useRef(false);
  const onFocusTarget = useCallback((node: HTMLElement | null) => { focusTarget.current = node; }, []);
  const toggleRightSurface = useUiStore(s => s.toggleRightSurface);
  const activeParsed = activeId ? parseTabId(activeId) : null;
  const activeThreadId = activeParsed?.kind === "thread" ? activeParsed.value : undefined;
  useEffect(() => {
    if (threadId !== activeThreadId) {
      void navigate({ search: activeThreadId === undefined ? {} : { threadId: activeThreadId }, replace: true });
    }
  }, [activeThreadId, navigate, threadId]);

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

  const focusActiveComposer = useCallback(() => {
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('main [role="tabpanel"]:not([hidden]) textarea')?.focus());
  }, []);

  const openNewDraft = useCallback((binding: ThreadBinding = generalBinding, replace?: WorkbenchTabId) => {
    const current = replace ?? latestTabs.current.activeId;
    const currentParsed = current ? parseTabId(current) : null;
    const replacing = currentParsed?.kind === "draft" ? currentParsed.value : undefined;
    const { id, removed } = openOrReuseDraft(binding, replacing);
    const target = `draft:${id}` as const;
    if (replace || removed) {
      if (current) replaceTab(current, target);
    } else openTab(target);
  }, [openTab, replaceTab]);

  const openGeneral = useCallback(() => {
    openNewDraft();
    focusActiveComposer();
  }, [focusActiveComposer, openNewDraft]);
  useWorkbenchShortcuts({ openNew: openGeneral, toggleSidebar, toggleSurface });

  useEffect(() => {
    if (autoBooted.current || activeId !== null || index.loading || index.error) return;
    autoBooted.current = true;
    const awaiting = new Set(Object.values(useDraftStore.getState().drafts).filter(draft => draft.pending).map(draft => draft.reservedThreadId));
    const latest = index.rows.find(row => row.settledAt === null && !awaiting.has(row.id));
    if (latest) openTab(`thread:${latest.id}`);
    else openNewDraft();
  }, [activeId, index.error, index.loading, index.rows, openNewDraft, openTab]);

  function bindingOf(id: WorkbenchTabId | null): ThreadBinding {
    if (!id) return generalBinding;
    const parsed = parseTabId(id);
    return parsed.kind === "draft"
      ? useDraftStore.getState().drafts[parsed.value]?.binding ?? generalBinding
      : index.byId.get(parsed.value) ?? generalBinding;
  }

  function openFromSidebar(withProject: boolean) {
    if (!withProject) { openGeneral(); return; }
    const { projectId, worktreeId } = bindingOf(tabs.activeId);
    openNewDraft(projectId === null ? generalBinding : { projectId, worktreeId });
    focusActiveComposer();
  }

  function canCloseTab(id: WorkbenchTabId) {
    const parsed = parseTabId(id);
    const draft = parsed.kind === "draft" ? drafts[parsed.value] : undefined;
    return tabs.ids.length > 1 || !draft || !reusableDraft(draft);
  }

  function handleCloseTab(id: WorkbenchTabId, binding = bindingOf(id)) {
    const { ids } = latestTabs.current;
    if (!ids.includes(id)) return;
    if (ids.length > 1) {
      const parsed = parseTabId(id);
      const draft = parsed.kind === "draft" ? useDraftStore.getState().drafts[parsed.value] : undefined;
      if (draft && reusableDraft(draft)) discardDraft(draft.id);
      closeTab(id);
    } else openNewDraft(binding.projectId === null ? generalBinding : { projectId: binding.projectId, worktreeId: binding.worktreeId }, id);
  }

  const removeDraftTabs = useCallback((ids: readonly string[]) => {
    for (const id of ids) closeTab(`draft:${id}`);
  }, [closeTab]);

  function discard(id: string) {
    const draft = useDraftStore.getState().drafts[id];
    if (draft && discardDraft(id)) handleCloseTab(`draft:${id}`, draft.binding);
  }

  async function handleSettle(id: string) {
    const updated = await index.settle(id);
    if (updated) handleCloseTab(`thread:${id}`, updated);
    return updated;
  }

  function returnToConversation() {
    if (tabs.activeId !== null) {
      focusTarget.current?.focus();
      return;
    }
    const latest = index.rows.find(row => row.settledAt === null);
    if (latest) openTab(`thread:${latest.id}`);
    else openGeneral();
  }

  const running = index.rows.some(row => row.block?.kind === "threadBusy" && row.block.status === "running");
  return (
    <Tabs.Root value={tabs.activeId} onValueChange={value => { const id = tabs.ids.find(id => id === value); if (id) openTab(id); }}
      className="relative flex h-dvh w-full overflow-hidden bg-canvas text-primary">
      <IconRail running={running} returnToConversation={returnToConversation} />
      <ThreadSidebar index={index} activeId={tabs.activeId} open={openTab} drafts={drafts} onDiscard={discard} openNew={openFromSidebar} expanded={sidebarOpen} onSettle={id => void handleSettle(id)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <WorkbenchTopBar tabs={tabs} rows={index.byId} drafts={drafts} sidebarOpen={sidebarOpen} toggleSidebar={toggleSidebar}
          openNew={openGeneral} onClose={handleCloseTab} canClose={canCloseTab} onFocusTarget={onFocusTarget} />
        {index.lifecycleError && <div className="border-b border-hairline p-2"><Banner tone="amber" role="alert">{index.lifecycleError}</Banner></div>}
        <div className="relative flex min-h-0 flex-1">
          <main aria-label="对话工作台" className="relative min-w-0 flex-1 bg-canvas">
            {tabs.activeId === null && (
              <div className="grid h-full place-content-center justify-items-center gap-3 p-4">
                {index.error ? (
                  <>
                    <Banner tone="amber" role="alert">{index.error}</Banner>
                    <Button variant="ink" onClick={openGeneral}>新建对话</Button>
                  </>
                ) : (
                  <p role="status" className="text-[13px] text-secondary">正在进入工作台…</p>
                )}
              </div>
            )}
            {tabs.ids.map(id => {
              const parsed = parseTabId(id);
              const threadId = parsed.kind === "thread" ? parsed.value : undefined;
              const draftId = parsed.kind === "draft" ? parsed.value : undefined;
              return <Tabs.Panel key={tabs.handoffKey(id)} value={id} keepMounted hidden={tabs.activeId !== id}
                className="absolute inset-0 outline-offset-[-3px]">
                <Conversation threadId={threadId} draftId={draftId}
                  initialThread={threadId === undefined ? undefined : index.byId.get(threadId)}
                  active={tabs.activeId === id} onSnapshot={index.recordSnapshot} onThreadChange={index.recordThread}
                  onSettle={handleSettle} onUnsettle={index.unsettle} settling={!!threadId && index.settlingIds.has(threadId)}
                  onSendAccepted={index.refreshList} onPromoted={index.recordPromotion} onDraftsRemoved={removeDraftTabs}
                  providers={providerList.data?.providers ?? []} providersLoading={providerList.isPending} />
              </Tabs.Panel>;
            })}
          </main>
          <RightSurface providerId={providerId} selectProvider={setProviderId} />
        </div>
      </div>
      <SettingsDialog />
    </Tabs.Root>
  );
}
