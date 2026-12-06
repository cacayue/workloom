import { Dialog as Base } from "@base-ui/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";
import type { PropsWithChildren, RefObject } from "react";
import { Button } from "./button";

const popup = cva("motion-popover fixed left-1/2 top-1/2 z-30 max-h-[90vh] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-auto rounded-[10px] border border-strong bg-surface p-5 text-primary shadow-popover", {
  variants: { size: { sm: "w-[min(440px,92vw)]", md: "w-[min(580px,92vw)]", lg: "w-[min(760px,94vw)]" } },
  defaultVariants: { size: "sm" },
});

interface DialogProps {
  readonly size?: NonNullable<VariantProps<typeof popup>["size"]>;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly closeLabel?: string;
  readonly description?: string;
  readonly initialFocus?: RefObject<HTMLElement | null>;
}

export function Dialog({ open, onOpenChange, title, description, closeLabel = "关闭", initialFocus, size, children }: PropsWithChildren<DialogProps>) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      <Base.Portal>
        <Base.Backdrop className="motion-backdrop fixed inset-0 z-20 bg-overlay" />
        <Base.Popup
          initialFocus={initialFocus}
          finalFocus
          className={popup({ size })}
        >
          <header className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <Base.Title className="font-semibold">{title}</Base.Title>
              {description ? <Base.Description className="text-xs text-secondary">{description}</Base.Description> : null}
            </div>
            <Base.Close render={<Button size="xs" />}>{closeLabel}</Base.Close>
          </header>
          {children}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
