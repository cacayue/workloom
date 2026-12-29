import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const cardStyles = cva("rounded-lg border", {
  variants: {
    surface: {
      workplane: "border-hairline bg-surface",
      instrument: "border-hairline bg-elevated material-specular",
      recessed: "border-hairline bg-canvas material-recessed",
    },
  },
  defaultVariants: {
    surface: "workplane",
  },
});

export type CardProps = ComponentProps<"section"> & VariantProps<typeof cardStyles>;

export function Card({ surface, className, ...props }: CardProps) {
  return <section {...props} className={cn(cardStyles({ surface }), className)} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"header">) {
  return <header {...props} className={cn("px-3 pt-3", className)} />;
}

export function CardTitle({ children, className, ...props }: ComponentProps<"h3">) {
  return (
    <h3 {...props} className={cn("text-section text-primary", className)}>
      {children}
    </h3>
  );
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cn("space-y-2 p-3", className)} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"footer">) {
  return (
    <footer
      {...props}
      className={cn("border-t border-hairline px-3 py-2 text-meta text-secondary", className)}
    />
  );
}
