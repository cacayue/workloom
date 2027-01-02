import { List, PanelLeftClose, Pin } from "lucide-react";
import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useLayoutEffect, useEffect, useRef, useState } from "react";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useTranslation } from "react-i18next";

export interface OutlineTurnItem {
  readonly runId: string;
  readonly index: number;
  readonly promptSummary: string;
  readonly answerSnippet: string;
  readonly status: "completed" | "running";
}

export function useOutlineGutter() {
  const [sideGutter, setSideGutter] = useState(0);
  const paneRef = useCallback((pane: HTMLElement | null) => {
    if (!pane) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSideGutter((entry.contentRect.width - 760) / 2);
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);
  return { paneRef, sideGutter };
}

export function ReadingOutline({ turns, activeRunId, sideGutter, onSelect, initiallyOpen = false }: {
  turns: readonly OutlineTurnItem[];
  activeRunId: string;
  sideGutter: number;
  onSelect: (id: string) => void;
  initiallyOpen?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const [mode, setMode] = useState<"closed" | "preview" | "pinned">(initiallyOpen ? "pinned" : "closed");
  const open = mode !== "closed";
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const toggle = useRef<HTMLButtonElement>(null);
  const overlay = sideGutter < 268;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open || (!overlay && mode === "pinned")) return;
    function escape(event: KeyboardEvent) {
      if (mode === "preview" && event.key === "Escape") setMode("closed");
    }
    document.addEventListener("keydown", escape);
    function dismiss(event: Event) {
      if (event.target instanceof Node && !panel.current?.contains(event.target)) setMode("closed");
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [overlay, open, mode]);

  useLayoutEffect(() => {
    const item = panel.current?.querySelector<HTMLElement>('[aria-current="location"]');
    const list = item?.parentElement;
    if (!item || !list) return;
    const row = item.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [activeRunId, open, overlay, turns.length]);

  if (!turns.length) return null;

  function close() {
    setMode("closed");
    toggle.current?.focus();
  }

  function handleKey(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      close();
    }
  }

  const action = mode === "preview" ? "pinReadingOutline" : open ? "closeReadingOutline" : "openReadingOutline";

  return (
    <aside
      aria-label={t("readingOutline")}
      style={{ left: Math.max(0, sideGutter - 64) }}
      className="pointer-events-auto absolute top-6 z-20"
      ref={panel}
      onPointerEnter={() => window.clearTimeout(timer.current)}
      onPointerLeave={() => {
        window.clearTimeout(timer.current);
        if (mode === "preview" && !panel.current?.querySelector("nav :focus-visible")) {
          timer.current = window.setTimeout(() => setMode(current => current === "preview" ? "closed" : current), 180);
        }
      }}
    >
      <div className="flex h-8 w-8 items-center justify-center">
        <Button onKeyDown={handleKey} ref={toggle} size="iconSm" className="size-8 hover:bg-hover [&_svg]:size-4" variant="ghost" aria-expanded={open}
          aria-label={t(action)}
          onPointerEnter={event => {
            if (event.pointerType !== "mouse" || open) return;
            timer.current = window.setTimeout(() => setMode("preview"), 220);
          }}
          onPointerLeave={() => window.clearTimeout(timer.current)}
          onClick={() => {
            window.clearTimeout(timer.current);
            setMode(mode === "pinned" ? "closed" : "pinned");
          }}>
          {mode === "preview" ? <Pin /> : open ? <PanelLeftClose /> : <List />}
        </Button>
      </div>
      {open ? (
        <nav aria-label={t("streamTurns")} className={cn("absolute w-56 text-xs",
          overlay ? "workspace-popup left-0 top-9 rounded-lg border border-hairline bg-surface p-2 shadow-popover" : "pointer-events-none right-0 top-0")}>
          <div className={cn("flex h-8 items-center px-3 font-medium text-muted", !overlay && "mr-8")}>{t("readingOutline")}</div>
          <div className="pointer-events-auto mt-1 max-h-[min(52vh,440px)] space-y-0.5 overflow-y-auto">
            {turns.map(turn => {
              const current = turn.runId === activeRunId;
              return (
                <button onKeyDown={handleKey} key={turn.runId} type="button" title={turn.promptSummary}
                  aria-current={current ? "location" : undefined}
                  onClick={() => {
                    onSelect(turn.runId);
                    if (overlay || mode === "preview") close();
                  }}
                  className={cn("relative flex w-full items-center gap-2 rounded-md px-3 text-left hover:bg-hover",
                    overlay ? "min-h-8 py-1" : "h-8",
                    current ? "bg-active font-medium text-primary" : "text-secondary")}>
                  {current && <span className="absolute left-0 h-4 w-0.5 rounded-full bg-signal" />}
                  <span className={overlay ? "min-w-0 [overflow-wrap:anywhere]" : "truncate"}>{turn.promptSummary}</span>
                  {turn.status === "running" && <span className="ml-auto flex shrink-0 items-center" title={t("processStatusRunning")}><StatusDot tone="sage" /><span className="sr-only">{t("processStatusRunning")}</span></span>}
                </button>
              );
            })}
          </div>
        </nav>
      ) : turns.length > 1 && (
        <div className="group/rail mt-2 flex max-h-[min(52vh,440px)] flex-col overflow-y-auto [scrollbar-width:none]">
          {turns.map(turn => (
            <button key={turn.runId} type="button" aria-label={turn.promptSummary}
              aria-current={turn.runId === activeRunId ? "location" : undefined}
              title={turn.promptSummary + "\n" + turn.answerSnippet}
              onClick={() => onSelect(turn.runId)}
              className={cn("group/turn flex h-5 shrink-0 items-center justify-center rounded-sm", sideGutter < 40 ? "w-3 sm:w-6" : "w-8")}>
              <span className={cn(
                "pointer-events-none h-0.5 shrink-0 rounded-full motion-safe:transition-transform motion-safe:duration-150",
                sideGutter < 40 ? "w-3 sm:w-6" : "w-7",
                turn.runId === activeRunId
                  ? "scale-x-75 bg-signal group-hover/rail:scale-x-90"
                  : "scale-x-50 bg-muted/60 group-hover/rail:scale-x-75 group-hover/turn:bg-primary group-focus-visible/turn:bg-primary",
                "group-hover/turn:scale-x-100! group-focus-visible/turn:scale-x-100! group-hover/turn:scale-y-150 group-focus-visible/turn:scale-y-150",
              )} />
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
