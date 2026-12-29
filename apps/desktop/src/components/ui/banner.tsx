import { cva, type VariantProps } from "class-variance-authority";
import type { PropsWithChildren } from "react";

const styles = cva("rounded-lg border p-3 text-sm", { variants: { tone: {
  neutral: "text-secondary bg-subtle border-hairline",
  sage: "text-sage bg-sage-soft border-sage/25",
  amber: "text-amber bg-amber-soft border-amber/25",
  danger: "text-danger bg-danger-soft border-danger/25",
} }, defaultVariants: { tone: "neutral" } });
export function Banner({ tone, role = "note", children }: PropsWithChildren<VariantProps<typeof styles> & { role?: "alert" | "note" }>) {
  return <div role={role} className={styles({ tone })}>{children}</div>;
}
