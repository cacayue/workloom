import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  Lock,
  MessageSquarePlus,
  Pencil,
  Quote,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { citationAccent } from "./citation-highlight";

const isLongCitationExcerpt = (text: string) => text.length > 56 || text.includes("\n");

export type CitationCardStatus =
  | "ok"
  | "loading"
  | "error"
  | "weak_identity"
  | "not_found"
  | "ambiguous"
  | "unavailable";

export function CitationExcerptCard({
  id,
  excerpt,
  note,
  sourceLabel,
  status = "ok",
  statusMessage,
  active = false,
  editable = false,
  onLocate,
  onEdit,
  onRemove,
  onRetry,
  labels,
  className,
}: {
  id?: string | undefined;
  excerpt: string;
  note?: string | undefined;
  sourceLabel?: string | undefined;
  status?: CitationCardStatus | undefined;
  statusMessage?: string | undefined;
  active?: boolean | undefined;
  editable?: boolean | undefined;
  onLocate?: ((trigger: HTMLButtonElement | null) => void) | undefined;
  onEdit?: ((trigger: HTMLButtonElement | null) => void) | undefined;
  onRemove?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  labels: {
    expand: string;
    collapse: string;
    expandShort: string;
    collapseShort: string;
    edit: string;
    remove: string;
    retry: string;
    notePrefix?: string | undefined;
  };
  className?: string | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = isLongCitationExcerpt(excerpt);
  const annotated = Boolean(note?.trim());
  const accent = citationAccent(annotated);
  const isWarning = status === "weak_identity" || status === "not_found" || status === "ambiguous";
  const isUnavailable = status === "unavailable";

  const borderColor = isUnavailable
    ? "var(--accent-stale)"
    : isWarning
      ? "var(--accent-amber)"
      : accent;

  return (
    <div
      data-citation-card=""
      style={{
        borderLeftColor: borderColor,
        ...(active && !isUnavailable && !isWarning
          ? { backgroundColor: `color-mix(in srgb, ${accent} 14%, var(--bg-subtle))` }
          : undefined),
      }}
      className={cn(
        "flex items-start gap-1.5 rounded-md border-l-2 bg-subtle px-2.5 py-1.5 text-left",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-start gap-1">
          {onLocate ? (
            <button
              id={id}
              type="button"
              title={expanded ? undefined : excerpt}
              onClick={e => onLocate(e.currentTarget)}
              className="flex min-w-0 flex-1 cursor-pointer items-start gap-1.5 rounded-sm text-left text-xs text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-strong"
            >
              <Quote size={12} className="mt-0.5 shrink-0" style={{ color: accent }} aria-hidden="true" />
              <span className={cn("min-w-0 flex-1", expanded ? "whitespace-pre-wrap break-words" : "truncate")}>
                {excerpt}
              </span>
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-start gap-1.5 text-xs text-secondary">
              <Quote size={12} className="mt-0.5 shrink-0" style={{ color: accent }} aria-hidden="true" />
              <span className={cn("min-w-0 flex-1", expanded ? "whitespace-pre-wrap break-words" : "truncate")}>
                {excerpt}
              </span>
            </div>
          )}
          {long && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-label={expanded ? labels.collapse : labels.expand}
              onClick={() => setExpanded(prev => !prev)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-sm px-1 py-0.5 text-[11px] text-secondary hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-strong"
            >
              {expanded ? (
                <>
                  <ChevronUp size={12} aria-hidden="true" />
                  <span>{labels.collapseShort}</span>
                </>
              ) : (
                <>
                  <ChevronDown size={12} aria-hidden="true" />
                  <span>{labels.expandShort}</span>
                </>
              )}
            </button>
          )}
        </div>
        {sourceLabel && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
            <span>{sourceLabel}</span>
          </div>
        )}
        {status === "loading" && statusMessage && (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-secondary">
            <Loader2 size={11} className="shrink-0 animate-spin" aria-hidden="true" />
            <span>{statusMessage}</span>
          </p>
        )}
        {status === "error" && statusMessage && (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-danger">
            <span className="inline-flex items-center gap-1">
              <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
              {statusMessage}
            </span>
            {onRetry && (
              <Button size="xs" variant="outline" onClick={onRetry}>
                <RotateCcw className="size-3" aria-hidden="true" />
                {labels.retry}
              </Button>
            )}
          </div>
        )}
        {(isWarning || isUnavailable) && statusMessage && (
          <p className={cn("mt-0.5 flex items-center gap-1 text-[11px]", isUnavailable ? "text-stale" : "text-amber")}>
            {isUnavailable ? (
              <Lock size={11} className="shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
            )}
            <span>{statusMessage}</span>
          </p>
        )}
        {annotated &&
          (editable && onEdit ? (
            <button
              type="button"
              onClick={e => onEdit(e.currentTarget)}
              className="mt-1 block w-full cursor-pointer rounded-sm text-left text-[13px]/5 text-primary break-words hover:underline focus-visible:outline-2 focus-visible:outline-strong"
            >
              {note}
            </button>
          ) : (
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px]/5 text-primary">
              {labels.notePrefix ? `${labels.notePrefix}${note}` : note}
            </p>
          ))}
      </div>
      {editable && (onEdit || onRemove) && (
        <div className="flex shrink-0 items-center gap-0.5">
          {onEdit && (
            <Button
              size="iconSm"
              aria-label={labels.edit}
              onClick={e => onEdit(e.currentTarget)}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          {onRemove && (
            <Button
              size="iconSm"
              aria-label={labels.remove}
              onClick={onRemove}
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function computeSelectionPopupPosition(
  rect: { left: number; top: number; bottom: number; avoidBottom?: number | undefined },
  size: { width: number; estHeight: number },
): { top: number; left: number; width: number } {
  if (typeof window === "undefined") return { top: 8, left: 8, width: size.width };
  const width = Math.min(size.width, window.innerWidth - 16);
  const maxBottom = Math.min(window.innerHeight - 12, rect.avoidBottom ?? window.innerHeight - 12);
  const below = rect.bottom + 8;
  const above = rect.top - size.estHeight - 8;
  let top: number;
  if (below + size.estHeight <= maxBottom) top = below;
  else if (above >= 8) top = above;
  else top = Math.max(8, Math.min(below, window.innerHeight - size.estHeight - 12));
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 10));
  return { top, left, width };
}

export function SelectionFloatingPopup({
  mode,
  rect,
  excerpt,
  note,
  canQuote,
  canComment,
  blockedReason,
  isEditingExisting,
  onNoteChange,
  onCopy,
  onQuote,
  onOpenEdit,
  onSave,
  onCancel,
  labels,
  extraFooter,
}: {
  mode: "bar" | "menu" | "edit";
  rect: { left: number; top: number; bottom: number; avoidBottom?: number | undefined };
  excerpt: string;
  note: string;
  canQuote: boolean;
  canComment: boolean;
  blockedReason?: string | undefined;
  isEditingExisting: boolean;
  onNoteChange: (value: string) => void;
  onCopy: () => void;
  onQuote: () => void;
  onOpenEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  labels: {
    menuLabel: string;
    toolbarLabel: string;
    editTitle: string;
    editPlaceholder: string;
    noteLabel: string;
    copy: string;
    quote: string;
    comment: string;
    cancel: string;
    save: string;
    addToDraft: string;
  };
  extraFooter?: ReactNode;
}) {
  const popupRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (mode === "menu") {
      requestAnimationFrame(() => {
        popupRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
      });
    } else if (mode === "edit") {
      requestAnimationFrame(() => {
        const ta = textareaRef.current;
        if (ta) {
          ta.focus({ preventScroll: true });
          const len = ta.value.length;
          ta.setSelectionRange(len, len);
        }
      });
    }
  }, [mode, isEditingExisting]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      buttons[(current + 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      buttons[(current - 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      buttons.at(-1)?.focus();
    }
  };

  const width = mode === "edit" ? 340 : mode === "menu" ? 196 : canComment ? 256 : canQuote ? 188 : 112;
  const estHeight = mode === "edit" ? 228 : mode === "menu" ? (canComment ? 128 : canQuote ? 116 : 58) : 52;
  const pos = computeSelectionPopupPosition(rect, { width, estHeight });

  return (
    <div
      ref={popupRef}
      data-citation-popup=""
      className="fixed z-40 max-w-[94vw] rounded-xl border border-hairline bg-elevated p-1 shadow-popover"
      style={{ width: pos.width, left: pos.left, top: pos.top }}
    >
      {mode === "edit" ? (
        <dialog
          open
          aria-label={labels.editTitle}
          className="static m-0 block w-full space-y-2 border-0 bg-transparent p-2 text-inherit"
        >
          <p className="truncate text-xs text-secondary" title={excerpt}>
            ❝ {excerpt}
          </p>
          <textarea
            ref={textareaRef}
            rows={3}
            aria-label={labels.noteLabel}
            placeholder={labels.editPlaceholder}
            value={note}
            onChange={e => onNoteChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onCancel();
                return;
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (note.trim()) onSave();
              }
            }}
            className="block w-full resize-none rounded-md border border-hairline bg-subtle p-2 text-sm/5 text-primary placeholder:text-muted focus:border-strong focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" onClick={onCancel}>
              {labels.cancel}
            </Button>
            <Button size="sm" variant="ink" disabled={!note.trim()} onClick={onSave}>
              <Check className="size-3.5" aria-hidden="true" />
              {isEditingExisting ? labels.save : labels.addToDraft}
            </Button>
          </div>
        </dialog>
      ) : mode === "menu" ? (
        <div className="space-y-1">
          <div
            role="menu"
            tabIndex={-1}
            aria-label={labels.menuLabel}
            onKeyDown={handleMenuKeyDown}
            className="grid gap-0.5 [&>button]:justify-start"
          >
            <Button role="menuitem" size="sm" onClick={onCopy}>
              <Copy className="size-3.5" aria-hidden="true" />
              {labels.copy}
            </Button>
            {canQuote && (
              <Button role="menuitem" size="sm" onClick={onQuote}>
                <Quote className="size-3.5" aria-hidden="true" />
                {labels.quote}
              </Button>
            )}
            {canComment && (
              <Button role="menuitem" size="sm" onClick={onOpenEdit}>
                <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                {labels.comment}
              </Button>
            )}
          </div>
          {!canComment && blockedReason && (
            <p className="border-t border-hairline px-2 pt-1 pb-0.5 text-[11px] text-muted">
              {blockedReason}
            </p>
          )}
          {extraFooter}
        </div>
      ) : (
        <div
          role="toolbar"
          aria-label={labels.toolbarLabel}
          className="flex items-center justify-evenly gap-0.5 [&>button]:px-2"
        >
          <Button size="sm" onMouseDown={e => e.preventDefault()} onClick={onCopy}>
            <Copy className="size-3.5" aria-hidden="true" />
            {labels.copy}
          </Button>
          {canQuote && (
            <Button size="sm" onMouseDown={e => e.preventDefault()} onClick={onQuote}>
              <Quote className="size-3.5" aria-hidden="true" />
              {labels.quote}
            </Button>
          )}
          {canComment && (
            <Button size="sm" onMouseDown={e => e.preventDefault()} onClick={onOpenEdit}>
              <MessageSquarePlus className="size-3.5" aria-hidden="true" />
              {labels.comment}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
