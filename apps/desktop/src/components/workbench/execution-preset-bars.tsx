import type {
  AgentPreset,
  AgentPresetSummary,
  DelegationMemberSummary,
  DelegationResultView,
  DelegationSummary,
  ExecutionMentionRef,
  ModelSelection,
  PresetRepairPath,
  ServerProvider,
  TargetResolutionResult,
} from "@workloom/contracts";
import {
  AlertTriangle,
  CornerDownRight,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { Select, type SelectOption } from "@/components/ui/select";
import type { BrokenExecutionChipInfo } from "@/features/thread/composer-ergonomics";
import { DelegationConversation, type DelegationEvent, type TaskControls } from "@/features/thread/delegation-inline-card";
import { renderMessage } from "@/features/thread/message-markdown";

interface PresetSentMessageMeta {
  readonly id: string;
  readonly prompt: string;
  readonly mentions: readonly ExecutionMentionRef[];
  readonly mentionLabels: readonly { kind: ExecutionMentionRef["kind"]; id: string; label: string }[];
  readonly mainPresetName?: string | undefined;
  readonly overrideSummary?: string | undefined;
  readonly delegationTargetLabel?: string | undefined;
  readonly selectionLabel: string;
  readonly instance: string;
}

export type PresetWorkbenchEvent =
  | DelegationEvent
  | { kind: "preset_user_message"; meta: PresetSentMessageMeta };

function optionEffort(selection: ModelSelection): string | undefined {
  const opt = selection.options?.find(item => item.id === "reasoningEffort");
  return typeof opt?.value === "string" ? opt.value : undefined;
}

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
  presets,
  presetSummaries,
  providers,
  selectedPresetId,
  selectedPreset,
  overrideSummary,
  resolution,
  onSelectPreset,
  onUndoOverride,
  onManagePresets,
  onEditPreset,
  onRepair,
}: {
  presets: readonly AgentPreset[];
  presetSummaries: readonly AgentPresetSummary[];
  providers: readonly ServerProvider[];
  selectedPresetId: string | null;
  selectedPreset: AgentPreset | undefined;
  overrideSummary: string | null;
  resolution?: TargetResolutionResult | undefined;
  onSelectPreset: (presetId: string | null) => void;
  onUndoOverride: () => void;
  onManagePresets: () => void;
  onEditPreset: (presetId: string) => void;
  onRepair: (repair: PresetRepairPath) => void;
}) {
  const { t } = useTranslation("workbench");
  const options: SelectOption[] = [
    { value: "__none__", label: t("presetNoneOption") },
    ...presets.map(preset => {
      const summary = presetSummaries.find(item => item.id === preset.id);
      const prov = providers.find(p => p.instanceId === preset.selection.instanceId);
      const effort = optionEffort(preset.selection);
      return {
        value: preset.id,
        label: preset.name,
        description: `${preset.selection.model}${effort ? ` · ${effort}` : ""}${summary && !summary.available ? ` · ${summary.unavailableReason ?? t("executionMentionUnavailable")}` : ""}`,
        icon: <ProviderGlyph driver={prov?.driver} className="size-3.5" aria-hidden="true" />,
        preserveI18n: true,
      };
    }),
  ];

  const driver = selectedPreset
    ? providers.find(p => p.instanceId === selectedPreset.selection.instanceId)?.driver
    : undefined;
  const effort = selectedPreset ? optionEffort(selectedPreset.selection) : undefined;

  return (
    <div className="mb-2.5 space-y-2">
      <div className="space-y-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="shrink-0 font-medium text-secondary">{t("presetMainThreadLabel")}</span>
          <div className="min-w-[160px] flex-1" title={selectedPreset?.name}>
            <Select
              size="sm"
              aria-label={t("presetMainThreadLabel")}
              value={selectedPresetId ?? "__none__"}
              onValueChange={value => onSelectPreset(value === "__none__" ? null : value)}
              options={options}
            />
          </div>
          <Button size="xs" variant="outline" className="shrink-0" onClick={onManagePresets}>
            <SlidersHorizontal className="size-3" aria-hidden="true" />
            {t("presetManageButton")}
          </Button>
        </div>
        {selectedPreset && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <Badge tone="neutral">
                <span className="inline-flex items-center gap-1 py-0.5 font-mono-code">
                  <ProviderGlyph driver={driver} className="size-3" aria-hidden="true" />
                  {selectedPreset.selection.model}
                  {effort ? ` · ${effort}` : ""}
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
            <div className="flex shrink-0 items-center gap-1">
              <Button size="xs" variant="ghost" onClick={() => onEditPreset(selectedPreset.id)}>
                <Pencil className="size-3" aria-hidden="true" />
                {t("presetEditButton")}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => onSelectPreset(null)}>
                <X className="size-3" aria-hidden="true" />
                {t("presetClearButton")}
              </Button>
            </div>
          </div>
        )}
      </div>

      <TemporaryOverrideBanner overrideSummary={overrideSummary} onUndoOverride={onUndoOverride} />

      {resolution && resolution.status === "blocked" && resolution.issues.length > 0 && (
        <Banner tone="amber" role="alert">
          <div className="space-y-1.5 text-xs">
            {resolution.issues.map(issue => (
              <div key={`${issue.code}:${issue.item}`} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="break-words">{issue.message} · {issue.repairAction}</span>
                </span>
                {issue.repairPath && (
                  <Button size="xs" variant="outline" onClick={() => onRepair(issue.repairPath!)}>
                    <Wrench className="size-3" aria-hidden="true" />
                    {t("executionMentionRepairAction")}
                  </Button>
                )}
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
                  {chip.kind !== "child_thread" && (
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

export function PresetsConversationStream({
  events,
  tasks,
  results,
  requests,
  cancellingIds,
  onCancel,
  onInspect,
  members,
}: TaskControls & {
  events: readonly PresetWorkbenchEvent[];
  tasks: readonly DelegationSummary[];
  results: Readonly<Record<string, DelegationResultView>>;
  members: readonly DelegationMemberSummary[];
}) {
  const { t } = useTranslation("workbench");
  const delegationOnly: DelegationEvent[] = [];

  const rendered: React.ReactNode[] = [];
  events.forEach((event, index) => {
    if (event.kind !== "preset_user_message") {
      delegationOnly.push(event);
      return;
    }
    if (delegationOnly.length) {
      const batch = delegationOnly.splice(0, delegationOnly.length);
      rendered.push(
        <DelegationConversation
          key={`del-${index}`}
          events={batch}
          tasks={tasks}
          results={results}
          requests={requests}
          cancellingIds={cancellingIds}
          onCancel={onCancel}
          onInspect={onInspect}
        />,
      );
    }
    const { meta } = event;
    const hasMeta =
      meta.mentionLabels.length > 0 ||
      !!meta.mainPresetName ||
      !!meta.overrideSummary ||
      !!meta.delegationTargetLabel;
    rendered.push(
      <div key={meta.id} className="space-y-1.5">
        {renderMessage({ role: "user", text: meta.prompt, messageId: meta.id, threadId: "root", instance: meta.instance })}
        <div className="ml-auto flex max-w-[85%] flex-wrap items-center justify-end gap-1.5 text-[11px] text-secondary">
          {meta.mainPresetName && (
            <Badge tone="neutral">
              <span className="inline-flex max-w-[260px] items-center gap-1 py-0.5" title={meta.mainPresetName}>
                <SlidersHorizontal className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{t("presetMainThreadLabel")}: {meta.mainPresetName}</span>
              </span>
            </Badge>
          )}
          {meta.mentionLabels.map(ref => {
            const Icon = ref.kind === "preset" ? Sparkles : ref.kind === "crew" ? Users : CornerDownRight;
            const roleText =
              ref.kind === "preset"
                ? t("executionMentionRolePreset")
                : ref.kind === "crew"
                  ? t("executionMentionRoleCrew")
                  : t("executionMentionRoleMember");
            const memberExists = ref.kind !== "child_thread" || members.some(m => m.childThreadId === ref.id);
            const fullBadgeText = `@${ref.label} · ${roleText}`;
            return (
              <Badge key={`${ref.kind}:${ref.id}`} tone={memberExists ? "blue" : "amber"}>
                <span data-i18n-preserve className="inline-flex max-w-[260px] items-center gap-1 py-0.5" title={fullBadgeText}>
                  <Icon className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{fullBadgeText}</span>
                </span>
              </Badge>
            );
          })}
          {meta.delegationTargetLabel && (
            <Badge tone="blue">@{meta.delegationTargetLabel} · {t("delegationChipHint")}</Badge>
          )}
          {meta.overrideSummary && <Badge tone="amber">{meta.overrideSummary}</Badge>}
          <span className="font-mono-code text-muted">{meta.selectionLabel}</span>
          <span>· {hasMeta ? t("sentNoAutoDispatchNote") : t("sentPlainTextNote")}</span>
        </div>
      </div>,
    );
  });

  if (delegationOnly.length) {
    rendered.push(
      <DelegationConversation
        key="del-tail"
        events={delegationOnly}
        tasks={tasks}
        results={results}
        requests={requests}
        cancellingIds={cancellingIds}
        onCancel={onCancel}
        onInspect={onInspect}
      />,
    );
  }
  return <>{rendered}</>;
}
