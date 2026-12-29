import { useLayoutEffect, useRef } from "react";
import { GitCompareArrows, Globe, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Batch3TurnDiff } from "./reply-batch3-diff-fixtures";
import { Batch3DiffPane } from "./reply-batch3-diff-pane";
import type { Batch3Member } from "./reply-batch3-fixtures";
import { Batch3MemberPane, Batch3StaticReportPane } from "./reply-batch3-members";
import type { Batch3Tab } from "./reply-batch3-tabs";

function TabIcon({ kind }: { kind: Batch3Tab["kind"] }) {
  if (kind === "member") return <Users aria-hidden className="size-3.5 shrink-0 text-sage" />;
  if (kind === "file") return <Globe aria-hidden className="size-3.5 shrink-0 text-blue" />;
  return <GitCompareArrows aria-hidden className="size-3.5 shrink-0 text-amber" />;
}

export function Batch3Inspector({
  open,
  width,
  onResize,
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onClosePanel,
  members,
  memberDrafts,
  onMemberDraftChange,
  onOpenMemberReport,
  getReportContent,
  onBackFromReport,
  turnsByRunId,
  truncated,
  selectedPathByRun,
  onSelectDiffPath,
  simulateError,
  onRetryError,
  onSwitchTurn,
  onOpenTurnReport,
  diffScrollPositions,
  panelRef,
}: {
  open: boolean;
  width: number;
  onResize: (next: number) => void;
  tabs: readonly Batch3Tab[];
  activeTabId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onClosePanel: () => void;
  members: readonly Batch3Member[];
  memberDrafts: Readonly<Record<string, string>>;
  onMemberDraftChange: (memberId: string, value: string) => void;
  onOpenMemberReport: (member: Batch3Member, button: HTMLButtonElement) => void;
  getReportContent: (tab: Extract<Batch3Tab, { kind: "file" }>) => string;
  onBackFromReport: (tab: Extract<Batch3Tab, { kind: "file" }>) => void;
  turnsByRunId: Readonly<Record<string, Batch3TurnDiff>>;
  truncated: boolean;
  selectedPathByRun: Readonly<Record<string, string>>;
  onSelectDiffPath: (runId: string, path: string) => void;
  simulateError: boolean;
  onRetryError: () => void;
  onSwitchTurn: (runId: string) => void;
  onOpenTurnReport: (turn: Batch3TurnDiff) => void;
  diffScrollPositions: React.MutableRefObject<Map<string, number>>;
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
      aria-label="右侧检查器"
      data-active-tab-id={activeTab?.id ?? ""}
      onKeyDownCapture={(e) => {
        if (
          e.key === "Escape" &&
          !e.defaultPrevented &&
          !panelRef.current?.querySelector('[aria-expanded="true"][role="combobox"]')
        ) {
          e.preventDefault();
          if (activeTab?.kind === "file") {
            onCloseTab(activeTab.id);
          } else {
            onClosePanel();
          }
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
          aria-label="检查器标签"
          className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
        >
          {tabs.length === 0 ? (
            <span className="px-2 text-xs text-muted">暂无打开的标签</span>
          ) : (
            tabs.map((tab) => {
              const selected = activeTab?.id === tab.id;
              return (
                <div
                  key={tab.id}
                  ref={selected ? activeTabElRef : null}
                  data-inspector-tab={tab.id}
                  className={cn(
                    "group flex h-7 max-w-[180px] shrink-0 items-center gap-1 rounded-sm border pr-0.5 pl-2 text-xs",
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
                    <TabIcon kind={tab.kind} />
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
        <div className="flex min-h-0 flex-1 flex-col">
          {activeTab.kind === "member" ? (
            (() => {
              const member = members.find((m) => m.childThreadId === activeTab.childThreadId);
              if (!member) return null;
              return (
                <Batch3MemberPane
                  member={member}
                  draft={memberDrafts[member.childThreadId] ?? ""}
                  onDraftChange={(value) => onMemberDraftChange(member.childThreadId, value)}
                  onOpenReport={onOpenMemberReport}
                />
              );
            })()
          ) : activeTab.kind === "file" ? (
            <Batch3StaticReportPane
              sourceLabel={activeTab.sourceLabel}
              path={activeTab.path}
              content={getReportContent(activeTab)}
              onBackToSource={() => onBackFromReport(activeTab)}
            />
          ) : (
            (() => {
              const turn = turnsByRunId[activeTab.runId];
              const otherTurn =
                activeTab.runId === "run-turn-1"
                  ? turnsByRunId["run-turn-2"]!
                  : turnsByRunId["run-turn-1"]!;
              if (!turn) return null;
              return (
                <Batch3DiffPane
                  turn={turn}
                  truncated={truncated}
                  selectedPath={selectedPathByRun[turn.runId] ?? turn.summary.files[0]!.path}
                  onSelectPath={(path) => onSelectDiffPath(turn.runId, path)}
                  simulateError={simulateError}
                  onRetryError={onRetryError}
                  onSwitchTurn={onSwitchTurn}
                  otherTurn={otherTurn}
                  onOpenTurnReport={
                    turn.reportFile ? () => onOpenTurnReport(turn) : undefined
                  }
                  scrollPositions={diffScrollPositions}
                />
              );
            })()
          )}
        </div>
      )}
    </aside>
  );
}
