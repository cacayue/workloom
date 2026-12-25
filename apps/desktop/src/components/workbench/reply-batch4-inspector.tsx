import { useLayoutEffect, useRef } from "react";
import { FileCode2, GitPullRequest, Globe, Image as ImageIcon, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { Batch3StaticReportPane } from "./reply-batch3-members";
import type { Batch4ArtifactItem } from "./reply-batch4-fixtures";

export interface Batch4Tab {
  readonly id: string;
  readonly sourceKey: string;
  readonly item: Batch4ArtifactItem;
  readonly title: string;
}

function TabIcon({ kind }: { kind: Batch4ArtifactItem["kind"] }) {
  if (kind === "html") return <Globe aria-hidden className="size-3.5 shrink-0 text-sage" />;
  if (kind === "report") return <FileCode2 aria-hidden className="size-3.5 shrink-0 text-blue" />;
  if (kind === "image") return <ImageIcon aria-hidden className="size-3.5 shrink-0 text-amber" />;
  return <GitPullRequest aria-hidden className="size-3.5 shrink-0 text-sage" />;
}

export function Batch4Inspector({
  open,
  width,
  onResize,
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onClosePanel,
  onBackToSource,
  panelRef,
}: {
  open: boolean;
  width: number;
  onResize: (next: number) => void;
  tabs: readonly Batch4Tab[];
  activeTabId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onClosePanel: () => void;
  onBackToSource: (tab: Batch4Tab) => void;
  panelRef: React.RefObject<HTMLElement | null>;
}) {
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
  const activeTabElRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (open) activeTabElRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open, activeTab?.id, tabs.length]);

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      hidden={!open}
      aria-label="右侧成果检查器"
      data-active-tab-id={activeTab?.id ?? ""}
      onKeyDownCapture={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          if (activeTab) onBackToSource(activeTab);
          else onClosePanel();
        }
      }}
      style={{ width }}
      className={cn(
        "relative z-20 flex min-h-0 max-w-full shrink-0 flex-col border-l border-hairline bg-surface outline-none",
        "max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:!w-full",
        "[&[hidden]]:hidden",
      )}
    >
      <div
        aria-hidden
        className="absolute inset-y-0 -left-1 z-30 w-2 cursor-col-resize touch-none max-md:hidden"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            onResize(Math.min(680, Math.max(320, window.innerWidth - e.clientX)));
          }
        }}
      />

      <header className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-1.5">
        <div
          role="tablist"
          aria-label="成果标签"
          className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
        >
          {tabs.length === 0 ? (
            <span className="px-2 text-xs text-muted">暂无打开的成果</span>
          ) : (
            tabs.map((tab) => {
              const selected = activeTab?.id === tab.id;
              return (
                <div
                  key={tab.id}
                  ref={selected ? activeTabElRef : null}
                  data-inspector-tab={tab.id}
                  className={cn(
                    "group flex h-7 max-w-[190px] shrink-0 items-center gap-1 rounded-sm border pr-0.5 pl-2 text-xs",
                    selected
                      ? "border-hairline bg-surface text-primary"
                      : "border-transparent text-secondary hover:bg-hover hover:text-primary",
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    title={tab.title}
                    onClick={() => onSelectTab(tab.id)}
                    className="flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1 text-left focus-visible:outline-1 focus-visible:outline-offset-1"
                  >
                    <TabIcon kind={tab.item.kind} />
                    <span className="truncate font-medium">{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`关闭标签 ${tab.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-xs text-muted hover:bg-active hover:text-primary focus-visible:outline-1"
                  >
                    <X aria-hidden className="size-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
        <Button
          type="button"
          size="iconSm"
          variant="ghost"
          aria-label="收起右栏"
          onClick={onClosePanel}
        >
          <X aria-hidden className="size-3.5" />
        </Button>
      </header>

      {activeTab && (
        <div className="flex min-h-0 flex-1 flex-col" data-source-key={activeTab.sourceKey}>
          {(activeTab.item.kind === "html" || activeTab.item.kind === "report") &&
          activeTab.item.file ? (
            <Batch3StaticReportPane
              sourceLabel={activeTab.item.sourceLabel}
              path={activeTab.item.pathOrRef}
              content={activeTab.item.file.content}
              onBackToSource={() => onBackToSource(activeTab)}
            />
          ) : activeTab.item.kind === "image" && activeTab.item.imageDataUrl ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-primary">{activeTab.item.title}</span>
                <span className="text-muted">{activeTab.item.sourceLabel}</span>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => onBackToSource(activeTab)}
                >
                  返回来源
                </Button>
              </div>
              <div className="overflow-hidden rounded-lg border border-hairline bg-canvas p-2">
                <img
                  src={activeTab.item.imageDataUrl}
                  alt={activeTab.item.title}
                  className="block h-auto w-full rounded-md"
                />
              </div>
              <p className="text-secondary">{activeTab.item.summary}</p>
            </div>
          ) : activeTab.item.kind === "pr" && activeTab.item.prMeta ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="sage">PR #{activeTab.item.prMeta.number}</Badge>
                <Badge tone="amber">未核实创建</Badge>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => onBackToSource(activeTab)}
                >
                  返回来源
                </Button>
              </div>
              <dl className="space-y-2 rounded-lg border border-hairline bg-subtle/40 p-3">
                <div>
                  <dt className="text-[11px] text-muted">来源状态</dt>
                  <dd className="text-primary">{activeTab.item.prMeta.provenance}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted">关联分支</dt>
                  <dd className="font-mono text-primary">{activeTab.item.prMeta.branch}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted">链接</dt>
                  <dd className="break-all font-mono text-secondary">{activeTab.item.prMeta.url}</dd>
                </div>
              </dl>
            </div>
          ) : null}
        </div>
      )}
    </aside>
  );
}
