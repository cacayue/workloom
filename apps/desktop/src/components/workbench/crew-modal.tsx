import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import type {
  AgentPresetSummary,
  CrewDetail,
  CrewSummary,
  PresetRepairPath,
  Project,
} from "@workloom/contracts";
import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  Check,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import type { CrewMixSelection } from "@/features/thread/draft-store";
import { cn } from "@/lib/cn";

const menuItemClass =
  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-primary outline-none data-highlighted:bg-hover data-disabled:cursor-not-allowed data-disabled:opacity-45";

export interface CrewModalViewProps {
  readonly crews: readonly CrewSummary[];
  readonly crewDetails: Readonly<Record<string, CrewDetail>>;
  readonly onLoadCrew?: ((crewId: string) => Promise<CrewDetail | undefined>) | undefined;
  readonly presets: readonly AgentPresetSummary[];
  readonly projects?: readonly Project[] | undefined;
  readonly catalogStatus?: "ready" | "loading" | "error" | undefined;
  readonly catalogError?: string | undefined;
  readonly onRetryCatalog?: (() => void) | undefined;
  readonly value: CrewMixSelection;
  readonly hasCommittedSelection?: boolean | undefined;
  readonly initialAdjusting?: boolean | undefined;
  readonly initialOpenMenuCrewId?: string | undefined;
  readonly onChange: (next: CrewMixSelection) => void;
  readonly onOpenSaveAs: () => void;
  readonly onCreateCrew?: (() => void) | undefined;
  readonly onEditCrew?: ((crewId: string) => void) | undefined;
  readonly onDeleteCrewRequest?: ((crewId: string) => void) | undefined;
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
  onLoadCrew,
  presets,
  projects = [],
  catalogStatus = "ready",
  catalogError,
  onRetryCatalog,
  value,
  hasCommittedSelection = false,
  initialAdjusting = false,
  initialOpenMenuCrewId,
  onChange,
  onOpenSaveAs,
  onCreateCrew,
  onEditCrew,
  onDeleteCrewRequest,
  onApplyToMessage,
  onConfirmClear,
  onRepairPreset,
  onCancel,
  focusTarget,
}: CrewModalViewProps) {
  const { t } = useTranslation("workbench");
  const [adjusting, setAdjusting] = useState(initialAdjusting);
  const [query, setQuery] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(initialOpenMenuCrewId ?? null);
  const [pendingCrewId, setPendingCrewId] = useState<string | null>(null);
  const [crewLoadError, setCrewLoadError] = useState<string>();
  const searchRef = useRef<HTMLInputElement>(null);
  const saveAsBtnRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const awaitingInitCrewRef = useRef<string | null>(null);
  const selectSeqRef = useRef(0);

  useEffect(() => () => {
    selectSeqRef.current += 1;
  }, []);

  useEffect(() => {
    if (initialOpenMenuCrewId) return;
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
  }, [adjusting, focusTarget, initialOpenMenuCrewId]);

  const activeCrew = value.baseCrewId ? crews.find(c => c.id === value.baseCrewId) : undefined;
  const detail = activeCrew ? crewDetails[activeCrew.id] : undefined;
  const activeCrewId = activeCrew?.id;
  const loadingActiveDetail = adjusting && !!activeCrewId && !detail && !crewLoadError && Boolean(onLoadCrew);

  useEffect(() => {
    if (!adjusting || !activeCrewId || detail || crewLoadError || !onLoadCrew) return;
    const controller = new AbortController();
    void onLoadCrew(activeCrewId)
      .catch(error => {
        if (controller.signal.aborted) return;
        setCrewLoadError(error instanceof Error ? error.message : t("crewCatalogError", { message: "" }));
      });
    return () => controller.abort();
  }, [activeCrewId, adjusting, crewLoadError, detail, onLoadCrew, t]);

  useEffect(() => {
    if (!adjusting || !activeCrewId || !detail) return;
    if (awaitingInitCrewRef.current !== activeCrewId) return;
    awaitingInitCrewRef.current = null;
    const validIds = detail.members.filter(m => m.status === "available").map(m => m.presetId);
    onChange({ baseCrewId: activeCrewId, selectedPresetIds: validIds });
  }, [activeCrewId, adjusting, detail, onChange]);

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

  const clearingCommitted = hasCommittedSelection && selectedPresets.length === 0;
  const applyLabel =
    clearingCommitted
      ? t("crewConfirmClear")
      : isIntactCrew && activeCrew
        ? t("crewApplyWholeLabel", { name: activeCrew.name })
        : selectedPresets.length > 0
          ? t("crewApplyMixLabel", { selected: selectedPresets.length })
          : t("crewApplyToMessage");

  function openCrewAdjust(crew: CrewSummary) {
    selectSeqRef.current += 1;
    setPendingCrewId(null);
    setCrewLoadError(undefined);
    if (value.baseCrewId !== crew.id) {
      const crewDetail = crewDetails[crew.id];
      if (crewDetail) {
        awaitingInitCrewRef.current = null;
        const validIds = crewDetail.members.filter(m => m.status === "available").map(m => m.presetId);
        onChange({ baseCrewId: crew.id, selectedPresetIds: validIds });
      } else {
        awaitingInitCrewRef.current = crew.id;
        onChange({ baseCrewId: crew.id, selectedPresetIds: [] });
      }
    }
    setAdjusting(true);
  }

  function selectWholeCrew(crew: CrewSummary, crewDetail: CrewDetail) {
    const nextMix = { baseCrewId: crew.id, selectedPresetIds: crewDetail.presetIds };
    onChange(nextMix);
    onApplyToMessage({ kind: "crew", crew }, nextMix);
  }

  async function handleSelectWholeCrew(crew: CrewSummary) {
    const seq = ++selectSeqRef.current;
    setCrewLoadError(undefined);
    const existing = crewDetails[crew.id];
    if (existing) {
      selectWholeCrew(crew, existing);
      return;
    }
    if (!onLoadCrew) return;
    setPendingCrewId(crew.id);
    try {
      const loaded = await onLoadCrew(crew.id);
      if (selectSeqRef.current !== seq) return;
      if (loaded) selectWholeCrew(crew, loaded);
    } catch (error) {
      if (selectSeqRef.current !== seq) return;
      setCrewLoadError(error instanceof Error ? error.message : t("crewCatalogError", { message: "" }));
    } finally {
      if (selectSeqRef.current === seq) {
        setPendingCrewId(current => (current === crew.id ? null : current));
      }
    }
  }

  function handleCancel() {
    selectSeqRef.current += 1;
    setPendingCrewId(null);
    onCancel();
  }

  function togglePreset(presetId: string) {
    awaitingInitCrewRef.current = null;
    const next = selectedSet.has(presetId)
      ? value.selectedPresetIds.filter(id => id !== presetId)
      : [...value.selectedPresetIds, presetId];
    onChange({ baseCrewId: value.baseCrewId, selectedPresetIds: next });
  }

  const showRowMenu = Boolean(onEditCrew || onDeleteCrewRequest);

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

        {crewLoadError && (
          <Banner tone="danger" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="min-w-0 flex-1 break-words">{t("crewCatalogError", { message: crewLoadError })}</span>
              {adjusting && activeCrew && onLoadCrew && (
                <Button size="xs" variant="outline" className="shrink-0" onClick={() => setCrewLoadError(undefined)}>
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
              {onCreateCrew && (
                <Button
                  id="crew-create-btn"
                  size="sm"
                  variant="ink"
                  className="shrink-0"
                  onClick={() => {
                    selectSeqRef.current += 1;
                    setPendingCrewId(null);
                    onCreateCrew();
                  }}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  {t("crewCreateButton")}
                </Button>
              )}
            </div>

            {crews.length === 0 ? (
              <p className="rounded-md border border-hairline bg-canvas px-3 py-4 text-center text-secondary">{t("crewNoCrews")}</p>
            ) : filteredCrews.length === 0 ? (
              <p className="rounded-md border border-hairline bg-canvas px-3 py-4 text-center text-secondary">{t("teamSearchNoMatch")}</p>
            ) : (
              <ul className="space-y-1.5">
                {filteredCrews.map(crew => {
                  const crewDetail = crewDetails[crew.id];
                  const invalidCount = crew.invalidPresetIds?.length ?? 0;
                  const hasInvalidMembers = invalidCount > 0;
                  const validCount = crewDetail
                    ? crewDetail.members.filter(m => m.status === "available").length
                    : Math.max(0, crew.presetCount - invalidCount);
                  const isCurrent = activeCrew?.id === crew.id && value.selectedPresetIds.length > 0;
                  const loadingThis = pendingCrewId === crew.id;
                  const scopeProject = crew.projectId ? projects.find(p => p.id === crew.projectId)?.name : null;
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
                          {hasInvalidMembers ? (
                            <Badge tone="amber">{t("crewInvalidMembers", { count: invalidCount })}</Badge>
                          ) : null}
                          {scopeProject && <Badge tone="neutral">{scopeProject}</Badge>}
                        </div>
                        {crew.description && (
                          <p className="truncate text-xs text-secondary" title={crew.description}>{crew.description}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {hasInvalidMembers && onEditCrew ? (
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              selectSeqRef.current += 1;
                              setPendingCrewId(null);
                              onEditCrew(crew.id);
                            }}
                          >
                            <Wrench className="size-3" aria-hidden="true" />
                            {t("crewInspectRepairButton")}
                          </Button>
                        ) : (
                          <Button
                            size="xs"
                            variant="ink"
                            disabled={validCount === 0 || pendingCrewId !== null || (!crewDetail && !onLoadCrew)}
                            onClick={() => void handleSelectWholeCrew(crew)}
                          >
                            {loadingThis && <Loader2 className="size-3 shrink-0 motion-safe:animate-spin" aria-hidden="true" />}
                            {t("crewUseWholeButton")}
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => openCrewAdjust(crew)}
                        >
                          {t("crewAdjustMembersButton")}
                        </Button>
                        {showRowMenu && (
                          <Menu.Root
                            open={openMenuId === crew.id}
                            onOpenChange={nextOpen => setOpenMenuId(nextOpen ? crew.id : null)}
                          >
                            <Menu.Trigger
                              aria-label={t("crewMoreActions", { name: crew.name })}
                              render={<Button size="iconSm" variant="ghost" />}
                            >
                              <MoreHorizontal className="size-4" aria-hidden="true" />
                            </Menu.Trigger>
                            <Menu.Portal>
                              <Menu.Positioner align="end" sideOffset={4} collisionPadding={8} className="z-40">
                                <Menu.Popup
                                  aria-label={t("crewMoreActions", { name: crew.name })}
                                  className={popoverSurfaceClass("min-w-[168px] p-1")}
                                >
                                  {onEditCrew && (
                                    <Menu.Item
                                      className={menuItemClass}
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        selectSeqRef.current += 1;
                                        setPendingCrewId(null);
                                        onEditCrew(crew.id);
                                      }}
                                    >
                                      <Pencil className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                      <span>{t("crewEditAction")}</span>
                                    </Menu.Item>
                                  )}
                                  {onDeleteCrewRequest && (
                                    <Menu.Item
                                      className={cn(menuItemClass, "text-danger")}
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        selectSeqRef.current += 1;
                                        setPendingCrewId(null);
                                        onDeleteCrewRequest(crew.id);
                                      }}
                                    >
                                      <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                                      <span>{t("crewDeleteAction")}</span>
                                    </Menu.Item>
                                  )}
                                </Menu.Popup>
                              </Menu.Positioner>
                            </Menu.Portal>
                          </Menu.Root>
                        )}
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
                <Button size="xs" variant="ghost" onClick={() => {
                  awaitingInitCrewRef.current = null;
                  onChange({ baseCrewId: null, selectedPresetIds: [] });
                }}>
                  {t("crewClearSelection")}
                </Button>
              )}
            </div>

            {loadingActiveDetail && (
              <output className="flex items-center gap-2 rounded-lg border border-hairline bg-canvas px-3 py-3 text-secondary">
                <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                <span>{t("crewCatalogLoading")}</span>
              </output>
            )}

            {detail && (
              <section aria-label={t("crewSubsetHeading")} className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h3 className="text-[11px] font-medium text-muted">{t("crewSubsetHeading")}</h3>
                  <span className="text-[11px] text-secondary">
                    {t("crewSubsetSummary", { selected: validCrewPresetIds.filter(id => selectedSet.has(id)).length, total: detail.members.length })}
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
                        disabled={!member.preset.available && !checked}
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-canvas px-3 py-2 text-[11px] text-secondary">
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
            disabled={catalogStatus !== "ready" || selectedPresets.length === 0}
            onClick={onOpenSaveAs}
          >
            <BookmarkPlus className="size-3.5" aria-hidden="true" />
            {t("crewSaveAsTrigger")}
          </Button>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={handleCancel}>
              {t("teamModalCancel")}
            </Button>
            <Button
              id="crew-apply-to-message-btn"
              size="sm"
              variant="ink"
              className="max-w-[240px]"
              disabled={catalogStatus !== "ready" || (!clearingCommitted && selectedPresets.length === 0 && !isIntactCrew)}
              onClick={() => {
                if (clearingCommitted) {
                  onConfirmClear?.();
                } else if (isIntactCrew && activeCrew) {
                  onApplyToMessage({ kind: "crew", crew: activeCrew }, value);
                } else if (selectedPresets.length > 0) {
                  onApplyToMessage(
                    { kind: "presets", presets: selectedPresets },
                    { baseCrewId: value.baseCrewId, selectedPresetIds: selectedPresets.map(p => p.id) },
                  );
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
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {value.selectedPresetIds.length > 0 && (
              <Button
                id="crew-continue-adjust-btn"
                size="sm"
                variant="secondary"
                onClick={() => {
                  selectSeqRef.current += 1;
                  setPendingCrewId(null);
                  setAdjusting(true);
                }}
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                {t("crewContinueAdjustButton", { selected: value.selectedPresetIds.length })}
              </Button>
            )}
            <Button
              id="crew-custom-mix-btn"
              size="sm"
              variant="outline"
              onClick={() => {
                selectSeqRef.current += 1;
                setPendingCrewId(null);
                awaitingInitCrewRef.current = null;
                onChange({ baseCrewId: null, selectedPresetIds: [] });
                setAdjusting(true);
              }}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              {t("crewCustomMixButton")}
            </Button>
          </div>
          <Button size="sm" variant="ghost" onClick={handleCancel}>
            {t("teamModalCancel")}
          </Button>
        </footer>
      )}
    </div>
  );
}
