import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import type { UsageControls, UsageView } from "./usage-panel-body";

export type UsageToolbarProps = Pick<UsageControls, "providers" | "filter" | "onFilter" | "hasThread"> & {
  view: UsageView;
  onViewChange: (view: UsageView) => void;
  actions: ReactNode;
  children?: ReactNode;
};

export function UsageToolbar({ providers, filter, onFilter, hasThread, view, onViewChange, actions, children }: UsageToolbarProps) {
  const { t } = useTranslation("workbench");
  const scoped = hasThread && view !== "limits";
  // The two switches take 326px together. A single row needs less space when filters disappear.
  const singleRow = view === "limits" ? "@min-[23rem]:flex" : scoped ? "@min-[41rem]:flex" : "@min-[34.5rem]:flex";
  return <header className="@container flex flex-col gap-2 border-b border-hairline px-3 py-3 md:px-5">
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-1.5 gap-y-2",
      "@min-[20.375rem]:grid-cols-[minmax(0,14rem)_auto_1fr] @min-[42rem]:gap-2", singleRow)}>
      <div className={cn("col-span-2 flex min-w-0 items-center gap-2 @min-[42rem]:gap-3", scoped && "@min-[20.375rem]:col-span-1")}>
        <span aria-hidden="true" className="shrink-0 text-sm font-semibold">{t("usageTitle")}</span>
        <div className="min-w-0 max-w-48 flex-1 @min-[20.375rem]:w-32">
          <Select size="sm" className="gap-1" aria-label={t("usageAll")} value={filter.instanceId}
            onValueChange={instanceId => onFilter({ ...filter, instanceId })}
            options={[{ value: "", label: t("usageAll") }, ...providers.map(p => ({ value: p.instanceId, label: p.displayName }))]} />
        </div>
      </div>
      {scoped && <div className="min-w-0 shrink-0 @min-[20.375rem]:w-26">
        <Select size="sm" className="gap-1" aria-label={t("usageGlobal")} value={filter.scope}
          onValueChange={scope => onFilter({ ...filter, scope })}
          options={[{ value: "global", label: t("usageGlobal") }, { value: "thread", label: t("usageThread") }]} />
      </div>}
      <div className="col-span-full contents grow items-center justify-end justify-self-start gap-2 @min-[20.375rem]:flex">
        {view !== "limits" && <SegmentedControl size="sm" aria-label={t("usageRange")} value={filter.range}
          className={scoped ? "col-span-2" : "col-span-full @max-[20.375rem]:grid @max-[20.375rem]:grid-cols-4"}
          onValueChange={range => onFilter({ ...filter, range })} options={([ "24h", "7d", "30d", "90d" ] as const)
            .map(value => ({ value, label: value === "24h" ? t("usageHours") : t("usageDays", { n: parseInt(value, 10) }) }))} />}
        <SegmentedControl size="sm" aria-label={t("usageTitle")} value={view} onValueChange={onViewChange}
          className="col-span-full @max-[20.375rem]:grid @max-[20.375rem]:grid-cols-3"
          options={[{ value: "costUsd", label: t("usageCost") }, { value: "totalTokens", label: "token" }, { value: "limits", label: t("usageLimits") }]} />
      </div>
      <div className="col-start-3 row-start-1 flex items-center justify-self-end gap-1 @min-[42rem]:gap-2">{actions}</div>
    </div>
    {children}
  </header>;
}
