import { Input } from "@base-ui/react/input";
import {
  saveCrewBodySchema,
  type AgentPreset,
  type AgentPresetSummary,
  type Crew,
  type CrewDetail,
  type CrewSummary,
  type PresetRepairPath,
  type SaveCrewBody,
} from "@workloom/contracts";
import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import type { CrewMixSelection } from "@/features/thread/draft-store";
import { cn } from "@/lib/cn";

export type { CrewMixSelection };

export interface CrewModalViewProps {
  readonly crews: readonly CrewSummary[];
  readonly crewDetails: Readonly<Record<string, CrewDetail>>;
  readonly presets: readonly AgentPresetSummary[];
  readonly catalogStatus?: "ready" | "loading" | "error" | undefined;
  readonly catalogError?: string | undefined;
  readonly onRetryCatalog?: (() => void) | undefined;
  readonly value: CrewMixSelection;
  readonly hasCommittedSelection?: boolean | undefined;
  readonly initialAdjusting?: boolean | undefined;
  readonly onChange: (next: CrewMixSelection) => void;
  readonly onOpenSaveAs: () => void;
  readonly onApplyToMessage: (
    payload: { kind: "crew"; crew: CrewSummary } | { kind: "presets"; presets: readonly AgentPresetSummary[] },
    committedMix: CrewMixSelection,
  ) => void;
  readonly onConfirmClear?: (() => void) | undefined;
  readonly onRepairPreset: (repair?: PresetRepairPath) => void;
  readonly onCancel: () => void;
  readonly focusTarget?: "save-as" | "first" | undefined;
}

export function CrewModalView({
  crews,
  crewDetails,
  presets,
  catalogStatus = "ready",
  catalogError,
  onRetryCatalog,
  value,
  hasCommittedSelection = false,
  initialAdjusting = false,
  onChange,
  onOpenSaveAs,
  onApplyToMessage,
  onConfirmClear,
  onRepairPreset,
  onCancel,
  focusTarget,
}: CrewModalViewProps) {
  const { t } = useTranslation("workbench");
  const [adjusting, setAdjusting] = useState(initialAdjusting);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const saveAsBtnRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusTarget === "save-as") {
      saveAsBtnRef.current?.focus({ preventScroll: true });
      return;
    }
    if (focusTarget === "first") {
      const firstFocusable = bodyRef.current?.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled])");
      firstFocusable?.focus({ preventScroll: true });
      return;
    }
    if (!adjusting) {
      const id = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(id);
    }
  }, [adjusting, focusTarget]);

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

  const selectedSet = new Set(value.selectedPresetIds);
  const isModifiedMix =
    (activeCrew && !isIntactCrew) || (!activeCrew && value.selectedPresetIds.length > 0);
  const crewMemberIds = new Set(detail?.members.map(m => m.presetId) ?? []);
  const extraPresets = presets.filter(p => !crewMemberIds.has(p.id));
  const selectedPresets = presets.filter(p => selectedSet.has(p.id));

  const filteredCrews = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return crews;
    return crews.filter(crew =>
      crew.name.toLowerCase().includes(q) || crew.description.toLowerCase().includes(q),
    );
  }, [crews, query]);

  const clearingCommitted = hasCommittedSelection && value.selectedPresetIds.length === 0;
  const applyLabel =
    clearingCommitted
      ? t("crewConfirmClear")
      : isIntactCrew && activeCrew
        ? t("crewApplyWholeLabel", { name: activeCrew.name })
        : value.selectedPresetIds.length > 0
          ? t("crewApplyMixLabel", { selected: value.selectedPresetIds.length })
          : t("crewApplyToMessage");

  function openCrewAdjust(crew: CrewSummary) {
    if (value.baseCrewId !== crew.id) {
      const crewDetail = crewDetails[crew.id];
      const validIds = crewDetail
        ? crewDetail.members.filter(m => m.status === "available").map(m => m.presetId)
        : [];
      onChange({ baseCrewId: crew.id, selectedPresetIds: validIds });
    }
    setAdjusting(true);
  }

  function selectWholeCrew(crew: CrewSummary) {
    const crewDetail = crewDetails[crew.id];
    const validIds = crewDetail
      ? crewDetail.members.filter(m => m.status === "available").map(m => m.presetId)
      : [];
    const nextMix: CrewMixSelection = { baseCrewId: crew.id, selectedPresetIds: validIds };
    onChange(nextMix);
    if (!crew.invalidPresetIds?.length && validIds.length > 0) {
      onApplyToMessage({ kind: "crew", crew }, nextMix);
    } else {
      const chosenPresets = presets.filter(p => validIds.includes(p.id));
      onApplyToMessage({ kind: "presets", presets: chosenPresets }, nextMix);
    }
  }

  function togglePreset(presetId: string) {
    const next = selectedSet.has(presetId)
      ? value.selectedPresetIds.filter(id => id !== presetId)
      : [...value.selectedPresetIds, presetId];
    onChange({ baseCrewId: value.baseCrewId, selectedPresetIds: next });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={bodyRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
        {catalogStatus === "loading" && (
          <output className="flex items-center gap-2 rounded-md border border-hairline bg-canvas px-3 py-3 text-secondary">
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

        {catalogStatus === "ready" && !adjusting && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                <Input
                  ref={searchRef}
                  id="crew-search-input"
                  aria-label={t("teamSearchCrewPlaceholder")}
                  placeholder={t("teamSearchCrewPlaceholder")}
                  value={query}
                  onValueChange={setQuery}
                  className="h-8 w-full rounded-md border border-hairline bg-canvas pr-3 pl-8 text-xs text-primary placeholder:text-muted focus:border-strong"
                />
              </div>
              {value.selectedPresetIds.length > 0 && (
                <Button
                  id="crew-continue-adjust-btn"
                  size="sm"
                  variant="secondary"
                  className="shrink-0"
                  onClick={() => setAdjusting(true)}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  {t("crewContinueAdjustButton", { selected: value.selectedPresetIds.length })}
                </Button>
              )}
              <Button
                id="crew-custom-mix-btn"
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => {
                  onChange({ baseCrewId: null, selectedPresetIds: [] });
                  setAdjusting(true);
                }}
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                {t("crewCustomMixButton")}
              </Button>
            </div>

            {crews.length === 0 ? (
              <p className="rounded-md border border-hairline bg-canvas px-3 py-4 text-center text-secondary">{t("crewNoCrews")}</p>
            ) : filteredCrews.length === 0 ? (
              <p className="rounded-md border border-hairline bg-canvas px-3 py-4 text-center text-secondary">{t("teamSearchNoMatch")}</p>
            ) : (
              <ul className="space-y-1.5">
                {filteredCrews.map(crew => {
                  const crewDetail = crewDetails[crew.id];
                  const validCount = crewDetail
                    ? crewDetail.members.filter(m => m.status === "available").length
                    : crew.presetCount;
                  const isCurrent = activeCrew?.id === crew.id && value.selectedPresetIds.length > 0;
                  return (
                    <li
                      key={crew.id}
                      className={cn(
                        "flex flex-col gap-2 rounded-lg border bg-canvas px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between",
                        isCurrent ? "border-strong bg-active/40" : "border-hairline",
                      )}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span data-i18n-preserve className="min-w-0 truncate text-[13px] font-medium text-primary" title={crew.name}>
                            {crew.name}
                          </span>
                          <Badge tone="neutral">{t("crewMembersCount", { count: crew.presetCount })}</Badge>
                          {crew.invalidPresetIds?.length ? (
                            <Badge tone="amber">{t("crewInvalidMembers", { count: crew.invalidPresetIds.length })}</Badge>
                          ) : null}
                        </div>
                        {crew.description && (
                          <p className="truncate text-xs text-secondary" title={crew.description}>{crew.description}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => openCrewAdjust(crew)}
                        >
                          {t("crewAdjustMembersButton")}
                        </Button>
                        <Button
                          size="xs"
                          variant="ink"
                          disabled={validCount === 0}
                          onClick={() => selectWholeCrew(crew)}
                        >
                          {t("crewUseWholeButton")}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {catalogStatus === "ready" && adjusting && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Button size="xs" variant="ghost" onClick={() => setAdjusting(false)}>
                  <ArrowLeft className="size-3" aria-hidden="true" />
                  {t("crewAdjustBackToList")}
                </Button>
                <span data-i18n-preserve className="min-w-0 truncate text-[13px] font-medium text-primary">
                  {activeCrew ? activeCrew.name : t("crewCustomMixButton")}
                </span>
              </div>
              {(activeCrew || value.selectedPresetIds.length > 0) && (
                <Button size="xs" variant="ghost" onClick={() => onChange({ baseCrewId: null, selectedPresetIds: [] })}>
                  {t("crewClearSelection")}
                </Button>
              )}
            </div>

            {detail && (
              <section aria-label={t("crewSubsetHeading")} className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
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
                          className="flex items-center justify-between gap-2 rounded-md border border-danger/30 bg-danger-soft px-2.5 py-1.5 text-danger"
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
                            onClick={() => onRepairPreset(member.repairPath)}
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
                          "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left motion-interactive",
                          checked ? "border-hairline bg-elevated text-primary" : "border-transparent bg-surface text-secondary hover:bg-hover",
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

            <section aria-label={t("crewExtraPresetsHeading")} className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
              <h3 className="text-[11px] font-medium text-muted">{t("crewExtraPresetsHeading")}</h3>
              {extraPresets.length === 0 ? (
                <p className="text-[11px] text-secondary">{t("teamEmptyExtraPresets")}</p>
              ) : (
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
                        className="max-w-full"
                      >
                        <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                        <span data-i18n-preserve className="max-w-44 truncate">{preset.name}</span>
                      </Button>
                    );
                  })}
                </div>
              )}
            </section>

            {isModifiedMix && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber/30 bg-amber-soft px-3 py-2 text-[11px] text-amber">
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
          </div>
        )}
      </div>

      {adjusting ? (
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-5 py-3">
          <Button
            ref={saveAsBtnRef}
            id="crew-save-as-trigger"
            size="sm"
            variant="outline"
            disabled={catalogStatus !== "ready" || value.selectedPresetIds.length === 0}
            onClick={onOpenSaveAs}
          >
            <BookmarkPlus className="size-3.5" aria-hidden="true" />
            {t("crewSaveAsTrigger")}
          </Button>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={onCancel}>
              {t("teamModalCancel")}
            </Button>
            <Button
              id="crew-apply-to-message-btn"
              size="sm"
              variant="ink"
              className="max-w-[240px]"
              disabled={catalogStatus !== "ready" || (!clearingCommitted && value.selectedPresetIds.length === 0 && !isIntactCrew)}
              onClick={() => {
                if (clearingCommitted) {
                  onConfirmClear?.();
                } else if (isIntactCrew && activeCrew) {
                  onApplyToMessage({ kind: "crew", crew: activeCrew }, value);
                } else if (selectedPresets.length > 0) {
                  onApplyToMessage({ kind: "presets", presets: selectedPresets }, value);
                }
              }}
            >
              <span className="min-w-0 truncate" title={applyLabel}>
                {applyLabel}
              </span>
            </Button>
          </div>
        </footer>
      ) : (
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-surface px-5 py-3">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t("teamModalCancel")}
          </Button>
        </footer>
      )}
    </div>
  );
}

export interface CrewSaveAsViewProps {
  readonly presets: readonly AgentPresetSummary[];
  readonly selectedPresetIds: readonly string[];
  readonly activeProjectId?: string | null | undefined;
  readonly onSaveCrew: (body: SaveCrewBody) => Promise<Crew>;
  readonly onSaved: (created: Crew) => void;
  readonly onCancel: () => void;
}

export function CrewSaveAsView({
  presets,
  selectedPresetIds,
  activeProjectId = null,
  onSaveCrew,
  onSaved,
  onCancel,
}: CrewSaveAsViewProps) {
  const { t } = useTranslation("workbench");
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [saveError, setSaveError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const input = bodyRef.current?.querySelector<HTMLElement>("input");
    input?.focus({ preventScroll: true });
  }, []);

  const selectedPresets = selectedPresetIds
    .map(id => presets.find(p => p.id === id))
    .filter((p): p is AgentPresetSummary => Boolean(p));

  async function submitSaveAs() {
    setSaveError(undefined);
    const scopedProjectId = selectedPresets.find(p => p.projectId != null)?.projectId ?? null;
    const body: SaveCrewBody = {
      name: newName.trim(),
      description: newDesc.trim(),
      presetIds: [...selectedPresetIds],
      projectId: scopedProjectId ?? (activeProjectId && selectedPresets.some(p => p.projectId === activeProjectId) ? activeProjectId : null),
    };
    const parsed = saveCrewBodySchema.safeParse(body);
    if (!parsed.success) {
      setSaveError(parsed.error.issues[0]?.message ?? t("crewSaveAsName"));
      return;
    }
    setSaving(true);
    try {
      const created = await onSaveCrew(parsed.data);
      onSaved(created);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t("crewSaveAsName"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={bodyRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-muted">{t("crewSubsetHeading")}</span>
          <div className="flex flex-wrap gap-1.5">
            {selectedPresets.map(preset => (
              <Badge key={preset.id} tone="neutral">
                <span data-i18n-preserve className="inline-flex max-w-[240px] items-center gap-1 py-0.5" title={preset.name}>
                  <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{preset.name}</span>
                </span>
              </Badge>
            ))}
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-hairline bg-canvas p-3.5">
          <FormField
            id="crew-save-as-name"
            label={t("crewSaveAsName")}
            placeholder={t("crewSaveAsNamePlaceholder")}
            value={newName}
            onValueChange={setNewName}
          />
          <FormField
            id="crew-save-as-desc"
            label={t("crewSaveAsDesc")}
            placeholder={t("crewSaveAsDescPlaceholder")}
            value={newDesc}
            onValueChange={setNewDesc}
          />
          {saveError && <p role="alert" className="text-xs text-danger">{saveError}</p>}
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-surface px-5 py-3">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t("teamModalCancel")}
        </Button>
        <Button
          id="crew-save-as-submit-btn"
          size="sm"
          variant="ink"
          disabled={saving || !newName.trim() || selectedPresetIds.length === 0}
          onClick={() => void submitSaveAs()}
        >
          {t("crewSaveAsSubmit")}
        </Button>
      </footer>
    </div>
  );
}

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
