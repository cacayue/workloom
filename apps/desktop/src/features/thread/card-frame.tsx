import type { ReactNode } from "react";

export function CardFrame({ title, actions, children }: { title: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <div className="min-w-0 overflow-hidden rounded-lg border border-hairline bg-surface">
    <div className="flex flex-wrap items-center justify-between gap-2 bg-subtle px-3 py-2 text-meta text-secondary">{title}{actions}</div>
    {children}
  </div>;
}
