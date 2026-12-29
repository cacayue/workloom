import { List, PanelLeftClose } from "lucide-react";
import { type KeyboardEvent, useCallback, useLayoutEffect, useEffect, useRef, useState } from "react";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";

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

export function ReadingOutline({ turns, activeRunId, sideGutter, onSelect, initiallyOpen = false, header }: {
  turns: readonly OutlineTurnItem[];
  activeRunId: string;
  sideGutter: number;
  onSelect: (id: string) => void;
  initiallyOpen?: boolean;
  header?: HTMLElement | null | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(initiallyOpen);
  const toggle = useRef<HTMLButtonElement>(null);
  const overlay = sideGutter < 268;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!overlay || !open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !panel.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [overlay, open]);

  useLayoutEffect(() => {
    const item = panel.current?.querySelector<HTMLElement>('[aria-current="location"]');
    const list = item?.parentElement;
    if (!item || !list) return;
    const row = item.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [activeRunId, open, overlay, header, turns.length]);

  if (!turns.length) return null;

  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape" && open) close();
  }

  const inHeader = overlay && header;
  const outline = (
    <aside
      aria-label={t("readingOutline")}
      style={overlay ? undefined : { left: sideGutter - 64 }}
      className={cn("pointer-events-auto z-20", inHeader ? "relative @max-[18rem]/thread-header:static" : "absolute",
        overlay ? !header && "left-2 top-1" : "top-6")}
      ref={panel}
    >
      <div className="flex h-8 w-8 items-center justify-center">
        <Button onKeyDown={handleKey} ref={toggle} size="iconSm" variant="ghost" aria-expanded={open}
          aria-label={t(open ? "closeReadingOutline" : "openReadingOutline")} title={t(open ? "closeReadingOutline" : "openReadingOutline")}
          onClick={() => setOpen(!open)}>
          {open ? <PanelLeftClose /> : <List />}
        </Button>
      </div>
      {open ? (
        <nav aria-label={t("streamTurns")} className={cn("absolute w-56 text-xs",
          overlay ? "workspace-popup left-0 top-9 rounded-lg border border-hairline bg-surface p-2 shadow-popover" : "pointer-events-none right-0 top-0",
          // The wrapped header can put the trigger at the far right. Anchor to the whole bar instead.
          inHeader && "@max-[18rem]/thread-header:inset-x-2 @max-[18rem]/thread-header:top-full @max-[18rem]/thread-header:z-20 @max-[18rem]/thread-header:w-auto")}>
          <div className={cn("flex h-8 items-center px-3 font-medium text-muted", !overlay && "mr-8")}>{t("readingOutline")}</div>
          <div className="pointer-events-auto mt-1 max-h-[min(52vh,440px)] space-y-0.5 overflow-y-auto">
            {turns.map(turn => {
              const current = turn.runId === activeRunId;
              return (
                <button onKeyDown={handleKey} key={turn.runId} type="button" title={turn.promptSummary}
                  aria-current={current ? "location" : undefined}
                  onClick={() => {
                    onSelect(turn.runId);
                    if (overlay) close();
                  }}
                  className={cn("relative flex w-full items-center gap-2 rounded-md px-3 text-left hover:bg-hover",
                    inHeader ? "min-h-8 py-1" : "h-8",
                    current ? "bg-active font-medium text-primary" : "text-secondary")}>
                  {current && <span className="absolute left-0 h-4 w-0.5 rounded-full bg-signal" />}
                  <span className={inHeader ? "min-w-0 [overflow-wrap:anywhere]" : "truncate"}>{turn.promptSummary}</span>
                  {turn.status === "running" && <span className="ml-auto flex shrink-0 items-center" title={t("processStatusRunning")}><StatusDot tone="sage" /><span className="sr-only">{t("processStatusRunning")}</span></span>}
                </button>
              );
            })}
          </div>
        </nav>
      ) : !overlay && turns.length > 1 && (
        <div className="mt-2 flex max-h-[min(52vh,440px)] flex-col overflow-y-auto">
          {turns.map(turn => (
            <button key={turn.runId} type="button" aria-label={turn.promptSummary}
              aria-current={turn.runId === activeRunId ? "location" : undefined}
              title={turn.promptSummary + "\n" + turn.answerSnippet}
              onClick={() => onSelect(turn.runId)}
              className="group flex h-5 w-8 shrink-0 items-center justify-center rounded-sm hover:bg-hover">
              <span className={cn("h-0.5 rounded-full transition-colors group-hover:w-5",
                turn.runId === activeRunId ? "w-4 bg-signal" : "w-2 bg-muted/50")} />
            </button>
          ))}
        </div>
      )}
    </aside>
  );
  return overlay && header ? createPortal(outline, header) : outline;
}
