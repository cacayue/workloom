import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cn("rounded-lg border border-hairline bg-surface", className)} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"header">) {
  return <header {...props} className={cn("px-3 pt-3", className)} />;
}

export function CardTitle({ children, className, ...props }: ComponentProps<"h3">) {
  return <h3 {...props} className={cn("text-sm font-semibold", className)}>{children}</h3>;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cn("space-y-2 p-3", className)} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"footer">) {
  return <footer {...props} className={cn("border-t border-hairline px-3 py-2 text-xs text-secondary", className)} />;
}
