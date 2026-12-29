import { MaterialPortal } from "@/components/ui/material-portal";
import { Tooltip as Base } from "@base-ui/react/tooltip";
import { useEffect, type PropsWithChildren, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Kbd } from "./kbd";

const KEYBOARD_NAV_KEYS = new Set([
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
]);
const KEYBOARD_NAV_WINDOW_MS = 120;

let activeListeners = 0;
let lastKeyboardNavAt = 0;

function onGlobalKeyDown(event: KeyboardEvent) {
  if (
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    KEYBOARD_NAV_KEYS.has(event.key)
  ) {
    lastKeyboardNavAt = performance.now();
  } else {
    lastKeyboardNavAt = 0;
  }
}

function onGlobalPointerDown() {
  lastKeyboardNavAt = 0;
}

function onGlobalWindowBlur() {
  lastKeyboardNavAt = 0;
}

function subscribeTooltipModality(): () => void {
  if (typeof window === "undefined") return () => {};
  if (activeListeners === 0) {
    window.addEventListener("keydown", onGlobalKeyDown, true);
    window.addEventListener("pointerdown", onGlobalPointerDown, true);
    window.addEventListener("blur", onGlobalWindowBlur);
  }
  activeListeners += 1;
  return () => {
    activeListeners -= 1;
    if (activeListeners === 0) {
      window.removeEventListener("keydown", onGlobalKeyDown, true);
      window.removeEventListener("pointerdown", onGlobalPointerDown, true);
      window.removeEventListener("blur", onGlobalWindowBlur);
      lastKeyboardNavAt = 0;
    }
  };
}

function isExplicitKeyboardFocus(trigger: Element | undefined): boolean {
  if (
    lastKeyboardNavAt === 0 ||
    performance.now() - lastKeyboardNavAt > KEYBOARD_NAV_WINDOW_MS
  ) {
    return false;
  }
  if (!trigger) return false;
  try {
    return trigger.matches(":focus-visible");
  } catch {
    return true;
  }
}

export function TooltipProvider({ children }: PropsWithChildren) {
  useEffect(subscribeTooltipModality, []);
  return <Base.Provider delay={350}>{children}</Base.Provider>;
}

export interface TooltipProps {
  readonly children: ReactElement;
  readonly content: ReactNode;
  readonly shortcut?: string | undefined;
  readonly positioning?: Pick<Base.Positioner.Props, "anchor" | "collisionAvoidance"> | undefined;
  readonly side?: "left" | "right" | "bottom" | "top" | undefined;
  readonly align?: "start" | "center" | "end" | undefined;
  readonly sideOffset?: number | undefined;
  readonly onOpenChange?: (open: boolean) => void;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
}

export function Tooltip({
  children,
  content,
  shortcut,
  positioning,
  side = "right",
  align = "center",
  sideOffset = 8,
  onOpenChange,
  disabled = false,
  className,
}: TooltipProps) {
  useEffect(subscribeTooltipModality, []);

  return (
    <Base.Root
      disabled={disabled}
      onOpenChange={(nextOpen, eventDetails) => {
        if (
          nextOpen &&
          eventDetails.reason === "trigger-focus" &&
          !isExplicitKeyboardFocus(eventDetails.trigger)
        ) {
          eventDetails.cancel();
          return;
        }
        onOpenChange?.(nextOpen);
      }}
    >
      <Base.Trigger render={children} />
      <MaterialPortal as={Base.Portal}>
        <Base.Positioner
          {...positioning}
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={8}
          className="z-50"
        >
          <Base.Popup
            className={cn(
              "workspace-popup workspace-tooltip motion-popover relative flex items-center gap-2 overflow-hidden rounded-md border border-hairline bg-elevated px-2 py-1 text-meta text-primary shadow-popover",
              "before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-specular",
              className,
            )}
          >
            {content}
            {shortcut ? <Kbd>{shortcut}</Kbd> : null}
          </Base.Popup>
        </Base.Positioner>
      </MaterialPortal>
    </Base.Root>
  );
}
