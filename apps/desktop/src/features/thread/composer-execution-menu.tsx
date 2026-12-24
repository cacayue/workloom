import { revealActiveRow } from "@/components/ui/reveal-active-row";
import { useTranslation } from "react-i18next";
import { CornerDownRight, SlidersHorizontal, Users } from "lucide-react";
import { MotionMenuHighlight } from "@/components/ui/motion";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import type {
  ComposerCrewMentionCandidate,
  ComposerExecutionMentionStatus,
  ComposerMemberMentionCandidate,
  ComposerPresetMentionCandidate,
} from "./composer-trigger";

function mentionStatusLabel(
  status: ComposerExecutionMentionStatus,
  reason: string | undefined,
  t: ReturnType<typeof useTranslation<"workbench">>["t"],
): string {
  if (reason) return reason;
  if (status === "missing") return t("executionMentionMissing");
  if (status === "forbidden") return t("executionMentionForbidden");
  return t("executionMentionUnavailable");
}

export function ComposerExecutionMenuSections({
  presetActionLabel,
  presetMentions,
  crewMentions,
  memberMentions,
  activeIndex,
  onHoverIndex,
  onSelectPreset,
  onSelectCrew,
  onSelectMember,
}: {
  presetActionLabel?: string;
  presetMentions: readonly ComposerPresetMentionCandidate[];
  crewMentions: readonly ComposerCrewMentionCandidate[];
  memberMentions: readonly ComposerMemberMentionCandidate[];
  activeIndex: number;
  onHoverIndex: (index: number) => void;
  onSelectPreset?: ((item: ComposerPresetMentionCandidate) => void) | undefined;
  onSelectCrew?: ((item: ComposerCrewMentionCandidate) => void) | undefined;
  onSelectMember?: ((item: ComposerMemberMentionCandidate) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const readyPresets = presetMentions.filter(item => item.status === "ready");
  const readyCrews = crewMentions.filter(item => item.status === "ready");
  const readyMembers = memberMentions.filter(item => item.status === "ready");

  const crewOffset = readyPresets.length;
  const memberOffset = crewOffset + readyCrews.length;

  return (
    <>
      {presetMentions.length > 0 && (
        <section aria-label={t("executionPresetsHeading")}>
          <p className="px-2.5 py-1 text-[11px] font-medium text-muted">{t("executionPresetsHeading")}</p>
          <ul className="space-y-0.5">
            {presetMentions.map(item => {
              const ready = item.status === "ready";
              const readyIdx = ready ? readyPresets.findIndex(entry => entry.id === item.id) : -1;
              const selected = ready && readyIdx >= 0 && activeIndex === readyIdx;
              const reasonText = ready ? presetActionLabel ?? t("executionMentionRolePreset") : mentionStatusLabel(item.status, item.reason, t);
              return (
                <li key={item.id}>
                  <button
                    id={readyIdx >= 0 ? `composer-option-${readyIdx}` : undefined}
                    type="button"
                    disabled={!ready}
                    ref={selected ? revealActiveRow : undefined}
                    aria-pressed={selected}
                    title={`${item.name}${item.modelLabel ? ` · ${item.modelLabel}${item.optionLabel ? ` · ${item.optionLabel}` : ""}` : ""}${item.description ? ` · ${item.description}` : ""} · ${reasonText}`}
                    onMouseDown={event => event.preventDefault()}
                    onMouseMove={() => { if (readyIdx >= 0) onHoverIndex(readyIdx); }}
                    onClick={() => { if (ready) onSelectPreset?.(item); }}
                    className="relative flex min-h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1 text-left text-[12px] disabled:cursor-not-allowed disabled:bg-subtle"
                  >
                    {selected && <MotionMenuHighlight layoutId="composer-trigger-active" />}
                    <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                      {item.driver ? (
                        <ProviderGlyph driver={item.driver} className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                      ) : (
                        <SlidersHorizontal className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                      )}
                      <span data-i18n-preserve className="min-w-0 truncate font-medium text-primary">{item.name}</span>
                      {item.modelLabel && (
                        <span data-i18n-preserve className="min-w-0 flex-1 truncate font-mono-code text-[11px] text-secondary">
                          {item.modelLabel}{item.optionLabel ? ` · ${item.optionLabel}` : ""}
                        </span>
                      )}
                    </span>
                    <span className={`relative z-10 max-w-[50%] shrink-0 truncate text-right text-[11px] ${ready ? "text-muted" : "text-danger"}`}>
                      {reasonText}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {crewMentions.length > 0 && (
        <section
          aria-label={t("executionCrewsHeading")}
          className={presetMentions.length > 0 ? "border-t border-hairline pt-1" : undefined}
        >
          <p className="px-2.5 py-1 text-[11px] font-medium text-muted">{t("executionCrewsHeading")}</p>
          <ul className="space-y-0.5">
            {crewMentions.map(item => {
              const ready = item.status === "ready";
              const localIdx = ready ? readyCrews.findIndex(entry => entry.id === item.id) : -1;
              const globalIdx = localIdx >= 0 ? crewOffset + localIdx : -1;
              const selected = ready && globalIdx >= 0 && activeIndex === globalIdx;
              const suffix = !ready
                ? mentionStatusLabel(item.status, item.reason, t)
                : item.invalidCount
                  ? t("crewInvalidMembers", { count: item.invalidCount })
                  : t("crewMembersCount", { count: item.presetCount });
              return (
                <li key={item.id}>
                  <button
                    id={globalIdx >= 0 ? `composer-option-${globalIdx}` : undefined}
                    type="button"
                    disabled={!ready}
                    ref={selected ? revealActiveRow : undefined}
                    aria-pressed={selected}
                    title={`${item.name}${item.description ? ` · ${item.description}` : ""} · ${suffix}`}
                    onMouseDown={event => event.preventDefault()}
                    onMouseMove={() => { if (globalIdx >= 0) onHoverIndex(globalIdx); }}
                    onClick={() => { if (ready) onSelectCrew?.(item); }}
                    className="relative flex min-h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1 text-left text-[12px] disabled:cursor-not-allowed disabled:bg-subtle"
                  >
                    {selected && <MotionMenuHighlight layoutId="composer-trigger-active" />}
                    <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                      <Users className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                      <span data-i18n-preserve className="min-w-0 truncate font-medium text-primary">{item.name}</span>
                      {item.description && (
                        <span className="min-w-0 flex-1 truncate text-secondary">{item.description}</span>
                      )}
                    </span>
                    <span className={`relative z-10 max-w-[50%] shrink-0 truncate text-right text-[11px] ${!ready ? "text-danger" : item.invalidCount ? "text-amber" : "text-muted"}`}>
                      {suffix}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {memberMentions.length > 0 && (
        <section
          aria-label={t("executionMembersHeading")}
          className={presetMentions.length > 0 || crewMentions.length > 0 ? "border-t border-hairline pt-1" : undefined}
        >
          <p className="px-2.5 py-1 text-[11px] font-medium text-muted">{t("executionMembersHeading")}</p>
          <ul className="space-y-0.5">
            {memberMentions.map(item => {
              const ready = item.status === "ready";
              const localIdx = ready ? readyMembers.findIndex(entry => entry.id === item.id) : -1;
              const globalIdx = localIdx >= 0 ? memberOffset + localIdx : -1;
              const selected = ready && globalIdx >= 0 && activeIndex === globalIdx;
              const note = ready
                ? (item.reason ? `${item.statusLabel} · ${item.reason}` : `${item.statusLabel} · ${t("executionMentionRoleMember")}`)
                : mentionStatusLabel(item.status, item.reason, t);
              return (
                <li key={item.id}>
                  <button
                    id={globalIdx >= 0 ? `composer-option-${globalIdx}` : undefined}
                    type="button"
                    disabled={!ready}
                    ref={selected ? revealActiveRow : undefined}
                    aria-pressed={selected}
                    title={`${item.name}${item.modelLabel ? ` · ${item.modelLabel}` : ""} · ${note}`}
                    onMouseDown={event => event.preventDefault()}
                    onMouseMove={() => { if (globalIdx >= 0) onHoverIndex(globalIdx); }}
                    onClick={() => { if (ready) onSelectMember?.(item); }}
                    className="relative flex min-h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1 text-left text-[12px] disabled:cursor-not-allowed disabled:bg-subtle"
                  >
                    {selected && <MotionMenuHighlight layoutId="composer-trigger-active" />}
                    <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                      <CornerDownRight className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                      <span data-i18n-preserve className="min-w-0 truncate font-medium text-primary">{item.name}</span>
                      {item.modelLabel && (
                        <span data-i18n-preserve className="hidden min-w-0 flex-1 truncate font-mono-code text-[11px] text-secondary sm:block">
                          {item.modelLabel}
                        </span>
                      )}
                    </span>
                    <span className={`relative z-10 max-w-[52%] shrink-0 truncate text-right text-[11px] ${ready ? "text-muted" : "text-danger"}`}>
                      {note}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
