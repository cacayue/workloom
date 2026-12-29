import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible";
import { cn } from "@/lib/cn";

/** Collapsible panel with unified 200ms height + opacity transition and reduced-motion fallback. */
export function CollapsiblePanel({
  className,
  ...props
}: Omit<BaseCollapsible.Panel.Props, "render">) {
  return (
    <BaseCollapsible.Panel
      data-slot="collapsible-panel"
      className={cn("motion-collapse", className)}
      {...props}
      render={(panelProps, { open }) => <div {...panelProps} inert={!open || props.inert} />}
    />
  );
}
