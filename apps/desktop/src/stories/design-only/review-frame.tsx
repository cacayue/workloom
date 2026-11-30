import { reviewLabel } from "./review-options";
import type { PropsWithChildren, ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function ReviewFrame({ title, tools, children }: PropsWithChildren<{ title: string; tools?: ReactNode }>) {
  return <main className="min-h-dvh bg-canvas text-sm text-primary">
    <header className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 border-b border-hairline bg-surface px-4 py-2">
      <h1 className="font-semibold">{title}</h1>{tools}<span className="ml-auto"><Badge>{reviewLabel}</Badge></span>
    </header>{children}
  </main>;
}
export function Choices<T extends string>({ options, value, onChange, label }: {
  options: readonly T[]; value: T; onChange: (next: T) => void; label: string;
}) {
  return <fieldset aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-md border border-hairline bg-canvas p-0.5">
    {options.map(item => <Button size="xs" key={item} aria-pressed={value === item} className="aria-pressed:bg-active aria-pressed:text-primary" onClick={() => onChange(item)}>{item}</Button>)}
  </fieldset>;
}
