import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const composerControlStyles = cva(
  "motion-interactive motion-press inline-flex min-w-0 shrink-0 items-center gap-1.5 rounded-md border border-transparent bg-transparent font-normal whitespace-nowrap disabled:pointer-events-none disabled:opacity-50 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      tone: {
        subtle:
          "text-secondary hover:bg-hover hover:text-primary aria-expanded:bg-active aria-expanded:text-primary data-[popup-open]:bg-active data-[popup-open]:text-primary",
        primary:
          "text-primary hover:bg-hover aria-expanded:bg-active data-[popup-open]:bg-active",
      },
      size: {
        xs: "h-6 px-1.5 text-[12px]",
        sm: "h-7 px-2 text-[12px]",
      },
    },
    defaultVariants: {
      tone: "subtle",
      size: "xs",
    },
  },
);

export function ComposerControl({
  tone,
  size,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof composerControlStyles>) {
  return (
    <button
      {...props}
      type={type}
      className={cn(composerControlStyles({ tone, size }), className)}
    />
  );
}

// Let the portal mount its options, including filtering and localization, only while visible.
export function ComposerPopupContent({ children }: { children: () => ReactNode }) {
  return children();
}
