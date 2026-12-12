import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";

export function CardFrame({ title, actions, children }: { title: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <Card className="min-w-0 overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-2 bg-subtle px-3 py-2 text-meta text-secondary">{title}{actions}</div>
    {children}
  </Card>;
}
