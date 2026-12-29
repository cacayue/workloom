import { cva, type VariantProps } from "class-variance-authority";
import type { PropsWithChildren } from "react";
import { cn } from "@/lib/cn";

const styles = cva("inline-flex shrink-0 items-center whitespace-nowrap rounded-sm border px-1.5 text-xs [overflow-wrap:normal]", { variants: { tone: {
  neutral: "text-secondary bg-subtle border-hairline",
  sage: "text-sage bg-sage-soft border-sage/25",
  amber: "text-amber bg-amber-soft border-amber/25",
  danger: "text-danger bg-danger-soft border-danger/25",
  stale: "text-stale bg-stale-soft border-stale/25",
  blue: "text-blue bg-blue-soft border-blue/25",
} }, defaultVariants: { tone: "neutral" } });
export function Badge({ tone, children, truncate = false }: PropsWithChildren<VariantProps<typeof styles> & { truncate?: boolean }>) {
  if (truncate && typeof children === "string") {
    return (
      <span className={cn(styles({ tone }), "max-w-full")}>
        <span className="truncate" title={children}>{children}</span>
      </span>
    );
  }
  return <span className={styles({ tone })}>{children}</span>;
}
const dots = { sage: "bg-sage", amber: "bg-amber", danger: "bg-danger", stale: "bg-stale", muted: "bg-muted" };
export function StatusDot({ tone, pulse }: { tone: keyof typeof dots; pulse?: boolean }) {
  return <span aria-hidden="true" className={cn("inline-block size-1.5 shrink-0 rounded-full", dots[tone], pulse && "dot-pulse")} />;
}
