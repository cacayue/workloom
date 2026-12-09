import { ListTree, PanelLeftClose } from "lucide-react";
import { type MouseEvent, useState } from "react";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";

export interface OutlineTurnItem {
  readonly runId: string;
  readonly index: number;
  readonly promptSummary: string;
  readonly answerSnippet: string;
  readonly status: "completed" | "running";
}

function resolveIndexFromPointer(itemCount: number, rect: DOMRect, clientY: number): number {
  if (itemCount <= 1 || rect.height <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  return Math.round(ratio * (itemCount - 1));
}

function topPercentOf(index: number, count: number): number {
  if (count <= 1) return 50;
  return (index / (count - 1)) * 100;
}

export function ProgressiveOutlineRail({
  turns,
  activeRunId,
  sideGutter,
  forceMode,
  initialHoverIndex = null,
  onSelect,
}: {
  readonly turns: readonly OutlineTurnItem[];
  readonly activeRunId: string;
  readonly sideGutter: number;
  readonly forceMode?: "auto" | "bar" | "blog";
  readonly initialHoverIndex?: number | null;
  readonly onSelect: (runId: string) => void;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(initialHoverIndex);
  const [manualOverride, setManualOverride] = useState<"bar" | "blog" | null>(null);

  if (turns.length < 2) return null;

  const autoMode: "hidden" | "bar" | "blog" =
    sideGutter >= 216 ? "blog" : sideGutter >= 48 ? "bar" : "hidden";

  const mode: "hidden" | "bar" | "blog" =
    autoMode === "hidden" && forceMode !== "blog" && forceMode !== "bar"
      ? "hidden"
      : forceMode && forceMode !== "auto"
        ? forceMode
        : manualOverride ?? autoMode;

  if (mode === "hidden") return null;

  if (mode === "blog") {
    return (
      <aside
        aria-label="对话目录"
        className="pointer-events-auto absolute top-6 left-4 z-20 flex max-h-[calc(100%-3rem)] w-48 flex-col"
      >
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
            <ListTree className="size-3.5" aria-hidden="true" />
            <span>目录</span>
            <span className="font-mono-code tabular-nums">({turns.length})</span>
          </span>
          <Button
            size="iconSm"
            variant="ghost"
            aria-label="收起为极简横杠"
            title="收起为横杠"
            onClick={() => setManualOverride("bar")}
          >
            <PanelLeftClose className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
        <nav aria-label="对话轮次目录" className="space-y-0.5 overflow-y-auto pr-1">
          {turns.map(turn => {
            const isActive = turn.runId === activeRunId;
            return (
              <button
                key={turn.runId}
                type="button"
                aria-current={isActive ? "location" : undefined}
                onClick={() => onSelect(turn.runId)}
                className={cn(
                  "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                  isActive
                    ? "bg-active font-medium text-primary"
                    : "text-secondary hover:bg-hover hover:text-primary",
                )}
              >
                <span className="mt-0.5 shrink-0 font-mono-code text-[10px] text-muted tabular-nums">
                  {String(turn.index).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1 truncate">{turn.promptSummary}</span>
                {turn.status === "running" && (
                  <span className="mt-1 shrink-0">
                    <StatusDot tone="sage" pulse />
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>
    );
  }

  const currentIdx = turns.findIndex(t => t.runId === activeRunId);
  const resolvedHover =
    hoverIndex !== null && hoverIndex >= 0 && hoverIndex < turns.length ? hoverIndex : null;
  const activeItem = resolvedHover !== null ? turns[resolvedHover] ?? null : null;
  const railHeightPx = Math.min(260, Math.max(28, (turns.length - 1) * 12));

  function updateFromPointer(event: MouseEvent<HTMLButtonElement>) {
    const idx = resolveIndexFromPointer(
      turns.length,
      event.currentTarget.getBoundingClientRect(),
      event.clientY,
    );
    setHoverIndex(idx);
  }

  return (
    <div className="pointer-events-auto absolute top-1/2 left-4 z-20 -translate-y-1/2 select-none">
      <div className="relative w-8" style={{ height: railHeightPx }}>
        <button
          type="button"
          aria-label={activeItem ? `跳至第 ${activeItem.index} 轮：${activeItem.promptSummary}` : "对话进度横杠导航"}
          onMouseMove={updateFromPointer}
          onMouseLeave={() => setHoverIndex(null)}
          onMouseDown={event => event.preventDefault()}
          onFocus={() => setHoverIndex(prev => prev ?? (currentIdx >= 0 ? currentIdx : 0))}
          onBlur={() => setHoverIndex(null)}
          onClick={event => {
            const idx = resolveIndexFromPointer(
              turns.length,
              event.currentTarget.getBoundingClientRect(),
              event.clientY,
            );
            const target = turns[idx];
            if (target) onSelect(target.runId);
            event.currentTarget.blur();
          }}
          onKeyDown={event => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setHoverIndex(prev => Math.min(turns.length - 1, (prev ?? currentIdx) + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setHoverIndex(prev => Math.max(0, (prev ?? currentIdx) - 1));
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (activeItem) onSelect(activeItem.runId);
            }
          }}
          className="absolute inset-0 cursor-pointer rounded-sm bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-strong"
        >
          {turns.map((turn, idx) => {
            const top = `${topPercentOf(idx, turns.length)}%`;
            const isCurrent = turn.runId === activeRunId;
            const distance = resolvedHover === null ? null : Math.abs(idx - resolvedHover);
            const scaleClass =
              distance === 0
                ? "scale-x-100"
                : distance === 1
                  ? "scale-x-[0.667]"
                  : distance === 2
                    ? "scale-x-[0.417]"
                    : isCurrent && resolvedHover === null
                      ? "scale-x-[0.667]"
                      : "scale-x-[0.333]";

            return (
              <span
                key={turn.runId}
                aria-hidden="true"
                style={{ top }}
                className={cn(
                  "pointer-events-none absolute left-0 h-0.5 w-6 origin-left -translate-y-1/2 rounded-full transition-transform duration-150",
                  scaleClass,
                  isCurrent
                    ? "bg-ink"
                    : distance === 0
                      ? "bg-primary/80"
                      : "bg-muted/60",
                )}
              />
            );
          })}

          {activeItem && resolvedHover !== null && (
            <span
              className="pointer-events-none absolute left-8 w-72 -translate-y-1/2"
              style={{ top: `${topPercentOf(resolvedHover, turns.length)}%` }}
            >
              <span
                className={popoverSurfaceClass(
                  "block rounded-xl bg-surface/85 p-3 text-left backdrop-blur-xl backdrop-saturate-150",
                )}
              >
                <span className="block truncate text-xs font-medium text-primary">
                  {activeItem.promptSummary}
                </span>
                <span className="mt-1 line-clamp-3 block text-xs/5 text-secondary">
                  {activeItem.answerSnippet}
                </span>
              </span>
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
