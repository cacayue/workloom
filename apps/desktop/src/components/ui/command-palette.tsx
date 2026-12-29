import { revealActiveRow } from "@/components/ui/reveal-active-row";
import type { ComponentProps, PropsWithChildren, ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";
import { Dialog } from "./dialog";

interface CommandPaletteDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly dismissDisabled?: boolean;
}

export function CommandPaletteDialog({
  open,
  onOpenChange,
  title,
  dismissDisabled = false,
  children,
}: PropsWithChildren<CommandPaletteDialogProps>) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      dismissDisabled={dismissDisabled}
      title={title}
      size="md"
      chrome="palette"
    >
      {children}
    </Dialog>
  );
}

interface CommandPaletteHeaderProps {
  readonly startAddon?: ReactNode;
  readonly endAddon?: ReactNode;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly inputProps: ComponentProps<"input">;
}

export function CommandPaletteHeader({
  startAddon,
  endAddon,
  inputRef,
  inputProps,
}: CommandPaletteHeaderProps) {
  const { className, ...rest } = inputProps;
  return (
    <div className="field-frame flex shrink-0 items-center gap-2 border-b border-hairline px-3 py-2.5">
      {startAddon ? <div className="flex shrink-0 items-center text-muted">{startAddon}</div> : null}
      <input
        ref={inputRef}
        {...rest}
        className={cn(
          "field-editor min-w-0 flex-1 bg-transparent text-sm text-primary placeholder:text-muted",
          className,
        )}
      />
      {endAddon ? <div className="flex shrink-0 items-center">{endAddon}</div> : null}
    </div>
  );
}

export function CommandPaletteBody({
  className,
  children,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-option-scroll=""
      className={cn("min-h-0 flex-1 overflow-y-auto px-2 py-2", className)}
    >
      {children}
    </div>
  );
}

export function CommandPaletteGroup({
  label,
  children,
}: PropsWithChildren<{ readonly label?: string }>) {
  return (
    <section aria-label={label} className="space-y-0.5 py-1 first:pt-0">
      {label ? (
        <div className="px-2.5 py-1 text-[11px] font-medium text-muted">
          {label}
        </div>
      ) : null}
      {children}
    </section>
  );
}

interface CommandPaletteItemProps {
  readonly id?: string;
  readonly icon?: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly trailing?: ReactNode;
  readonly highlighted?: boolean;
  readonly disabled?: boolean;
  readonly monoTitle?: boolean;
  readonly onSelect: () => void;
  readonly onHover?: () => void;
}

export function CommandPaletteItem({
  id,
  icon,
  title,
  description,
  trailing,
  highlighted = false,
  disabled = false,
  monoTitle = false,
  onSelect,
  onHover,
}: CommandPaletteItemProps) {
  return (
    <button
      id={id}
      type="button"
      ref={highlighted ? revealActiveRow : undefined}
      aria-current={highlighted ? "true" : undefined}
      disabled={disabled}
      data-highlighted={highlighted ? "" : undefined}
      onMouseDown={disabled ? undefined : event => event.preventDefault()}
      onMouseMove={disabled ? undefined : onHover}
      onClick={disabled ? undefined : onSelect}
      className={cn(
        "flex w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors",
        "text-primary hover:bg-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-strong",
        highlighted && "bg-active",
        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
      )}
    >
      {icon ? (
        <span className="flex shrink-0 items-center text-muted [&_svg]:size-4">
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[13px] font-medium text-primary", monoTitle && "font-mono-code text-xs")}>
          {title}
        </span>
        {description ? (
          <span className="mt-0.5 block truncate text-[11px] text-muted">
            {description}
          </span>
        ) : null}
      </span>
      {trailing ? <span className="flex shrink-0 items-center gap-1.5">{trailing}</span> : null}
    </button>
  );
}

export function CommandPaletteFooter({
  trailing,
  children,
}: PropsWithChildren<{ readonly trailing?: ReactNode }>) {
  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hairline bg-subtle/40 px-3 py-2 text-[11px] text-muted">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {children}
      </div>
      {trailing ? <div className="flex shrink-0 items-center">{trailing}</div> : null}
    </footer>
  );
}
