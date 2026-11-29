import { Tabs } from "@base-ui/react/tabs";
import { ArrowLeft, ArrowRight, MessageSquare, PanelLeft, PanelRight, Plus, SquarePen, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import { draftHasUserContent, draftTitle, type DraftSession } from "@/features/thread/draft-store";
import { threadStatus, threadTitle } from "@/features/thread/thread-index";
import { useUiStore } from "@/stores/ui-store";
import { StatusDot } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { parseTabId, type useThreadTabs, type WorkbenchTabId } from "./use-thread-tabs";

export function WorkbenchTopBar({ tabs, rows, drafts, sidebarOpen, toggleSidebar, openNew, onClose, canClose, onFocusTarget }: {
  tabs: ReturnType<typeof useThreadTabs>;
  rows: ReadonlyMap<string, ThreadSummary>;
  drafts: Readonly<Record<string, DraftSession>>;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  openNew: () => void;
  onClose: (id: WorkbenchTabId) => void;
  canClose: (id: WorkbenchTabId) => boolean;
  onFocusTarget: (node: HTMLElement | null) => void;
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

  function close(id: WorkbenchTabId) {
    if (!canClose(id)) return;
    focusAfterClose.current = true;
    onClose(id);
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
            const parsed = parseTabId(id);
            const thread = parsed.kind === "thread" ? rows.get(parsed.value) : undefined;
            const draft = parsed.kind === "draft" ? drafts[parsed.value] : undefined;
            const title = parsed.kind === "draft" ? draftTitle(draft) : threadTitle(thread);
            const status = parsed.kind === "draft" ? { tone: "muted", label: "草稿" } as const : threadStatus(thread);
            const closable = canClose(id);
            return (
              <div key={tabs.handoffKey(id)} role="presentation" className="relative flex shrink-0 items-center border-r border-hairline bg-surface has-aria-selected:bg-canvas">
                <Tabs.Tab
                  value={id}
                  title={title}
                  aria-keyshortcuts={closable ? "Delete" : undefined}
                  onKeyDown={event => {
                    if (event.key !== "Delete" || !closable) return;
                    event.preventDefault();
                    close(id);
                  }}
                  className="relative flex h-full max-w-[200px] min-w-[96px] items-center gap-2 pr-7 pl-2.5 text-left text-[12px] text-secondary hover:bg-hover hover:text-primary focus-visible:z-10 focus-visible:-outline-offset-3 aria-selected:font-medium aria-selected:text-primary after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-px after:h-px after:bg-transparent aria-selected:after:bg-canvas"
                >
                  <span className="flex shrink-0 items-center">
                    {thread?.block ? (
                      <StatusDot tone={status.tone} pulse={status.label === "运行中"} />
                    ) : draft && draftHasUserContent(draft) ? (
                      <SquarePen className="size-3.5 text-amber" aria-hidden="true" />
                    ) : (
                      <MessageSquare className="size-3.5 text-muted" aria-hidden="true" />
                    )}
                    <span className="sr-only">{status.label}：</span>
                  </span>
                  <span className="truncate">{title}</span>
                </Tabs.Tab>
                <Button size="iconSm" tabIndex={-1} disabled={!closable}
                  aria-label={`关闭标签：${title}`} title={closable ? "关闭标签（Delete）" : "至少保留一个对话标签"}
                  onClick={() => close(id)} className="absolute right-1.5 z-10 size-5 text-muted hover:text-primary [&_svg]:size-3">
                  <X aria-hidden="true" />
                </Button>
              </div>
            );
          })}
        </Tabs.List>}
        <Tooltip content="新建对话标签" shortcut="⌘N" side="bottom">
          <Button ref={add} size="icon" aria-label="新建对话标签" aria-keyshortcuts="Meta+N Control+N" onClick={openNew}
            className="h-full w-9 rounded-none text-muted hover:text-primary [&_svg]:size-3.5">
            <Plus aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
      <div className="flex h-full shrink-0 items-center border-l border-hairline px-2">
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
