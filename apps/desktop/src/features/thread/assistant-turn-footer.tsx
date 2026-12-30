import { MaterialPortal } from "@/components/ui/material-portal";
import { Collapsible } from "@base-ui/react/collapsible";
import { Popover } from "@base-ui/react/popover";
import { ChevronDown, ChevronRight, Ellipsis, GitBranch, Info, RotateCcw } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMessageEntry } from "./message-entry";
import { CopyText } from "./code-block";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";

const USER_COLLAPSE_THRESHOLD_PX = 216;

// Measure text fragments only: a paragraph box can span the entire preview.
function promptPreviewHeight(content: HTMLElement) {
  const top = content.getBoundingClientRect().top;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const limit = 176;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (rect.top >= top + limit) return limit;
      if (rect.bottom > top + limit) return Math.floor(rect.top - top);
    }
  }
  return limit;
}

const overflowingInputs = new WeakMap<object, Set<string>>();

export function CollapsibleUserBubble({
  children, attachments, reveal, history, messageId, source, entryId,
}: { entryId?: string; source?: string; history?: readonly unknown[] | null | undefined; messageId?: string; children: ReactNode; attachments?: ReactNode; reveal?: boolean }) {
  const { t } = useTranslation("workbench");
  // Keep the entire authored input selectable while folded. Never reveal a link target,
  // hidden markup or a thread reference in place of its authorized rendering.
  const multiline = source && source.split("\n", 24).length === 24 &&
    !/workloom-thread:|\]\s*[(\[:]|<[/!a-z?]/i.test(source);
  const contentRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(() => !!(history && messageId && overflowingInputs.get(history)?.has(messageId)));
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const el = contentRef.current;
    // The plain multiline preview has a single line height. CSS clips it to
    // whole lines without measuring every fragment of the original message.
    if (!el || multiline) return;
    // The inner flow-root is never clipped. Read its measured size instead of
    // forcing layout once per message while the transcript is mounting.
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const tall = Math.round(entry.contentRect.height) > USER_COLLAPSE_THRESHOLD_PX;
      if (tall && !expanded && !reveal) {
        el.parentElement?.style.setProperty("--prompt-limit", promptPreviewHeight(el) + "px");
      }
      if (history && messageId) {
        const ids = overflowingInputs.get(history);
        if (!tall) ids?.delete(messageId);
        else if (ids) ids.add(messageId);
        else overflowingInputs.set(history, new Set([messageId]));
      }
      setOverflowing(tall);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [history, messageId, multiline, expanded, reveal, source]);

  const collapsible = multiline || overflowing;
  const clipped = collapsible && !expanded && !reveal;

  return (
    <div className="@container/prompt">
      <div ref={useMessageEntry(entryId)} className="motion-enter motion-enter-still ml-auto flex w-fit max-w-[82%] @max-[480px]/prompt:max-w-[88%] flex-col items-end gap-1.5">
        {attachments}
        <div className="w-full min-w-0 rounded-xl bg-subtle px-3.5 py-2.5 text-primary">
          <div className={cn(clipped && "overflow-hidden", clipped && (multiline ? "max-h-[8lh]" : "max-h-[var(--prompt-limit,176px)]"))}>
            <div ref={contentRef} className="flow-root break-words [&_p]:whitespace-pre-wrap">
              {clipped && multiline ? <p data-i18n-preserve>{source}</p> : children}
            </div>
          </div>
        </div>
        {collapsible && (
          <Button native
            size="xs"
            variant="ghost"
            aria-expanded={expanded}
            onClick={() => setExpanded(prev => !prev)}
            className="text-muted hover:text-primary"
          >
            {t(expanded ? "collapsePrompt" : "expandPrompt")}
            <ChevronDown
              className={cn("size-3 motion-chevron", expanded && "rotate-180")}
              aria-hidden="true"
            />
          </Button>
        )}
      </div>
    </div>
  );
}

export function RevealFold({ reveal = false, initial = false, onToggle, children }: {
  reveal?: boolean; initial?: boolean; onToggle?: ((open: boolean) => void) | undefined; children: ReactNode;
}) {
  const [open, setOpen] = useState(initial);
  return <Collapsible.Root open={open || reveal} onOpenChange={value => { setOpen(value); onToggle?.(value); }}>{children}</Collapsible.Root>;
}

export function TurnProcessFold({ running, count, duration, children, onOpenChange, reveal }: {
  onOpenChange?: (open: boolean) => void; reveal?: boolean; running: boolean; count: number; duration?: string | null; children: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  if (!count) return null;
  return (
    <RevealFold key={String(running)} initial={running} reveal={!!reveal} onToggle={onOpenChange}>
      <div className="border-b border-hairline/70 pb-2">
        <Collapsible.Trigger className="group inline-flex min-h-6 items-center gap-1.5 rounded-sm text-xs text-secondary transition-colors hover:text-primary">
          <StatusDot tone={running ? "sage" : "muted"} pulse={running} />
          <span className="tabular-nums">
            {t(running ? "turnWorking" : "turnWorked")}{duration && ` · ${duration}`} · {t("processSteps", { count })}
          </span>
          <ChevronRight
            className="size-3.5 text-muted motion-chevron group-data-[panel-open]:rotate-90"
            aria-hidden="true"
          />
        </Collapsible.Trigger>
        <CollapsiblePanel className="mt-2 space-y-1.5 border-l border-hairline pl-3 text-xs text-secondary">
          {children}
        </CollapsiblePanel>
      </div>
    </RevealFold>
  );
}

export function MessageActions({ markdown, children, diffShortcut, retryPending, retryInputId }: {
  retryPending?: boolean | undefined;
  retryInputId?: string | undefined;
  markdown?: string | undefined; children?: (close: () => void) => ReactNode;
  diffShortcut?: ((button: HTMLButtonElement) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [menuOpen, setMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const closeOnScroll = (event: Event) => {
      if (event.target instanceof Node && event.target.contains(trigger.current)) setMenuOpen(false);
    };
    document.addEventListener("scroll", closeOnScroll, true);
    return () => document.removeEventListener("scroll", closeOnScroll, true);
  }, [menuOpen]);
  const label = retryPending ? `${t("moreTurnActions")} · ${t("turnRetryPending")}` : t("moreTurnActions");
  const button = <Button native size="iconSm" variant="ghost" data-file-link={diffShortcut ? "" : undefined}
    data-retry-input={retryPending && retryInputId ? retryInputId : undefined}
    className="text-muted aria-expanded:bg-hover" aria-label={label} title={label}
    ref={trigger} aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => {
      setMounted(true);
      setMenuOpen(open => !open);
    }}>
    <Ellipsis className="size-3.5" aria-hidden="true" />
  </Button>;
  return <>
    {button}
    {mounted && <Popover.Root open={menuOpen} onOpenChange={setMenuOpen}>
      <MaterialPortal as={Popover.Portal}>
        <Popover.Positioner anchor={trigger} side="bottom" align="start" sideOffset={6} className="z-50">
          <Popover.Popup finalFocus={trigger} className={popoverSurfaceClass("w-52 max-w-[calc(100vw-24px)] max-h-[var(--available-height)] overflow-y-auto p-1.5 text-xs")}>
            {diffShortcut && <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => {
              setMenuOpen(false);
              if (trigger.current) diffShortcut(trigger.current);
            }}>{t("reviewGitDiff")}</Button>}
            {markdown !== undefined && <CopyText text={markdown} label={t("streamCopyMessage")} showLabel />}
            {children?.(() => setMenuOpen(false))}
          </Popover.Popup>
        </Popover.Positioner>
      </MaterialPortal>
    </Popover.Root>}
  </>;
}

export function AssistantTurnFooter({
  markdown, timestamp, model, duration, details, retryPending, retryInputId, onRetry, onFork, forkReason, branchCount = 0, bodyAction, compact, diffShortcut,
}: {
  markdown?: string | undefined; timestamp?: ReactNode; model?: string | undefined; duration?: string | null;
  details: ReactNode; retryPending?: boolean; retryInputId?: string | undefined; onRetry?: (() => void) | undefined; onFork?: (() => void) | undefined;
  forkReason?: string | undefined; branchCount?: number;
  bodyAction?: ReactNode; compact?: boolean;
  diffShortcut?: ((button: HTMLButtonElement) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const retryLabel = t(retryPending ? "replayTurnRetry" : "retryTurn");
  const retryHintId = useId();
  const retryHint = retryPending ? t("turnReplayHint") : undefined;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const menu = (
    <MessageActions markdown={markdown} diffShortcut={diffShortcut} retryPending={retryPending} retryInputId={retryInputId}>
      {close => <>
        <button
          type="button"
          disabled={!onRetry}
          aria-describedby={retryHint ? retryHintId : undefined}
          onClick={() => {
            close();
            onRetry?.();
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover disabled:opacity-50"
        >
          <RotateCcw className="size-3.5 text-secondary" aria-hidden="true" />
          <span title={retryLabel}>{retryPending ? retryLabel : t("retryTurnShort")}</span>
        </button>
        {retryHint && <p id={retryHintId} className="px-2 pb-1.5 text-xs text-secondary">{retryHint}</p>}
        <button
          type="button"
          disabled={!onFork}
          title={!onFork ? forkReason : undefined}
          onClick={() => {
            close();
            onFork?.();
          }}
          className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-2">
            <GitBranch className="size-3.5 text-secondary" aria-hidden="true" />
            <span>{t("forkTurn")}</span>
          </span>
          <ChevronRight className="size-3 text-muted" aria-hidden="true" />
        </button>
        {!onFork && (
          <p className="px-2 pt-0.5 pb-1 text-[11px] text-muted">{forkReason ?? t("forkUnavailable")}</p>
        )}
        {details && <button
          type="button"
          onClick={() => {
            close();
            setDetailsOpen(prev => !prev);
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover"
        >
          <Info className="size-3.5 text-secondary" aria-hidden="true" />
          <span>{t(detailsOpen ? "hideRunDetails" : "runDetails")}</span>
        </button>}

      </>}
    </MessageActions>
  );
  if (compact) return <>{menu}{branchCount > 0 && <span className="inline-flex items-center gap-1 text-muted" title={t("branchCount", { count: branchCount })}><GitBranch aria-hidden className="size-3" />{branchCount}</span>}</>;

  return (
    <div className="space-y-2 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex items-center gap-0.5">
          <Button native
            size="iconSm"
            variant="ghost"
            aria-label={retryLabel}
            aria-description={retryHint}
            title={onRetry ? retryLabel : t("retryTurnUnavailable")}
            disabled={!onRetry}
            onClick={onRetry}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </Button>
          {menu}
          <span className="text-muted">{timestamp}</span>
          {branchCount > 0 && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-hairline bg-subtle px-2 py-0.5 text-[11px] text-secondary tabular-nums">
              <GitBranch className="size-3" aria-hidden="true" />
              {t("branchCount", { count: branchCount })}
            </span>
          )}
        </div>
        {(model || duration) && <div className="flex items-center gap-2 font-mono-code text-[11px] text-muted tabular-nums">
          <span className="text-meta">{model}</span>
          {model && duration && <span aria-hidden="true">·</span>}
          <span>{duration}</span>
        </div>}
        {bodyAction}
      </div>

      {detailsOpen && (
        <div className="space-y-1 rounded-lg border border-hairline bg-subtle/60 px-3 py-2 font-mono-code text-[11px]/5 text-secondary">
          {details}
        </div>
      )}
    </div>
  );
}
