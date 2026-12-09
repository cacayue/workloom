import { Input } from "@base-ui/react/input";
import { Switch } from "@base-ui/react/switch";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function FormField({ label, code, ...props }: ComponentProps<typeof Input> & { label: string; code?: boolean }) {
  return <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
    {label}
    <Input {...props} className={cn("h-9 w-full min-w-0 rounded-md border border-hairline bg-canvas px-2.5 text-sm text-primary placeholder:text-muted focus:border-strong", code && "font-mono-code text-xs")} />
  </label>;
}

export function ToggleField({ label, checked, onChange, disabled }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-primary">
    {label}
    <Switch.Root disabled={disabled} checked={checked} onCheckedChange={onChange} className="flex h-5 w-9 items-center rounded-full border border-strong bg-subtle p-0.5 data-checked:bg-ink">
      <Switch.Thumb className="size-3.5 rounded-full bg-muted motion-safe:transition-transform data-checked:translate-x-4 data-checked:bg-ink-fg" />
    </Switch.Root>
  </label>;
}
