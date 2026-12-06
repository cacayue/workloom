import { Button as BaseButton } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const styles = cva("motion-interactive motion-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm text-xs font-medium disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4", {
  variants: {
    variant: { ink: "bg-ink text-ink-fg hover:bg-ink-hover", ghost: "text-secondary hover:bg-hover", outline: "border border-hairline hover:bg-hover", danger: "bg-danger-soft text-danger" },
    size: { xs: "h-6 px-2", sm: "h-[26px] px-2", md: "h-[30px] px-3", icon: "h-8 w-8", iconSm: "h-6 w-6" },
  }, defaultVariants: { variant: "ghost", size: "md" },
});

export function Button({ variant, size, className, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof styles>) {
  return <BaseButton {...props} type={type} className={cn(styles({ variant, size }), className)} />;
}
