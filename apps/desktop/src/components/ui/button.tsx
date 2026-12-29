import { Button as BaseButton } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const primaryButtonClass =
  "border border-transparent bg-ink text-ink-fg material-specular hover:bg-ink-hover";

const dangerButtonClass =
  "border border-danger/30 bg-danger-soft text-danger hover:border-danger/55 hover:bg-danger-soft";

const styles = cva(
  "motion-interactive motion-press inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium disabled:cursor-not-allowed disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        ink: primaryButtonClass,
        primary: primaryButtonClass,
        secondary:
          "border border-hairline bg-elevated text-primary material-specular hover:border-strong hover:bg-hover",
        outline:
          "border border-hairline bg-transparent text-primary hover:border-strong hover:bg-hover",
        ghost: "border border-transparent text-secondary hover:bg-hover hover:text-primary",
        danger: dangerButtonClass,
        destructive: dangerButtonClass,
      },
      size: {
        xs: "h-6 rounded-sm px-2 text-meta",
        sm: "h-[26px] rounded-md px-2 text-xs",
        md: "h-[30px] rounded-md px-3 text-xs",
        icon: "h-8 w-8 rounded-md",
        iconSm: "h-6 w-6 rounded-sm",
      },
    },
    defaultVariants: { variant: "ghost", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof styles> & { native?: boolean };

export function Button({ variant, size, className, type = "button", native, ...props }: ButtonProps) {
  const Control = native ? "button" : BaseButton;
  return <Control {...props} type={type} className={cn(styles({ variant, size }), className)} />;
}
