import {
  saveCrewBodySchema,
  type AgentPresetSummary,
  type Crew,
  type CrewDetail,
  type CrewSummary,
  type Project,
  type SaveCrewBody,
} from "@workloom/contracts";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select, type SelectOption } from "@/components/ui/select";
import { formatApiFailure } from "@/features/thread/thread-failure";

export interface CrewEditorDraftSnapshot {
  readonly mode: "create" | "edit";
  readonly crewId?: string | undefined;
  readonly name: string;
  readonly description: string;
  readonly projectId: string | null;
  readonly selectedIds: readonly string[];
}

export interface CrewEditorViewProps {
  readonly mode: "create" | "edit";
  readonly editingCrew?: CrewSummary | undefined;
  readonly crewDetail?: CrewDetail | undefined;
  readonly restoredDraft?: CrewEditorDraftSnapshot | undefined;
  readonly onLoadCrew?: ((crewId: string) => Promise<CrewDetail | undefined>) | undefined;
  readonly presets: readonly AgentPresetSummary[];
  readonly initialPresetIds: readonly string[];
  readonly projects: readonly Project[];
  readonly activeProjectId: string | null;
  readonly confirmDelete?: boolean | undefined;
  readonly deleteEntryOrigin?: "list" | "editor" | undefined;
  readonly isReferencedInDraft?: boolean | undefined;
  readonly onSaveCrew: (body: SaveCrewBody) => Promise<Crew>;
  readonly onDeleteCrew?: ((crewId: string) => Promise<void>) | undefined;
  readonly onCreatePresetForMissing?: ((draft: CrewEditorDraftSnapshot, missingId: string) => void) | undefined;
  readonly onConfirmDeleteChange?: ((confirming: boolean) => void) | undefined;
  readonly onSaved: (saved: Crew) => void;
  readonly onDeleted?: ((crewId: string) => void) | undefined;
  readonly onCancel: () => void;
}

export function CrewEditorView({
  mode,
  editingCrew,
  crewDetail,
  restoredDraft,
  onLoadCrew,
  presets,
  initialPresetIds,
  projects,
  activeProjectId,
  confirmDelete: controlledConfirmDelete,
  deleteEntryOrigin = "editor",
  isReferencedInDraft = false,
  onSaveCrew,
  onDeleteCrew,
  onCreatePresetForMissing,
  onConfirmDeleteChange,
  onSaved,
  onDeleted,
  onCancel,
}: CrewEditorViewProps) {
  const { t } = useTranslation("workbench");
  const { t: tErr } = useTranslation("errors");

  const [name, setName] = useState(() => restoredDraft?.name ?? (mode === "edit" ? editingCrew?.name ?? "" : ""));
  const [description, setDescription] = useState(() => restoredDraft?.description ?? (mode === "edit" ? editingCrew?.description ?? "" : ""));
  const [editedIds, setEditedIds] = useState<readonly string[] | null>(() => {
    if (restoredDraft) return [...restoredDraft.selectedIds];
    return mode === "edit" ? null : [...initialPresetIds];
  });
  const [projectId, setProjectId] = useState<string | null>(() => {
    if (restoredDraft) return restoredDraft.projectId;
    if (mode === "edit") return editingCrew?.projectId ?? null;
    const initialPresets = initialPresetIds
      .map(id => presets.find(p => p.id === id))
      .filter((p): p is AgentPresetSummary => Boolean(p));
    return initialPresets.find(p => p.projectId != null)?.projectId ?? null;
  });
  const [loadError, setLoadError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [uncontrolledConfirmDelete, setUncontrolledConfirmDelete] = useState(false);
  const confirmDelete = mode === "edit" && (controlledConfirmDelete ?? uncontrolledConfirmDelete);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);

  const editingCrewId = mode === "edit" ? editingCrew?.id : undefined;
  const needsDetail = mode === "edit" && !!editingCrewId && !crewDetail && !restoredDraft && !loadError && Boolean(onLoadCrew);
  const selectedIds = useMemo(
    () => editedIds ?? (mode === "edit" && crewDetail ? crewDetail.presetIds : initialPresetIds),
    [crewDetail, editedIds, initialPresetIds, mode],
  );

  useEffect(() => {
    if (confirmDelete) {
      cancelDeleteRef.current?.focus({ preventScroll: true });
      return;
    }
    const input = bodyRef.current?.querySelector<HTMLElement>("input");
    input?.focus({ preventScroll: true });
  }, [confirmDelete]);

  useEffect(() => {
    if (!editingCrewId || crewDetail || loadError || !onLoadCrew) return;
    const controller = new AbortController();
    void onLoadCrew(editingCrewId).catch(error => {
      if (controller.signal.aborted) return;
      setLoadError(error instanceof Error ? formatApiFailure(error, tErr) : tErr("reconnect"));
    });
    return () => controller.abort();
  }, [crewDetail, editingCrewId, loadError, onLoadCrew, tErr]);

  const presetById = useMemo(() => new Map(presets.map(p => [p.id, p])), [presets]);
  const missingIds = useMemo(
    () => selectedIds.filter(id => !presetById.has(id)),
    [presetById, selectedIds],
  );
  const validPresets = useMemo(
    () => selectedIds.map(id => presetById.get(id)).filter((p): p is AgentPresetSummary => Boolean(p)),
    [presetById, selectedIds],
  );
  const availableToAdd = useMemo(() => {
    const chosen = new Set(selectedIds);
    return presets.filter(p => !chosen.has(p.id));
  }, [presets, selectedIds]);
  const replacementCandidates = useMemo(
    () => availableToAdd.filter(p => p.available),
    [availableToAdd],
  );

  const forcedProjectId = useMemo(
    () => validPresets.find(p => p.projectId != null)?.projectId ?? null,
    [validPresets],
  );
  const effectiveProjectId = forcedProjectId ?? projectId;

  const activeProjectName = useMemo(
    () => projects.find(p => p.id === (effectiveProjectId ?? activeProjectId))?.name ?? effectiveProjectId ?? activeProjectId ?? "",
    [activeProjectId, effectiveProjectId, projects],
  );

  const scopeOptions = useMemo<SelectOption[]>(() => {
    const opts: SelectOption[] = [];
    if (!forcedProjectId) {
      opts.push({ value: "__global__", label: t("presetScopeGlobal") });
    }
    const targetProjectId = forcedProjectId ?? activeProjectId ?? editingCrew?.projectId ?? null;
    if (targetProjectId) {
      const targetName = projects.find(p => p.id === targetProjectId)?.name ?? targetProjectId;
      opts.push({ value: targetProjectId, label: t("presetScopeProject", { project: targetName }) });
    }
    return opts;
  }, [activeProjectId, editingCrew?.projectId, forcedProjectId, projects, t]);

  function setDeleteConfirmation(next: boolean) {
    setSaveError(undefined);
    if (controlledConfirmDelete === undefined) setUncontrolledConfirmDelete(next);
    onConfirmDeleteChange?.(next);
  }

  function removeMember(presetId: string) {
    if (replacingId === presetId) setReplacingId(null);
    setEditedIds(selectedIds.filter(id => id !== presetId));
  }

  function addMember(presetId: string) {
    setEditedIds(selectedIds.includes(presetId) ? selectedIds : [...selectedIds, presetId]);
  }

  function replaceMissingMember(missingId: string, replacementPresetId: string) {
    setEditedIds(selectedIds.map(id => (id === missingId ? replacementPresetId : id)));
    setReplacingId(null);
  }

  function removeAllMissing() {
    setReplacingId(null);
    setEditedIds(selectedIds.filter(id => presetById.has(id)));
  }

  function captureDraft(): CrewEditorDraftSnapshot {
    return {
      mode,
      crewId: editingCrewId,
      name,
      description,
      projectId: effectiveProjectId,
      selectedIds,
    };
  }

  async function submitSave() {
    if (validPresets.length === 0 || missingIds.length > 0) return;
    setSaveError(undefined);
    const body: SaveCrewBody = {
      ...(mode === "edit" && editingCrewId ? { id: editingCrewId } : {}),
      name: name.trim(),
      description: description.trim(),
      presetIds: validPresets.map(p => p.id),
      projectId: effectiveProjectId,
    };
    const parsed = saveCrewBodySchema.safeParse(body);
    if (!parsed.success) {
      setSaveError(parsed.error.issues[0]?.message ?? t("crewEditorName"));
      return;
    }
    setSaving(true);
    try {
      const saved = await onSaveCrew(parsed.data);
      onSaved(saved);
    } catch (error) {
      setSaveError(error instanceof Error ? formatApiFailure(error, tErr) : tErr("reconnect"));
    } finally {
      setSaving(false);
    }
  }

  async function submitDelete() {
    if (!editingCrewId || !onDeleteCrew) return;
    setSaveError(undefined);
    setSaving(true);
    try {
      await onDeleteCrew(editingCrewId);
      setDeleteConfirmation(false);
      onDeleted?.(editingCrewId);
    } catch (error) {
      setSaveError(error instanceof Error ? formatApiFailure(error, tErr) : tErr("reconnect"));
    } finally {
      setSaving(false);
    }
  }

  // Focused, mutually exclusive delete confirmation state: keeps consequences visible above the fold even at 400px.
  if (confirmDelete && mode === "edit" && editingCrew && onDeleteCrew) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 text-xs">
          <div className="space-y-2 rounded-lg border border-danger/30 bg-danger-soft p-4">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle className="size-4 shrink-0 text-danger" aria-hidden="true" />
              <h3 data-i18n-preserve className="min-w-0 flex-1 text-sm font-semibold text-primary break-words">
                {t("crewEditorDeleteTitle", { name: editingCrew.name })}
              </h3>
              <Badge tone="neutral">{t("crewMembersCount", { count: editingCrew.presetCount })}</Badge>
            </div>
            <p className="text-xs leading-relaxed text-primary break-words">
              {isReferencedInDraft
                ? t("crewEditorDeleteConfirmHint", { name: editingCrew.name })
                : t("crewEditorDeleteGeneralHint", { name: editingCrew.name })}
            </p>
          </div>

          {saveError && (
            <Banner tone="danger" role="alert">
              <span className="text-xs break-words">{saveError}</span>
            </Banner>
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-surface px-5 py-3">
          <Button
            ref={cancelDeleteRef}
            id="crew-delete-cancel-btn"
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              if (deleteEntryOrigin === "list") {
                onCancel();
              } else {
                setDeleteConfirmation(false);
              }
            }}
          >
            {t("presetDeleteCancel")}
          </Button>
          <Button
            id="crew-delete-confirm-btn"
            size="sm"
            variant="danger"
            disabled={saving}
            onClick={() => void submitDelete()}
          >
            {t("crewEditorDeleteConfirm")}
          </Button>
        </footer>
      </div>
    );
  }

  const canSubmit = !saving && !needsDetail && Boolean(name.trim()) && validPresets.length > 0 && missingIds.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={bodyRef} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 py-4 text-xs">
        {needsDetail && (
          <output className="flex items-center gap-2 rounded-md border border-hairline bg-canvas px-3 py-3 text-secondary">
            <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
            <span>{t("crewEditorLoading")}</span>
          </output>
        )}

        {loadError && (
          <Banner tone="danger" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="min-w-0 flex-1 break-words">{loadError}</span>
              <Button size="xs" variant="outline" className="shrink-0" onClick={() => setLoadError(undefined)}>
                <RefreshCw className="size-3" aria-hidden="true" />
                {t("crewCatalogRetry")}
              </Button>
            </div>
          </Banner>
        )}

        {saveError && (
          <Banner tone="danger" role="alert">
            <span className="text-xs break-words">{saveError}</span>
          </Banner>
        )}

        {missingIds.length > 0 && (
          <Banner tone="amber" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 flex-1 items-start gap-1.5">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{t("crewEditorMissingBanner", { count: missingIds.length })}</span>
              </span>
              {missingIds.length > 1 && (
                <Button
                  id="crew-remove-missing-btn"
                  size="xs"
                  variant="outline"
                  className="shrink-0"
                  disabled={saving}
                  onClick={removeAllMissing}
                >
                  <X className="size-3" aria-hidden="true" />
                  {t("crewEditorRemoveMissing")}
                </Button>
              )}
            </div>
          </Banner>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            id="crew-editor-name"
            label={mode === "create" ? t("crewSaveAsName") : t("crewEditorName")}
            placeholder={t("crewSaveAsNamePlaceholder")}
            value={name}
            onValueChange={setName}
          />
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetFieldScope")}
            <Select
              aria-label={t("presetFieldScope")}
              value={effectiveProjectId ?? "__global__"}
              disabled={Boolean(forcedProjectId) || scopeOptions.length <= 1}
              onValueChange={val => setProjectId(val === "__global__" ? null : val)}
              options={scopeOptions}
            />
          </label>
        </div>

        {forcedProjectId && (
          <p className="text-[11px] text-secondary">
            {t("crewEditorScopeProjectWarning")} ({activeProjectName})
          </p>
        )}

        <FormField
          id="crew-editor-desc"
          label={t("crewSaveAsDesc")}
          placeholder={t("crewSaveAsDescPlaceholder")}
          value={description}
          onValueChange={setDescription}
        />

        <section aria-label={t("crewEditorMembersHeading")} className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h3 className="text-[11px] font-medium text-muted">{t("crewEditorMembersHeading")}</h3>
            <span className="text-[11px] text-secondary">
              {t("crewEditorMembersCount", { count: validPresets.length })}
            </span>
          </div>

          {missingIds.length > 0 && (
            <div className="space-y-1.5">
              {missingIds.map(id => {
                const isReplacing = replacingId === id;
                return (
                  <div key={id} className="space-y-2 rounded-md border border-danger/30 bg-danger-soft px-2.5 py-2 text-danger">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 flex-1 items-center gap-1.5" title={t("crewMissingPresetLabel", { id })}>
                        <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 truncate">{t("crewMissingPresetLabel", { id })}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="xs"
                          variant="outline"
                          aria-expanded={isReplacing}
                          disabled={saving}
                          onClick={() => setReplacingId(isReplacing ? null : id)}
                        >
                          <ArrowLeftRight className="size-3" aria-hidden="true" />
                          {isReplacing ? t("crewEditorReplaceCancel") : t("crewEditorReplaceAction")}
                        </Button>
                        <Button
                          size="iconSm"
                          variant="ghost"
                          aria-label={t("crewEditorRemoveMember", { name: id })}
                          disabled={saving}
                          onClick={() => removeMember(id)}
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {isReplacing && (
                      <div className="space-y-2 rounded-md border border-hairline bg-surface p-2.5 text-primary">
                        <p className="text-[11px] text-secondary">{t("crewEditorReplaceHeading")}</p>
                        {replacementCandidates.length === 0 ? (
                          <p className="text-[11px] text-secondary">{t("crewEditorReplaceEmpty")}</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {replacementCandidates.map(candidate => (
                              <Button
                                key={candidate.id}
                                size="xs"
                                variant="secondary"
                                disabled={saving}
                                title={candidate.name}
                                onClick={() => replaceMissingMember(id, candidate.id)}
                                className="max-w-full"
                              >
                                <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                                <span data-i18n-preserve className="max-w-44 truncate">{candidate.name}</span>
                              </Button>
                            ))}
                          </div>
                        )}
                        {onCreatePresetForMissing && (
                          <div className="pt-0.5">
                            <Button
                              size="xs"
                              variant="ghost"
                              disabled={saving}
                              onClick={() => onCreatePresetForMissing(captureDraft(), id)}
                            >
                              <Plus className="size-3" aria-hidden="true" />
                              {t("crewEditorCreatePresetAction")}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {validPresets.length === 0 ? (
            <p className="rounded-md border border-dashed border-hairline px-3 py-2.5 text-center text-[11px] text-secondary">
              {t("crewEditorEmptyMembers")}
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {validPresets.map(preset => (
                <Badge key={preset.id} tone={preset.available ? "neutral" : "amber"}>
                  <span className="inline-flex max-w-[240px] items-center gap-1 py-0.5" title={preset.name}>
                    <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                    <span data-i18n-preserve className="truncate">{preset.name}</span>
                    <button
                      type="button"
                      aria-label={t("crewEditorRemoveMember", { name: preset.name })}
                      disabled={saving}
                      onClick={() => removeMember(preset.id)}
                      className="inline-grid size-4 shrink-0 cursor-pointer place-items-center rounded hover:text-primary disabled:opacity-45"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                </Badge>
              ))}
            </div>
          )}
        </section>

        <section aria-label={t("crewEditorAddPresetHeading")} className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
          <h3 className="text-[11px] font-medium text-muted">{t("crewEditorAddPresetHeading")}</h3>
          {!presets.length && onCreatePresetForMissing ? (
            <Button size="sm" onClick={() => onCreatePresetForMissing(captureDraft(), "")}>{t("inputNewPreset")}</Button>
          ) : availableToAdd.length === 0 ? (
            <p className="text-[11px] text-secondary">{t("teamEmptyExtraPresets")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {availableToAdd.map(preset => {
                const pillTitle = !preset.available
                  ? `${preset.name}${preset.unavailableReason ? ` · ${preset.unavailableReason}` : ""}`
                  : `${preset.name}${preset.description ? ` · ${preset.description}` : ""}`;
                return (
                  <Button
                    key={preset.id}
                    size="xs"
                    variant="outline"
                    disabled={saving || !preset.available}
                    title={pillTitle}
                    onClick={() => addMember(preset.id)}
                    className="max-w-full"
                  >
                    <Plus className="size-3 shrink-0" aria-hidden="true" />
                    <span data-i18n-preserve className="max-w-44 truncate">{preset.name}</span>
                  </Button>
                );
              })}
            </div>
          )}
        </section>

        <p className="text-[11px] text-muted">{t("crewEditorSaveNote")}</p>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" && editingCrewId && onDeleteCrew && (
            <Button
              id="crew-delete-btn"
              size="sm"
              variant="danger"
              disabled={saving}
              onClick={() => setDeleteConfirmation(true)}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {t("crewEditorDeleteButton")}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
            {t("teamModalCancel")}
          </Button>
          <Button
            id="crew-editor-submit-btn"
            size="sm"
            variant="ink"
            disabled={!canSubmit}
            onClick={() => void submitSave()}
          >
            {mode === "edit" ? t("crewEditorSaveButton") : t("crewSaveAsSubmit")}
          </Button>
        </div>
      </footer>
    </div>
  );
}
