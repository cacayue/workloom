import { optionEffort } from "./preset-selection";
import type {
  AgentPreset,
  PresetRepairPath,
  ServerProvider,
  TargetResolutionResult,
} from "@workloom/contracts";
import {
  AlertTriangle,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Wrench,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import type { BrokenExecutionChipInfo } from "@/features/thread/composer-ergonomics";

export function TemporaryOverrideBanner({
  overrideSummary,
  onUndoOverride,
  className,
}: {
  overrideSummary: string | null;
  onUndoOverride: () => void;
  className?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  if (!overrideSummary) return null;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber/30 bg-amber-soft px-3 py-1.5 text-xs text-amber${className ? ` ${className}` : ""}`}>
      <span className="min-w-0 break-words">{t("presetOverrideLabel", { summary: overrideSummary })}</span>
      <Button size="xs" variant="outline" className="shrink-0" onClick={onUndoOverride}>
        <RotateCcw className="size-3" aria-hidden="true" />
        {t("presetOverrideUndo")}
      </Button>
    </div>
  );
}

export function MainThreadPresetBar({
  providers,
  selectedPreset,
  overrideSummary,
  resolution,
  onClearPreset,
  onUndoOverride,
  onEditPreset,
  onRepair,
}: {
  providers: readonly ServerProvider[];
  selectedPreset: AgentPreset | undefined;
  overrideSummary: string | null;
  resolution?: TargetResolutionResult | undefined;
  onClearPreset: () => void;
  onUndoOverride: () => void;
  onEditPreset: (presetId: string) => void;
  onRepair: (repair: PresetRepairPath) => void;
}) {
  const { t } = useTranslation("workbench");
  const hasBlocked = !!(resolution && resolution.status === "blocked" && resolution.issues.length > 0);
  if (!selectedPreset && !overrideSummary && !hasBlocked) return null;

  const driver = selectedPreset
    ? providers.find(p => p.instanceId === selectedPreset.selection.instanceId)?.driver
    : undefined;
  const effort = selectedPreset ? optionEffort(selectedPreset.selection, providers) : undefined;

  return (
    <div className="mb-2.5 space-y-2">
      {selectedPreset && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs">
          <div className="flex min-w-[200px] flex-1 flex-wrap items-center gap-1.5">
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 font-medium text-primary" title={selectedPreset.name}>
              <SlidersHorizontal className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
              <span className="shrink-0 text-secondary">{t("presetMainThreadLabel")}:</span>
              <span data-i18n-preserve className="max-w-[200px] truncate">{selectedPreset.name}</span>
            </span>
            <Badge tone="neutral">
              <span className="inline-flex max-w-[240px] items-center gap-1 py-0.5 font-mono-code" title={`${selectedPreset.selection.model}${effort ? ` · ${effort}` : ""}`}>
                <ProviderGlyph driver={driver} className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {selectedPreset.selection.model}
                  {effort ? ` · ${effort}` : ""}
                </span>
              </span>
            </Badge>
            {selectedPreset.skills?.length ? (
              <Badge tone="neutral">
                {t("presetSkillsCount", { count: selectedPreset.skills.length })}
              </Badge>
            ) : null}
            {selectedPreset.refs?.length ? (
              <Badge tone="neutral">
                {t("presetRefsCount", { count: selectedPreset.refs.length })}
              </Badge>
            ) : null}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <Button size="xs" variant="ghost" onClick={() => onEditPreset(selectedPreset.id)}>
              <Pencil className="size-3" aria-hidden="true" />
              {t("presetEditButton")}
            </Button>
            <Button size="xs" variant="ghost" onClick={onClearPreset}>
              <X className="size-3" aria-hidden="true" />
              {t("presetClearButton")}
            </Button>
          </div>
        </div>
      )}

      <TemporaryOverrideBanner overrideSummary={overrideSummary} onUndoOverride={onUndoOverride} />

      {hasBlocked && (
        <Banner tone="amber" role="alert">
          <div className="space-y-1.5 text-xs">
            {resolution.issues.map(issue => (
              <div key={`${issue.code}:${issue.item}`} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="break-words">{issue.message} · {issue.repairAction}</span>
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {issue.repairPath && (
                    <Button size="xs" variant="outline" onClick={() => onRepair(issue.repairPath!)}>
                      <Wrench className="size-3" aria-hidden="true" />
                      {t("executionMentionRepairAction")}
                    </Button>
                  )}
                  {!selectedPreset && (
                    <Button size="xs" variant="ghost" onClick={onClearPreset}>
                      <X className="size-3" aria-hidden="true" />
                      {t("presetClearButton")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Banner>
      )}
    </div>
  );
}

export function BrokenMentionRepairBar({
  brokenChips,
  onRepair,
  onRemove,
}: {
  brokenChips: readonly BrokenExecutionChipInfo[];
  onRepair: (chip: BrokenExecutionChipInfo) => void;
  onRemove: (chip: BrokenExecutionChipInfo) => void;
}) {
  const { t } = useTranslation("workbench");
  if (!brokenChips.length) return null;
  return (
    <div className="mb-2">
      <Banner tone="danger" role="alert">
        <div className="space-y-2 text-xs">
          <p className="font-medium">{t("executionMentionBrokenBanner")}</p>
          <div className="divide-y divide-danger/15">
            {brokenChips.map(chip => (
              <div key={`${chip.kind}:${chip.id}`} className="flex flex-col gap-1.5 py-1.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <span data-i18n-preserve className="min-w-0 break-words">
                  @{chip.label}{chip.reason ? ` · ${chip.reason}` : ""}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {(chip.kind === "preset" || chip.kind === "crew") && (
                    <Button size="xs" variant="outline" onClick={() => onRepair(chip)}>
                      <Wrench className="size-3" aria-hidden="true" />
                      {t("executionMentionRepairAction")}
                    </Button>
                  )}
                  <Button size="xs" variant="ghost" onClick={() => onRemove(chip)}>
                    <X className="size-3" aria-hidden="true" />
                    {t("executionMentionDismissAction")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Banner>
    </div>
  );
}
