import { Tabs } from "@base-ui/react/tabs";
import { ArrowLeft, ArrowRight, PanelLeft, PanelRight, Plus, X } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import { threadStatus, threadTitle } from "@/features/thread/thread-index";
import { useUiStore } from "@/stores/ui-store";
import { StatusDot } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import type { useThreadTabs } from "./use-thread-tabs";

export function WorkbenchTopBar({ tabs, rows, sidebarOpen, toggleSidebar, create, creating, onFocusTarget, actions }: {
  tabs: ReturnType<typeof useThreadTabs>;
  rows: ReadonlyMap<string, ThreadSummary>;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  create: () => void;
  creating: boolean;
  onFocusTarget: (node: HTMLElement | null) => void;
  actions?: ReactNode;
}) {
  const surfaceOpen = useUiStore(s => s.rightSurfaceOpen);
  const toggleSurface = useUiStore(s => s.toggleRightSurface);
  const focusAfterClose = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const selected = list.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    const focusTarget = selected ?? add.current;
    onFocusTarget(focusTarget);
    if (focusAfterClose.current) {
      focusAfterClose.current = false;
      focusTarget?.focus({ preventScroll: true });
    }
    selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tabs.activeId, tabs.ids, onFocusTarget]);

  function close(id: string) {
    focusAfterClose.current = true;
    tabs.close(id);
  }

  return (
    <header className="flex h-10 min-w-0 shrink-0 items-center border-b border-hairline bg-surface">
      <div className="flex h-full shrink-0 items-center gap-0.5 border-r border-hairline px-2">
        <Tooltip content="切换对话侧栏" side="bottom" shortcut="⌘B">
          <Button id="thread-sidebar-toggle" size="iconSm" className="size-7 aria-expanded:text-primary" aria-label="切换对话侧栏"
            aria-controls="thread-sidebar" aria-expanded={sidebarOpen} aria-keyshortcuts="Meta+B Control+B" onClick={toggleSidebar}>
            <PanelLeft aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="后退" side="bottom">
          <Button size="iconSm" aria-label="后退" disabled={!tabs.canGoBack} onClick={() => tabs.travel(-1)}><ArrowLeft aria-hidden="true" /></Button>
        </Tooltip>
        <Tooltip content="前进" side="bottom">
          <Button size="iconSm" aria-label="前进" disabled={!tabs.canGoForward} onClick={() => tabs.travel(1)}><ArrowRight aria-hidden="true" /></Button>
        </Tooltip>
      </div>
      <div className="flex h-full min-w-0 flex-1 items-center">
        {tabs.ids.length > 0 && <Tabs.List ref={list} aria-label="对话标签" className="flex h-full min-w-0 overflow-x-auto [scrollbar-width:none]">
          {tabs.ids.map(id => {
            const thread = rows.get(id);
            const title = threadTitle(thread);
            const status = threadStatus(thread);
            return (
              <div key={id} role="presentation" className="relative flex shrink-0 items-center border-r border-hairline has-aria-selected:bg-canvas">
                <Tabs.Tab
                  value={id}
                  title={title}
                  aria-keyshortcuts="Delete"
                  onKeyDown={event => {
                    if (event.key !== "Delete") return;
                    event.preventDefault();
                    close(id);
                  }}
                  className="relative flex h-full w-[min(164px,35vw)] min-w-0 items-center gap-2 pr-8 pl-3 text-left text-[13px] font-medium text-secondary hover:bg-hover focus-visible:z-10 focus-visible:-outline-offset-3 aria-selected:text-primary after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-transparent aria-selected:after:border-secondary"
                >
                  <span className="flex shrink-0 items-center">
                    <StatusDot tone={status.tone} pulse={status.label === "运行中"} />
                    <span className="sr-only">{status.label}：</span>
                  </span>
                  <span className="truncate">{title}</span>
                </Tabs.Tab>
                <Button size="iconSm" tabIndex={-1} aria-label={`关闭标签：${title}`} title="关闭标签（Delete）"
                  onClick={() => close(id)} className="absolute right-1 z-10 size-6 [&_svg]:size-3.5">
                  <X aria-hidden="true" />
                </Button>
              </div>
            );
          })}
        </Tabs.List>}
        <Tooltip content="新建对话标签" shortcut="⌘N" side="bottom">
          <Button ref={add} size="icon" disabled={creating} aria-label="新建对话标签" aria-keyshortcuts="Meta+N Control+N" onClick={create}>
            <Plus aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
      <div className="flex h-full shrink-0 items-center border-l border-hairline px-2">
        {actions}
        <Tooltip content="切换右侧面板" side="bottom" shortcut="⌘\">
          <Button id="right-surface-toggle" size="iconSm" className="size-7 aria-expanded:bg-active aria-expanded:text-primary"
            aria-expanded={surfaceOpen} aria-controls={surfaceOpen ? "right-surface" : undefined}
            aria-label="切换右侧面板" aria-keyshortcuts="Meta+\ Control+\" onClick={toggleSurface}>
            <PanelRight aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}
