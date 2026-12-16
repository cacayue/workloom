import { Popover } from "@base-ui/react/popover";
import {
  saveCrewBodySchema,
  type AgentPresetSummary,
  type Crew,
  type CrewDetail,
  type CrewSummary,
  type PresetRepairPath,
  type SaveCrewBody,
} from "@workloom/contracts";
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";

export interface CrewMixSelection {
  readonly baseCrewId: string | null;
  readonly selectedPresetIds: readonly string[];
}

export interface CrewPopoverProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly crews: readonly CrewSummary[];
  readonly crewDetails: Readonly<Record<string, CrewDetail>>;
  readonly presets: readonly AgentPresetSummary[];
  readonly catalogStatus?: "ready" | "loading" | "error" | undefined;
  readonly catalogError?: string | undefined;
  readonly onRetryCatalog?: (() => void) | undefined;
  readonly value: CrewMixSelection;
  readonly onChange: (next: CrewMixSelection) => void;
  readonly onSaveCrew: (body: SaveCrewBody) => Promise<Crew>;
  readonly onApplyToMessage: (payload: { kind: "crew"; crew: CrewSummary } | { kind: "presets"; presets: readonly AgentPresetSummary[] }) => void;
  readonly onOpenPresetEditor: (repair?: PresetRepairPath) => void;
  readonly compactTrigger?: boolean | undefined;
}

export function CrewFloatingSection(props: CrewPopoverProps) {
  const { t } = useTranslation("workbench");
  const { open, onOpenChange, crews, crewDetails, presets, value, compactTrigger = false } = props;
  const activeCrew = value.baseCrewId ? crews.find(c => c.id === value.baseCrewId) : undefined;
  const detail = activeCrew ? crewDetails[activeCrew.id] : undefined;
  const validCrewPresetIds = detail
    ? detail.members.filter(m => m.status === "available").map(m => m.presetId)
    : [];
  const isIntactCrew =
    !!activeCrew &&
    !!detail &&
    validCrewPresetIds.length > 0 &&
    validCrewPresetIds.length === value.selectedPresetIds.length &&
    validCrewPresetIds.every(id => value.selectedPresetIds.includes(id)) &&
    !(activeCrew.invalidPresetIds?.length);
  const summaryLabel = activeCrew
    ? isIntactCrew
      ? t("crewSelectedBadge", { name: activeCrew.name, selected: value.selectedPresetIds.length, total: activeCrew.presetCount })
      : t("crewMixBadge", { selected: value.selectedPresetIds.length })
    : value.selectedPresetIds.length > 0
      ? t("crewMixBadge", { selected: value.selectedPresetIds.length })
      : null;

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      {compactTrigger ? (
        <Popover.Trigger render={<Button size="sm" variant="outline" />}>
          <Users className="size-3.5" aria-hidden="true" />
          <span>Crew</span>
          {value.selectedPresetIds.length > 0 && (
            <Badge tone={isIntactCrew ? "neutral" : "amber"}>{value.selectedPresetIds.length}</Badge>
          )}
        </Popover.Trigger>
      ) : (
        <div className="border-b border-hairline p-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-primary">
              <Users className="size-4 shrink-0 text-secondary" aria-hidden="true" />
              <span className="truncate">{t("crewPanelTitle")}</span>
            </span>
            <Button
              size="iconSm"
              variant="ghost"
              aria-label={t("presetManageButton")}
              title={t("presetManageButton")}
              onClick={() => props.onOpenPresetEditor()}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
          {summaryLabel && (
            <div className="mt-1.5 flex items-center justify-between gap-1.5">
              <Badge tone={isIntactCrew ? "neutral" : "amber"}>
                <span data-i18n-preserve className="max-w-[190px] truncate" title={summaryLabel}>
                  {summaryLabel}
                </span>
              </Badge>
              <Button
                size="xs"
                variant="ghost"
                aria-label={t("crewClearSelection")}
                onClick={() => props.onChange({ baseCrewId: null, selectedPresetIds: [] })}
              >
                <X className="size-3" aria-hidden="true" />
              </Button>
            </div>
          )}
          <div className="mt-2">
            <Popover.Trigger render={<Button size="sm" variant="outline" className="w-full justify-between" />}>
              <span>{t("crewOpenButton")}</span>
              {summaryLabel && <span className="text-[11px] text-secondary">{value.selectedPresetIds.length}</span>}
            </Popover.Trigger>
          </div>
        </div>
      )}

      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} collisionPadding={12} className="z-30">
          <Popover.Popup className={popoverSurfaceClass("max-h-[min(78dvh,620px)] w-[min(360px,calc(100vw-24px))] overflow-y-auto rounded-xl p-3")}>
            <CrewPopoverBody
              {...props}
              activeCrew={activeCrew}
              detail={detail}
              validCrewPresetIds={validCrewPresetIds}
              isIntactCrew={isIntactCrew}
              presets={presets}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function CrewPopoverBody({
  crews,
  crewDetails,
  presets,
  catalogStatus = "ready",
  catalogError,
  onRetryCatalog,
  value,
  onChange,
  onSaveCrew,
  onApplyToMessage,
  onOpenPresetEditor,
  onOpenChange,
  activeCrew,
  detail,
  validCrewPresetIds,
  isIntactCrew,
}: CrewPopoverProps & {
  activeCrew: CrewSummary | undefined;
  detail: CrewDetail | undefined;
  validCrewPresetIds: readonly string[];
  isIntactCrew: boolean;
}) {
  const { t } = useTranslation("workbench");
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [saveError, setSaveError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const selectedSet = new Set(value.selectedPresetIds);
  const isModifiedMix =
    (activeCrew && !isIntactCrew) || (!activeCrew && value.selectedPresetIds.length > 0);
  const crewMemberIds = new Set(detail?.members.map(m => m.presetId) ?? []);
  const extraPresets = presets.filter(p => !crewMemberIds.has(p.id));
  const selectedPresets = presets.filter(p => selectedSet.has(p.id));

  const applyLabel =
    isIntactCrew && activeCrew
      ? t("crewApplyWholeLabel", { name: activeCrew.name })
      : value.selectedPresetIds.length > 0
        ? t("crewApplyMixLabel", { selected: value.selectedPresetIds.length })
        : t("crewApplyToMessage");

  function selectCrew(crew: CrewSummary, crewDetail: CrewDetail | undefined) {
    const validIds = crewDetail
      ? crewDetail.members.filter(m => m.status === "available").map(m => m.presetId)
      : [];
    onChange({ baseCrewId: crew.id, selectedPresetIds: validIds });
  }

  function togglePreset(presetId: string) {
    const next = selectedSet.has(presetId)
      ? value.selectedPresetIds.filter(id => id !== presetId)
      : [...value.selectedPresetIds, presetId];
    onChange({ baseCrewId: value.baseCrewId, selectedPresetIds: next });
  }

  async function submitSaveAs() {
    setSaveError(undefined);
    const body: SaveCrewBody = {
      name: newName.trim(),
      description: newDesc.trim(),
      presetIds: [...value.selectedPresetIds],
    };
    const parsed = saveCrewBodySchema.safeParse(body);
    if (!parsed.success) {
      setSaveError(parsed.error.issues[0]?.message ?? t("crewSaveAsName"));
      return;
    }
    setSaving(true);
    try {
      const created = await onSaveCrew(parsed.data);
      onChange({ baseCrewId: created.id, selectedPresetIds: [...created.presetIds] });
      setSaveAsOpen(false);
      setNewName("");
      setNewDesc("");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t("crewSaveAsName"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 text-xs">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Popover.Title className="text-[13px] font-semibold text-primary">{t("crewPanelTitle")}</Popover.Title>
          <Popover.Description className="mt-0.5 text-[11px] text-secondary">{t("crewPopoverDesc")}</Popover.Description>
        </div>
        <Button size="xs" variant="ghost" onClick={() => { onOpenChange(false); onOpenPresetEditor(); }}>
          <SlidersHorizontal className="size-3" aria-hidden="true" />
          {t("presetManageButton")}
        </Button>
      </header>

      {catalogStatus === "loading" && (
        <output className="flex items-center gap-2 rounded-md border border-hairline bg-canvas px-2.5 py-3 text-secondary">
          <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
          <span>{t("crewCatalogLoading")}</span>
        </output>
      )}

      {catalogStatus === "error" && (
        <Banner tone="danger" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="min-w-0 flex-1 break-words">{t("crewCatalogError", { message: catalogError ?? "" })}</span>
            {onRetryCatalog && (
              <Button size="xs" variant="outline" className="shrink-0" onClick={onRetryCatalog}>
                <RefreshCw className="size-3" aria-hidden="true" />
                {t("crewCatalogRetry")}
              </Button>
            )}
          </div>
        </Banner>
      )}

      {catalogStatus === "ready" && (
        <>
          <section aria-label={t("crewSavedListHeading")} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-medium text-muted">{t("crewSavedListHeading")}</h3>
              {(activeCrew || value.selectedPresetIds.length > 0) && (
                <Button size="xs" variant="ghost" onClick={() => onChange({ baseCrewId: null, selectedPresetIds: [] })}>
                  {t("crewClearSelection")}
                </Button>
              )}
            </div>
            {crews.length === 0 ? (
              <p className="rounded-md border border-hairline bg-canvas px-2.5 py-2 text-secondary">{t("crewNoCrews")}</p>
            ) : (
              <div className="space-y-1">
                {crews.map(crew => {
                  const selected = activeCrew?.id === crew.id;
                  return (
                    <button
                      key={crew.id}
                      type="button"
                      aria-pressed={selected}
                      title={`${crew.name}${crew.description ? ` · ${crew.description}` : ""}`}
                      onClick={() => selectCrew(crew, crewDetails[crew.id])}
                      className={cn(
                        "flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left motion-interactive",
                        selected ? "border-strong bg-active" : "border-hairline bg-canvas hover:bg-hover",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span data-i18n-preserve className="block truncate font-medium text-primary">{crew.name}</span>
                        {crew.description && (
                          <span className="mt-0.5 block truncate text-[11px] text-secondary">{crew.description}</span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <Badge tone="neutral">{t("crewMembersCount", { count: crew.presetCount })}</Badge>
                        {crew.invalidPresetIds?.length ? (
                          <Badge tone="amber">{t("crewInvalidMembers", { count: crew.invalidPresetIds.length })}</Badge>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {detail && (
            <section aria-label={t("crewSubsetHeading")} className="space-y-1.5 border-t border-hairline pt-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <h3 className="text-[11px] font-medium text-muted">{t("crewSubsetHeading")}</h3>
                <span className="text-[11px] text-secondary">
                  {t("crewSubsetSummary", { selected: value.selectedPresetIds.length, total: detail.members.length })}
                </span>
              </div>
              <div className="space-y-1">
                {detail.members.map(member => {
                  if (member.status === "missing") {
                    return (
                      <div
                        key={member.presetId}
                        className="flex items-center justify-between gap-2 rounded-md border border-danger/30 bg-danger-soft px-2 py-1.5 text-danger"
                      >
                        <span
                          className="flex min-w-0 flex-1 items-center gap-1.5"
                          title={t("crewMissingPresetLabel", { id: member.presetId })}
                        >
                          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{t("crewMissingPresetLabel", { id: member.presetId })}</span>
                        </span>
                        <Button
                          size="xs"
                          variant="outline"
                          className="shrink-0"
                          onClick={() => {
                            onOpenChange(false);
                            onOpenPresetEditor(member.repairPath);
                          }}
                        >
                          <Wrench className="size-3" aria-hidden="true" />
                          {t("executionMentionRepairAction")}
                        </Button>
                      </div>
                    );
                  }
                  const checked = selectedSet.has(member.presetId);
                  const memberTitle = !member.preset.available && member.preset.unavailableReason
                    ? `${member.preset.name} · ${member.preset.unavailableReason}`
                    : member.preset.name;
                  return (
                    <button
                      key={member.presetId}
                      type="button"
                      aria-pressed={checked}
                      aria-label={memberTitle}
                      title={memberTitle}
                      onClick={() => togglePreset(member.presetId)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left motion-interactive",
                        checked ? "border-hairline bg-elevated text-primary" : "border-transparent bg-canvas text-secondary hover:bg-hover",
                      )}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "grid size-4 shrink-0 place-items-center rounded border",
                            checked ? "border-ink bg-ink text-ink-fg" : "border-strong bg-surface",
                          )}
                        >
                          {checked && <Check className="size-3" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span data-i18n-preserve className="block truncate font-medium">{member.preset.name}</span>
                          {!member.preset.available && member.preset.unavailableReason && (
                            <span className="block truncate text-[11px] text-amber">{member.preset.unavailableReason}</span>
                          )}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {extraPresets.length > 0 && (
            <section aria-label={t("crewExtraPresetsHeading")} className="space-y-1.5 border-t border-hairline pt-2.5">
              <h3 className="text-[11px] font-medium text-muted">{t("crewExtraPresetsHeading")}</h3>
              <div className="flex flex-wrap gap-1.5">
                {extraPresets.map(preset => {
                  const checked = selectedSet.has(preset.id);
                  const pillTitle = !preset.available
                    ? `${preset.name}${preset.unavailableReason ? ` · ${preset.unavailableReason}` : ""}`
                    : `${preset.name}${preset.description ? ` · ${preset.description}` : ""}`;
                  return (
                    <Button
                      key={preset.id}
                      size="xs"
                      variant={checked ? "secondary" : "outline"}
                      aria-pressed={checked}
                      disabled={!preset.available}
                      title={pillTitle}
                      onClick={() => togglePreset(preset.id)}
                    >
                      <Sparkles className="size-3" aria-hidden="true" />
                      <span data-i18n-preserve className="max-w-36 truncate">{preset.name}</span>
                    </Button>
                  );
                })}
              </div>
            </section>
          )}

          {isModifiedMix && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber/30 bg-amber-soft px-2.5 py-1.5 text-[11px] text-amber">
              <span>{t("crewTempMixStatus")}</span>
              {activeCrew && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => onChange({ baseCrewId: activeCrew.id, selectedPresetIds: validCrewPresetIds })}
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  {t("crewRestoreSelection")}
                </Button>
              )}
            </div>
          )}

          {saveAsOpen ? (
            <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-2.5">
              <FormField
                label={t("crewSaveAsName")}
                placeholder={t("crewSaveAsNamePlaceholder")}
                value={newName}
                onValueChange={setNewName}
              />
              <FormField
                label={t("crewSaveAsDesc")}
                placeholder={t("crewSaveAsDescPlaceholder")}
                value={newDesc}
                onValueChange={setNewDesc}
              />
              {saveError && <p role="alert" className="text-[11px] text-danger">{saveError}</p>}
              <div className="flex items-center justify-end gap-1.5">
                <Button size="xs" variant="ghost" onClick={() => { setSaveAsOpen(false); setSaveError(undefined); }}>
                  {t("presetDeleteCancel")}
                </Button>
                <Button size="xs" variant="ink" disabled={saving || !newName.trim() || !value.selectedPresetIds.length} onClick={() => void submitSaveAs()}>
                  {t("crewSaveAsSubmit")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2.5">
              <Button
                size="sm"
                variant="outline"
                disabled={value.selectedPresetIds.length === 0}
                onClick={() => setSaveAsOpen(true)}
              >
                <BookmarkPlus className="size-3.5" aria-hidden="true" />
                {t("crewSaveAsTrigger")}
              </Button>
              <Button
                size="sm"
                variant="ink"
                className="max-w-full"
                disabled={value.selectedPresetIds.length === 0 && !isIntactCrew}
                onClick={() => {
                  if (isIntactCrew && activeCrew) {
                    onApplyToMessage({ kind: "crew", crew: activeCrew });
                  } else if (selectedPresets.length > 0) {
                    onApplyToMessage({ kind: "presets", presets: selectedPresets });
                  }
                  onOpenChange(false);
                }}
              >
                <span className="min-w-0 truncate" title={applyLabel}>
                  {applyLabel}
                </span>
              </Button>
            </div>
          )}

          <p className="text-[11px] text-muted">
            {value.selectedPresetIds.length === 0 ? t("crewEmptyActionHint") : t("crewApplyHint")}
          </p>
        </>
      )}
    </div>
  );
}
