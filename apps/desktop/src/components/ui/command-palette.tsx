import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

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
