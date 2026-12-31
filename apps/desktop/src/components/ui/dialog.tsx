import { MaterialPortal } from "@/components/ui/material-portal";
import { Dialog as Base } from "@base-ui/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";
import type { PropsWithChildren, RefObject } from "react";
import { Button } from "./button";

const popup = cva("workspace-dialog motion-popover fixed left-1/2 top-1/2 z-30 max-h-[90vh] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-[10px] border border-strong bg-surface text-primary shadow-popover", {
  variants: {
    size: { adaptive: "w-[min(580px,92vw)] has-[[data-configuration]]:h-[min(760px,96dvh)] has-[[data-configuration]]:w-[min(1100px,96vw)]", sm: "w-[min(440px,92vw)]", md: "w-[min(580px,92vw)]", lg: "w-[min(760px,94vw)]", xl: "w-[min(960px,94vw)]" },
    chrome: {
      default: "space-y-4 p-5 [overflow-wrap:anywhere]",
      action: "space-y-5 p-6 [overflow-wrap:anywhere]",
      palette: "top-[min(14vh,120px)] flex max-h-[min(76vh,560px)] translate-y-0 flex-col overflow-hidden rounded-[12px] p-0",
      settings: "flex h-[min(86vh,720px)] max-h-[92vh] flex-col overflow-hidden rounded-[12px] p-0",
      inspection: "flex h-[min(86dvh,720px)] flex-col overflow-hidden rounded-[12px] p-0",
      centered: "flex max-h-[min(88dvh,720px)] flex-col overflow-hidden rounded-[12px] p-0",
    },
  },
  defaultVariants: { size: "sm", chrome: "default" },
});

interface DialogProps {
  readonly size?: NonNullable<VariantProps<typeof popup>["size"]>;
  readonly chrome?: NonNullable<VariantProps<typeof popup>["chrome"]>;
  readonly keepMounted?: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly dismissDisabled?: boolean;
  readonly title: string;
  readonly closeLabel?: string;
  readonly description?: string;
  readonly initialFocus?: RefObject<HTMLElement | null>;
  readonly finalFocus?: boolean | (() => HTMLElement | boolean | null);
}

export function Dialog({
  open,
  onOpenChange,
  keepMounted = false,
  dismissDisabled = false,
  title,
  description,
  closeLabel = "关闭",
  initialFocus,
  finalFocus = true,
  size,
  chrome = "default",
  children,
}: PropsWithChildren<DialogProps>) {
  return (
    <Base.Root
      open={open}
      onOpenChange={next => {
        if (!next && dismissDisabled) return;
        onOpenChange(next);
      }}
    >
      <MaterialPortal as={Base.Portal} keepMounted={keepMounted}>
        <Base.Backdrop className="workspace-backdrop motion-backdrop fixed inset-0 z-20 bg-overlay" />
        <Base.Popup
          initialFocus={initialFocus}
          finalFocus={finalFocus}
          className={popup({ size, chrome })}
        >
          {chrome === "action" ? (
            <header className="space-y-2">
              <Base.Title className="text-base font-semibold">{title}</Base.Title>
              <Base.Description className="text-sm leading-relaxed text-secondary">{description}</Base.Description>
            </header>
          ) : chrome === "inspection" ? null : chrome === "palette" || chrome === "settings" || chrome === "centered" ? (
            <>
              <Base.Title className="sr-only">{title}</Base.Title>
              {description ? <Base.Description className="sr-only">{description}</Base.Description> : null}
            </>
          ) : (
            <header className="flex items-start justify-between gap-3 max-[300px]:flex-wrap max-[300px]:gap-1">
              <div className="min-w-0 space-y-1">
                <Base.Title className="font-semibold">{title}</Base.Title>
                {description ? <Base.Description className="text-xs text-secondary">{description}</Base.Description> : null}
              </div>
              <Base.Close render={<Button size="xs" />}>{closeLabel}</Base.Close>
            </header>
          )}
          {children}
        </Base.Popup>
      </MaterialPortal>
    </Base.Root>
  );
}

export const DialogTitle = Base.Title;
export const DialogClose = Base.Close;
