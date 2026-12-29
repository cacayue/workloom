import { cn } from "@/lib/cn";

/** Shared floating surface shell with theme-aware popover shadow and enter/exit motion. */
export function popoverSurfaceClass(className?: string) {
  return cn(
    "workspace-popup rounded-lg border border-hairline bg-surface text-primary shadow-popover motion-popover",
    className,
  );
}
