import type { DelegationSummary } from "@workloom/contracts";
import { ArrowLeft, ChevronDown, Maximize2, PanelRight, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatDelegationTarget, isDelegationActive, resolveDelegationDisplayState } from "@/lib/delegation-format";

export function DelegationDrawerView({ members, selected, main, onSelect, onDock, onBack, children }: {
  members: readonly DelegationSummary[];
  selected: DelegationSummary | undefined;
  main: boolean;
  onSelect: (id: string) => void;
  onDock: () => void;
  onBack: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const [expanded, setExpanded] = useState(!main);
  const groups = [
    { label: t("delegationActive"), items: members.filter(item => isDelegationActive(item.status)) },
    { label: t("delegationHistory"), items: members.filter(item => !isDelegationActive(item.status)) },
  ];
  const title = selected?.title ?? selected?.role ?? selected?.handle;
  const DockIcon = main ? PanelRight : Maximize2;
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline px-2">
      <Button size="icon" aria-label={t("delegationBack")} title={t("delegationBack")} onClick={onBack} data-overlay-initial-focus>
        <ArrowLeft aria-hidden="true" />
      </Button>
      <button type="button" className="flex min-h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-hover"
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span className="min-w-0 truncate font-medium" title={title}>{title ?? t("delegationListHeading")}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 motion-chevron", expanded && "rotate-180")} aria-hidden="true" />
      </button>
      {selected && <Button size="icon" onClick={onDock} title={t(main ? "delegationDock" : "delegationExpand")}
        aria-label={t(main ? "delegationDock" : "delegationExpand")}>
        <DockIcon aria-hidden="true" />
      </Button>}
    </div>
    {members.length === 0 && <div className="m-auto flex flex-col items-center gap-2 text-sm text-secondary">
      <Users aria-hidden="true" className="size-5" />{t("delegationDrawerEmpty")}
    </div>}
    {expanded && members.length > 0 && <nav aria-label={t("delegationListHeading")} className="max-h-[27dvh] shrink-0 space-y-2 overflow-y-auto border-b border-hairline bg-canvas px-3 py-2">
      {groups.map(group => group.items.length > 0 && <section key={group.label}>
        <h2 className="flex items-center gap-2 px-2 pb-1 text-xs text-muted">{group.label}<span>{group.items.length}</span></h2>
        {group.items.map(item => {
          const display = resolveDelegationDisplayState(item, t);
          const name = item.title ?? item.role ?? item.handle;
          const active = item.childThreadId === selected?.childThreadId;
          return <button key={item.childThreadId} type="button" aria-pressed={active} onClick={() => onSelect(item.id)}
            className={cn("flex min-h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-hover", active && "bg-active")}>
            <StatusDot tone={display.dotTone} pulse={display.pulse} />
            <span data-i18n-preserve className="min-w-0 flex-1 truncate text-primary" title={name}>{name}</span>
            <span className={cn("shrink-0", display.textClass)}>{display.label}</span>
          </button>;
        })}
      </section>)}
    </nav>}
    {selected && <details className="shrink-0 border-b border-hairline px-4 py-2 text-xs text-secondary">
      <summary className="cursor-pointer truncate" title={selected.actualTarget ? formatDelegationTarget(selected.actualTarget) : t("delegationActualUnknown")}>
        {t("delegationActualTarget")} · {selected.actualTarget ? formatDelegationTarget(selected.actualTarget) : t("delegationActualUnknown")}
      </summary>
      <p className="mt-2 break-all">{t("delegationRequestedTarget")} · {formatDelegationTarget(selected.requestedTarget)}</p>
      <p data-i18n-preserve className="mt-1 break-all font-mono-code">{selected.handle} · {selected.childThreadId}</p>
      {selected.errorCode && <p data-i18n-preserve className="mt-1 break-all text-danger">{selected.errorCode}</p>}
    </details>}
    {children}
  </div>;
}
