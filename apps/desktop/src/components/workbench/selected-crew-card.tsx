import type {
  AgentPreset,
  AgentPresetSummary,
  CrewDetail,
  CrewSummary,
} from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import type { CrewMixSelection } from "@/features/thread/draft-store";
import { cn } from "@/lib/cn";

export interface SelectedCrewCardProps {
  readonly value: CrewMixSelection;
  readonly crews: readonly CrewSummary[];
  readonly crewDetails: Readonly<Record<string, CrewDetail>>;
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly compact?: boolean | undefined;
}

export function SelectedCrewCard({
  value,
  crews,
  crewDetails,
  presets,
  presetSummaries,
  compact = false,
}: SelectedCrewCardProps) {
  const { t } = useTranslation("workbench");
  if (value.selectedPresetIds.length === 0) return null;

  const activeCrew = value.baseCrewId ? crews.find(c => c.id === value.baseCrewId) : undefined;
  const detail = activeCrew ? crewDetails[activeCrew.id] : undefined;
  const isSubsetOnly =
    !!activeCrew &&
    !!detail &&
    value.selectedPresetIds.every(id => detail.members.some(m => m.presetId === id));

  const crewTitle = activeCrew ? activeCrew.name : t("crewConfirmedPureMixName");
  const countLabel =
    isSubsetOnly && activeCrew
      ? `${value.selectedPresetIds.length}/${activeCrew.presetCount}`
      : t("crewCountPeople", { selected: value.selectedPresetIds.length });

  const selectedEntries = value.selectedPresetIds.map(id => {
    const preset = presets.find(p => p.id === id);
    const summary = presetSummaries.find(s => s.id === id);
    const unavailable = !preset || (summary ? !summary.available : false);
    return {
      id,
      name: preset?.name ?? id,
      unavailable,
      missing: !preset,
    };
  });

  if (compact) {
    return (
      <section
        aria-label={t("crewConfirmedHeading")}
        data-testid="selected-crew-card"
        className="shrink-0 border-b border-hairline bg-surface/95 px-3 py-2 text-xs"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="shrink-0 text-[11px] text-muted">{t("crewConfirmedHeading")}</span>
            <span data-i18n-preserve className="min-w-0 truncate font-medium text-primary" title={crewTitle}>
              {crewTitle}
            </span>
          </span>
          <span className="shrink-0 text-[11px] text-secondary">{countLabel}</span>
        </div>
        <ul className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-secondary">
          {selectedEntries.map(entry => (
            <li key={entry.id} data-i18n-preserve className={cn("max-w-full truncate", entry.unavailable && "text-amber")} title={entry.name}>
              {entry.name}
              {entry.unavailable && ` (${entry.missing ? t("executionMentionMissing") : t("crewConfirmedUnavailableBadge")})`}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section
      aria-label={t("crewConfirmedHeading")}
      data-testid="selected-crew-card"
      className="space-y-1.5 border-b border-hairline p-3 text-xs"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium text-muted">{t("crewConfirmedHeading")}</span>
        <span className="shrink-0 text-[11px] text-secondary">{countLabel}</span>
      </div>

      <div data-i18n-preserve className="truncate text-[13px] font-semibold text-primary" title={crewTitle}>
        {crewTitle}
      </div>

      <ul className="space-y-0.5 text-xs text-primary">
        {selectedEntries.map(entry => (
          <li
            key={entry.id}
            data-i18n-preserve
            title={entry.name}
            className={cn("truncate", entry.unavailable && "text-amber")}
          >
            {entry.name}
            {entry.unavailable && (
              <span className="ml-1 text-[11px]">
                ({entry.missing ? t("executionMentionMissing") : t("crewConfirmedUnavailableBadge")})
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
