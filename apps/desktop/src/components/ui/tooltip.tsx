import { Tooltip as Base } from "@base-ui/react/tooltip";
import type { ReactElement, PropsWithChildren } from "react";
import { Kbd } from "./kbd";
export function TooltipProvider({ children }: PropsWithChildren) {
  return <Base.Provider delay={350}>{children}</Base.Provider>;
}
export function Tooltip({ children, content, shortcut, side = "right" }: { children: ReactElement; content: string; shortcut?: string; side?: "left" | "right" | "bottom" | "top" }) {
  return <Base.Root><Base.Trigger render={children} /><Base.Portal><Base.Positioner side={side} sideOffset={8} className="z-50"><Base.Popup className="motion-popover flex items-center gap-2 rounded-sm border border-strong bg-elevated px-2 py-1 text-xs text-primary shadow-popover">{content}{shortcut && <Kbd>{shortcut}</Kbd>}</Base.Popup></Base.Positioner></Base.Portal></Base.Root>;
}
