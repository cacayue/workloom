import { Popover } from "@base-ui/react/popover";
import {
  ChevronRight,
  Ellipsis,
  FileCheck2,
  FileDiff,
  Files,
  FileText,
  GitBranch,
  GitMerge,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { MaterialPortal } from "@/components/ui/material-portal";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { CopyText } from "./code-block";

type TurnArtifactKind = "merge" | "diff" | "report" | "file" | "member_diff";

export type TurnArtifactItem = {
  id: string;
  kind: TurnArtifactKind;
  label: string;
  meta?: string | undefined;
  diffStats?: {
    additions: number;
    deletions: number;
  } | undefined;
  /** Optional left-side collapsible toggle (e.g. inline diff tree trigger in formal turns). */
  toggle?: ReactNode;
  /** Optional right-side action label when `toggle` handles the left side separately. */
  actionLabel?: string | undefined;
  /** Optional expandable panel rendered directly below this row. */
  panel?: ReactNode;
  /** Marks the diff-opening button for keyboard/focus return integrations. */
  dataFileLink?: boolean | undefined;
  disabled?: boolean | undefined;
  onOpen?: ((trigger: HTMLButtonElement) => void) | undefined;
};

export type TurnMenuItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean | undefined;
  onSelect: (trigger: HTMLButtonElement | null) => void;
};

function ArtifactIcon({ kind }: { kind: TurnArtifactKind }) {
  const className = "size-4 shrink-0 text-sage";
  switch (kind) {
    case "merge":
      return <GitMerge className={className} aria-hidden="true" />;
    case "diff":
      return <Files className={className} aria-hidden="true" />;
    case "report":
      return <FileCheck2 className={className} aria-hidden="true" />;
    case "member_diff":
      return <FileDiff className={className} aria-hidden="true" />;
    default:
      return <FileText className={className} aria-hidden="true" />;
  }
}

/**
 * Shared single-turn artifact list used by formal main/member turns and the signed Story.
 * Renders nothing when empty so pure Q&A turns never produce empty shells.
 */
export function TurnArtifactList({
  items,
  ariaLabel,
  className,
}: {
  items: readonly TurnArtifactItem[];
  ariaLabel: string;
  className?: string | undefined;
}) {
  if (!items.length) return null;
  return (
    <div
      aria-label={ariaLabel}
      className={cn("divide-y divide-hairline border-y border-hairline", className)}
    >
      {items.map((item) => {
        if (item.toggle) {
          return (
            <div key={item.id}>
              <div className="flex min-h-[38px] items-center gap-1 px-1">
                <div className="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-primary">
                  <ArtifactIcon kind={item.kind} />
                  <span className="min-w-0 truncate">{item.toggle}</span>
                  {item.meta && (
                    <span className="shrink-0 text-xs text-muted">{item.meta}</span>
                  )}
                </div>
                {item.onOpen && (
                  <button
                    type="button"
                    disabled={item.disabled}
                    data-file-link={item.dataFileLink ? "" : undefined}
                    onClick={(event) => item.onOpen?.(event.currentTarget)}
                    className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-secondary transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>{item.actionLabel ?? item.label}</span>
                    <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                  </button>
                )}
              </div>
              {item.panel}
            </div>
          );
        }

        const content = (
          <>
            <ArtifactIcon kind={item.kind} />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.meta && (
              <span className="shrink-0 text-xs text-muted">{item.meta}</span>
            )}
            {item.diffStats && (
              <span className="shrink-0 font-mono text-xs tabular-nums">
                <span className="text-sage">+{item.diffStats.additions}</span>
                {"\u3000"}
                <span className="text-danger">−{item.diffStats.deletions}</span>
              </span>
            )}
            {item.onOpen && (
              <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            )}
          </>
        );

        return (
          <div key={item.id}>
            {item.onOpen ? (
              <button
                type="button"
                disabled={item.disabled}
                data-file-link={item.dataFileLink ? "" : undefined}
                onClick={(event) => item.onOpen?.(event.currentTarget)}
                className="flex min-h-[38px] w-full cursor-pointer items-center gap-2 rounded-sm px-1 text-left text-sm text-primary transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue disabled:cursor-not-allowed disabled:opacity-50"
              >
                {content}
              </button>
            ) : (
              <div className="flex min-h-[38px] w-full items-center gap-2 px-1 text-left text-sm text-primary">
                {content}
              </div>
            )}
            {item.panel}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Shared Popover action menu that hands focus cleanly to modal dialogs via Popover's own
 * lifecycle (`finalFocus` returns `false` and deferred callbacks run in `onOpenChangeComplete`),
 * preventing `Popover.Popup` from pulling focus back behind an open Dialog.
 */
export function TurnActionMenu({
  items,
  children,
  ariaLabel,
  title,
  align = "start",
  side = "bottom",
  triggerRef: externalTriggerRef,
  triggerSize = "iconSm",
  triggerClassName,
  icon,
  dataFileLink,
  dataRetryInput,
  dataTriggerAttr,
  onOpenChangeComplete,
  suppressFinalFocusRef,
}: {
  items?: readonly TurnMenuItem[] | undefined;
  children?: ((close: () => void) => ReactNode) | undefined;
  ariaLabel: string;
  title?: string | undefined;
  align?: "start" | "end" | "center";
  side?: "top" | "bottom";
  triggerRef?: RefObject<HTMLButtonElement | null> | undefined;
  triggerSize?: "icon" | "iconSm" | "xs" | "sm";
  triggerClassName?: string | undefined;
  icon?: ReactNode;
  dataFileLink?: boolean | undefined;
  dataRetryInput?: string | undefined;
  dataTriggerAttr?: string | undefined;
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  suppressFinalFocusRef?: RefObject<boolean> | undefined;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const pendingAfterCloseRef = useRef<((trigger: HTMLButtonElement | null) => void) | null>(null);

  useLayoutEffect(() => {
    if (!menuOpen) return;
    const closeOnScroll = (event: Event) => {
      if (event.target instanceof Node && event.target.contains(triggerRef.current)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("scroll", closeOnScroll, true);
    return () => document.removeEventListener("scroll", closeOnScroll, true);
  }, [menuOpen, triggerRef]);

  function close() {
    setMenuOpen(false);
  }

  function defer(action: (trigger: HTMLButtonElement | null) => void) {
    pendingAfterCloseRef.current = action;
    setMenuOpen(false);
  }

  const triggerDataProps = dataTriggerAttr ? { [dataTriggerAttr]: "" } : {};

  return (
    <>
      <Button
        native
        ref={triggerRef}
        size={triggerSize}
        variant="ghost"
        data-file-link={dataFileLink ? "" : undefined}
        data-retry-input={dataRetryInput}
        {...triggerDataProps}
        aria-label={ariaLabel}
        title={title ?? ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        className={cn("text-muted aria-expanded:bg-hover", triggerClassName)}
        onClick={() => {
          setMounted(true);
          setMenuOpen((open) => !open);
        }}
      >
        {icon ?? <Ellipsis className="size-3.5" aria-hidden="true" />}
      </Button>
      {mounted && (
        <Popover.Root
          open={menuOpen}
          onOpenChange={(next) => {
            setMenuOpen(next);
            if (!next && !pendingAfterCloseRef.current) {
              pendingAfterCloseRef.current = null;
            }
          }}
          onOpenChangeComplete={(next) => {
            onOpenChangeComplete?.(next);
            if (next) return;
            const afterClose = pendingAfterCloseRef.current;
            pendingAfterCloseRef.current = null;
            afterClose?.(triggerRef.current);
          }}
        >
          <MaterialPortal as={Popover.Portal}>
            <Popover.Positioner
              anchor={triggerRef}
              side={side}
              align={align}
              sideOffset={6}
              collisionPadding={12}
              className="z-50"
            >
              <Popover.Popup
                finalFocus={() => {
                  if (pendingAfterCloseRef.current) return false;
                  if (suppressFinalFocusRef?.current) {
                    suppressFinalFocusRef.current = false;
                    return false;
                  }
                  return triggerRef.current;
                }}
                className={popoverSurfaceClass(
                  "w-52 max-w-[calc(100vw-24px)] max-h-[var(--available-height)] overflow-y-auto p-1.5 text-xs",
                )}
              >
                {items?.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => defer(item.onSelect)}
                  >
                    {item.icon}
                    <span className="min-w-0 truncate">{item.label}</span>
                  </button>
                ))}
                {children?.(close)}
              </Popover.Popup>
            </Popover.Positioner>
          </MaterialPortal>
        </Popover.Root>
      )}
    </>
  );
}

/**
 * Shared compact single-turn toolbar: copy, optional fork, overflow action menu, and trailing meta.
 */
export function TurnToolbar({
  copyText,
  copyLabel,
  onFork,
  forkLabel,
  forkTitle,
  forkDisabled = false,
  showFork = true,
  menu,
  trailing,
  className,
}: {
  copyText?: string | undefined;
  copyLabel?: string | undefined;
  onFork?: (() => void) | undefined;
  forkLabel?: string | undefined;
  forkTitle?: string | undefined;
  forkDisabled?: boolean | undefined;
  showFork?: boolean | undefined;
  menu?: ReactNode;
  trailing?: ReactNode;
  className?: string | undefined;
}) {
  return (
    <span className={cn("-ml-1 inline-flex items-center gap-0.5 text-xs text-muted", className)}>
      {copyText !== undefined && <CopyText text={copyText} label={copyLabel ?? "复制回答"} />}
      {showFork && forkLabel && (
        <Button
          native
          size="iconSm"
          variant="ghost"
          disabled={forkDisabled || !onFork}
          title={forkTitle ?? forkLabel}
          aria-label={forkLabel}
          className="text-muted hover:text-primary disabled:opacity-40"
          onClick={onFork}
        >
          <GitBranch className="size-3.5" aria-hidden="true" />
        </Button>
      )}
      {menu}
      {trailing}
    </span>
  );
}

/**
 * Shared 4-layer single-turn vertical reading frame:
 * folded process above answer -> answer body -> verifiable artifacts -> compact message toolbar.
 * Empty slots render nothing so pure Q&A turns remain shell-free.
 */
export function TurnReadingFrame({
  process,
  answer,
  artifacts,
  footer,
  className,
  dataTurnId,
  dataTurnVariant,
}: {
  process?: ReactNode;
  answer?: ReactNode;
  artifacts?: ReactNode;
  footer?: ReactNode;
  className?: string | undefined;
  dataTurnId?: string | undefined;
  dataTurnVariant?: "main" | "member" | undefined;
}) {
  return (
    <div
      className={cn("min-w-0", className)}
      data-turn-reading={dataTurnId}
      data-turn-variant={dataTurnVariant}
    >
      {process}
      {answer}
      {artifacts}
      {footer}
    </div>
  );
}
