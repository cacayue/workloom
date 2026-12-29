import type { MessageSource } from "./message-sources";
import { useConfigurationAssistant, type Configure } from "./live-configuration-assistant";
import type {
  AgentPreset,
  AgentPresetSummary,
  Crew,
  CrewDetail,
  CrewSummary,
  ModelSelection,
  PresetRepairPath,
  Project,
  SaveAgentPresetBody,
  SaveCrewBody,
  ServerProvider,
} from "@workloom/contracts";
import { ArrowLeft, Layers, Users, X } from "lucide-react";
import { useRef, useState } from "react";
import { ConfigurationExit, createExitRegistry, useExitPart } from "./configuration-exit";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ComposerFileCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";
import type { CrewMixSelection } from "@/features/thread/draft-store";
import { CrewEditorView, type CrewEditorDraftSnapshot } from "./crew-editor-view";
import { CrewModalView } from "./crew-modal";
import { PresetEditorView, PresetListView } from "./execution-preset-editor";

export type TeamModalTab = "presets" | "crew";
export type TeamModalSubview = "list" | "preset-editor" | "crew-save-as" | "crew-editor";

export interface ExecutionTeamDialogProps {
  readonly sourceThreads?: readonly MessageSource[] | undefined;
  readonly configure?: Configure | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initialTab?: TeamModalTab | undefined;
  readonly initialSubview?: TeamModalSubview | undefined;
  readonly initialCrewAdjusting?: boolean | undefined;
  readonly initialMoreMenuPresetId?: string | undefined;
  readonly initialMoreMenuCrewId?: string | undefined;
  readonly initialPresetId?: string | undefined;
  readonly initialCrewId?: string | undefined;
  readonly initialCrewConfirmDelete?: boolean | undefined;
  readonly initialCreate?: boolean | undefined;
  readonly referencedCrewIds?: readonly string[] | undefined;
  readonly repairContext?: PresetRepairPath | undefined;
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly crews: readonly CrewSummary[];
  readonly crewDetails: Readonly<Record<string, CrewDetail>>;
  readonly onLoadCrew?: ((crewId: string) => Promise<CrewDetail | undefined>) | undefined;
  readonly catalogConfirmed?: boolean | undefined;
  readonly catalogStatus?: "ready" | "loading" | "error" | undefined;
  readonly catalogError?: string | undefined;
  readonly onRetryCatalog?: (() => void) | undefined;
  readonly providers: readonly ServerProvider[];
  readonly projects: readonly Project[];
  readonly activeProjectId: string | null;
  readonly activeMainPresetId: string | null;
  readonly currentSelection?: ModelSelection | undefined;
  readonly skillCwd?: string | undefined;
  readonly availableSkills: readonly ComposerSkillCandidate[];
  readonly availableFiles: readonly ComposerFileCandidate[];
  readonly searchFiles?: ((query: string | null) => void) | undefined;
  readonly initialTeam?: CrewDetail | undefined;
  readonly crewMix: CrewMixSelection;
  readonly onCrewMixChange: (next: CrewMixSelection) => void;
  readonly onSavePreset: (body: SaveAgentPresetBody) => Promise<AgentPreset | void>;
  readonly onDeletePreset: (presetId: string) => Promise<void>;
  readonly onSaveCrew: (body: SaveCrewBody) => Promise<Crew>;
  readonly onDeleteCrew?: ((crewId: string) => Promise<void>) | undefined;
  readonly onApplyToMainThread?: ((presetId: string | null) => void) | undefined;
  readonly onApplyToMessage: (
    payload:
      | { kind: "crew"; crew: CrewSummary }
      | { kind: "presets"; presets: readonly AgentPresetSummary[] },
    meta?: { readonly fromCrew?: boolean; readonly previousMix?: CrewMixSelection },
  ) => void;
}

export function ExecutionTeamDialog(props: ExecutionTeamDialogProps) {
  const { t } = useTranslation("workbench");
  const sessionKey = [
    props.open ? "1" : "0",
    props.activeProjectId ?? "",
    props.initialTab ?? "presets",
    props.initialSubview ?? "list",
    props.initialCrewAdjusting ? "adj" : "lite",
    props.initialPresetId ?? "",
    props.initialCrewId ?? "",
    props.initialCrewConfirmDelete ? "del" : "",
    props.initialCreate ? "create" : "edit",
    props.repairContext?.presetId ?? "",
  ].join(":");

  const [registry] = useState(createExitRegistry);
  return (
    <Dialog
      open={props.open}
      onOpenChange={open => {
        if (!open && registry.parts.back) registry.parts.back();
        else props.onOpenChange(open);
      }}
      size={props.configure ? "adaptive" : "md"}
      chrome="centered"
      title={t("teamModalTitle")}
      description={t("teamModalDesc")}
      closeLabel={t("closePanel")}
    >
      <ConfigurationExit.Provider value={registry}>
        <ExecutionTeamDialogBody key={sessionKey} {...props} registry={registry} />
      </ConfigurationExit.Provider>
    </Dialog>
  );
}

function ExecutionTeamDialogBody({
  registry,
  sourceThreads,
  configure,
  onOpenChange,
  initialTab = "presets",
  initialSubview = "list",
  initialCrewAdjusting = false,
  initialMoreMenuPresetId,
  initialMoreMenuCrewId,
  initialPresetId,
  initialCrewId,
  initialCrewConfirmDelete = false,
  initialCreate = false,
  referencedCrewIds = [],
  repairContext,
  presets,
  presetSummaries,
  crews,
  crewDetails,
  onLoadCrew,
  catalogStatus = "ready",
  catalogConfirmed = catalogStatus === "ready",
  catalogError,
  onRetryCatalog,
  providers,
  projects,
  activeProjectId,
  activeMainPresetId,
  currentSelection,
  skillCwd,
  availableSkills,
  availableFiles,
  searchFiles,
  crewMix,
  initialTeam,
  onCrewMixChange,
  onSavePreset,
  onDeletePreset,
  onSaveCrew,
  onDeleteCrew,
  onApplyToMainThread,
  onApplyToMessage,
}: ExecutionTeamDialogProps & { registry: ReturnType<typeof createExitRegistry> }) {
  const { t } = useTranslation("workbench");
  const [tab, setTab] = useState<TeamModalTab>(initialTab);
  const [subview, setSubview] = useState<TeamModalSubview>(initialSubview);
  const [returnTab, setReturnTab] = useState<TeamModalTab>(initialTab);
  const [returnSubview, setReturnSubview] = useState<TeamModalSubview>("list");
  const [editorTarget, setEditorTarget] = useState<{
    presetId?: string | undefined;
    create?: boolean | undefined;
    duplicateFromId?: string | undefined;
    repair?: PresetRepairPath | undefined;
  }>({
    presetId: initialPresetId,
    create: initialCreate,
    repair: repairContext,
  });
  const [crewEditorTarget, setCrewEditorTarget] = useState<{
    mode: "create" | "edit";
    crewId?: string | undefined;
    confirmDelete?: boolean | undefined;
    deleteOrigin?: "list" | "editor" | undefined;
  }>({
    mode: initialSubview === "crew-editor" && !initialCrewId ? "create" : "edit",
    crewId: initialCrewId,
    confirmDelete: initialCrewConfirmDelete,
    deleteOrigin: initialCrewConfirmDelete ? "list" : "editor",
  });
  const [savedCrewDraft, setSavedCrewDraft] = useState<CrewEditorDraftSnapshot | undefined>();
  const [localMix, setLocalMix] = useState<CrewMixSelection>(() =>
    !crewMix.selectedPresetIds.length && initialTeam && initialTeam.members.every(member => member.status === "available")
      ? { baseCrewId: initialTeam.id, selectedPresetIds: initialTeam.presetIds }
      : crewMix);
  const [focusReturnHint, setFocusReturnHint] = useState<"none" | "crew-save-as" | "crew-first">("none");

  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const picked = pickedIds.flatMap(id => presetSummaries.filter(item => item.id === id && item.available));
  const [saveFromPicker, setSaveFromPicker] = useState(false);

  function openCreateCrew() {
    setReturnTab("crew");
    setReturnSubview("list");
    setTab("crew");
    setSavedCrewDraft(undefined);
    setCrewEditorTarget({ mode: "create", confirmDelete: false, deleteOrigin: "editor" });
    setSubview("crew-editor");
    setFocusReturnHint("none");
  }

  function openEditCrew(crewId: string, confirmDelete = false) {
    setReturnTab("crew");
    setReturnSubview("list");
    setTab("crew");
    setSavedCrewDraft(undefined);
    setCrewEditorTarget({
      mode: "edit",
      crewId,
      confirmDelete,
      deleteOrigin: confirmDelete ? "list" : "editor",
    });
    setSubview("crew-editor");
    setFocusReturnHint("none");
  }

  function openCreatePresetFromCrewEditor(draft: CrewEditorDraftSnapshot, missingId: string) {
    setSavedCrewDraft(draft);
    setReturnTab("crew");
    setReturnSubview(subview);
    setTab("presets");
    setEditorTarget({
      create: true,
      repair: missingId ? {
        kind: "open_settings_presets",
        presetId: missingId,
        ...(draft.crewId ? { crewId: draft.crewId } : {}),
        reason: t("crewMissingPresetLabel", { id: missingId }),
      } : undefined,
    });
    setSubview("preset-editor");
    setFocusReturnHint("none");
  }

  function openCreatePreset() {
    setReturnTab("presets");
    setTab("presets");
    setEditorTarget({ create: true });
    setSubview("preset-editor");
    setFocusReturnHint("none");
  }

  function openEditPreset(presetId: string) {
    setReturnTab("presets");
    setTab("presets");
    setEditorTarget({ presetId, create: false });
    setSubview("preset-editor");
    setFocusReturnHint("none");
  }

  function openDuplicatePreset(presetId: string) {
    setReturnTab("presets");
    setTab("presets");
    setEditorTarget({ create: true, duplicateFromId: presetId });
    setSubview("preset-editor");
    setFocusReturnHint("none");
  }

  function openRepairPreset(repair?: PresetRepairPath, sourceTab: TeamModalTab = "crew") {
    const exists = repair?.presetId ? presets.some(p => p.id === repair.presetId) : false;
    setReturnTab(sourceTab);
    setTab("presets");
    setEditorTarget({
      presetId: exists ? repair?.presetId : undefined,
      create: !exists,
      repair,
    });
    setSubview("preset-editor");
    setFocusReturnHint("none");
  }

  function handleBackFromSubview() {
    if (subview === "crew-save-as") {
      setSavedCrewDraft(undefined);
      setSubview("list");
      setTab(saveFromPicker ? "presets" : "crew");
      setFocusReturnHint("crew-save-as");
      return;
    }
    if (subview === "crew-editor") {
      if (crewEditorTarget.confirmDelete && crewEditorTarget.deleteOrigin === "editor") {
        setCrewEditorTarget(prev => ({ ...prev, confirmDelete: false }));
        return;
      }
      setSavedCrewDraft(undefined);
      setSubview("list");
      setTab("crew");
      setFocusReturnHint("crew-first");
      return;
    }
    if (returnSubview === "crew-editor" || returnSubview === "crew-save-as") {
      setReturnSubview("list");
      setTab("crew");
      setSubview(returnSubview);
      return;
    }
    setSubview("list");
    setTab(returnTab);
    setFocusReturnHint(returnTab === "crew" ? "crew-first" : "none");
  }

  const subviewTitle =
    subview === "crew-save-as"
      ? t("teamSaveAsTitle")
      : subview === "crew-editor"
        ? crewEditorTarget.confirmDelete
          ? t("teamCrewDeleteTitle")
          : crewEditorTarget.mode === "create"
            ? t("teamCrewCreateTitle")
            : t("teamCrewEditTitle")
        : editorTarget.repair
          ? t("teamEditorRepairTitle")
          : editorTarget.create
            ? t("presetCreateButton")
            : t("pickerEdit");

  const nested = subview === "preset-editor" && returnSubview !== "list";
  const [discard, setDiscard] = useState<{ name: string; reason: string }>();
  const resume = useRef<HTMLButtonElement>(null);
  const confirmingEnter = useRef(false);
  function leave(closeWindow = false) {
    const { form, assistant } = registry.parts;
    if (discard || form?.saving) return;
    if (subview === "list") return onOpenChange(false);
    if (subview === "crew-editor" && crewEditorTarget.confirmDelete) return handleBackFromSubview();
    if (!form?.dirty && !assistant?.dirty && !form?.unknown) {
      if (closeWindow && !nested) return onOpenChange(false);
      return handleBackFromSubview();
    }
    const reason = form?.unknown ? t("discardUnknown") : nested ? t("discardChild")
      : subview === "preset-editor" ? t("discardPreset") : t("discardCrew");
    setDiscard({ name: form?.name.trim() || subviewTitle, reason: assistant?.pending ? reason + t("discardPending") : reason });
  }
  useExitPart("back", () => leave(true));

  const { renderAssistant, completed } = useConfigurationAssistant({
    providers,
    configure, activeProjectId, presetSummaries, crews, availableSkills, currentSelection, skillCwd,
    sourceThreads: nested || subview === "crew-editor" || subview === "crew-save-as" ? sourceThreads : undefined,
    title: subviewTitle, exit: () => leave(), listing: subview === "list",
    nested,
    expanded: subview === "preset-editor" ? Boolean(editorTarget.create) : subview === "crew-save-as" || crewEditorTarget.mode === "create",
  });
  const assistantHeader = renderAssistant && subview !== "list" && !(subview === "crew-editor" && crewEditorTarget.confirmDelete);
  return (
    <div className="workspace-clear flex min-h-0 flex-1 flex-col bg-surface text-primary"
      onKeyDownCapture={event => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        // Focus returns before keyup. A held confirmation must not activate the restored control.
        if (!event.repeat) confirmingEnter.current = !!discard;
        else if (confirmingEnter.current || discard) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyUpCapture={event => { if (event.key === "Enter") confirmingEnter.current = false; }}>
      {discard && <Dialog open initialFocus={resume} onOpenChange={open => { if (!open) setDiscard(undefined); }}
        title={t("discardTitle", { name: discard.name })} description={discard.reason} closeLabel={t("closePanel")}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="danger"
            onClick={() => { setDiscard(undefined); handleBackFromSubview(); }}>{t("discardChanges")}</Button>
          <Button variant="ink" ref={resume} onClick={() => setDiscard(undefined)}>{t("continueEditing")}</Button>
        </div>
      </Dialog>}
      {!assistantHeader && <header className={subview !== "list" ? "shrink-0 border-b border-hairline px-4 py-2 [@media(max-height:420px)]:py-1" : "workspace-pane shrink-0 space-y-2.5 border-b border-hairline bg-surface px-5 py-3"}>
        <div className="flex items-center justify-between gap-2">
          {subview === "list" ? (
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base font-semibold text-primary">{t("teamModalTitle")}</h2>
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Button id="team-modal-back-btn" aria-label={t("teamModalBack")} title={t("teamModalBack")} size="iconSm" variant="ghost" onClick={() => leave()}>
                <ArrowLeft className="size-3.5" aria-hidden="true" />
              </Button>
              <h2 className="min-w-0 flex-1 truncate text-center text-sm font-semibold">{subviewTitle}</h2>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-2">
            <DialogClose render={<Button size="iconSm" variant="ghost" aria-label={t("closePanel")} />}>
              <X className="size-4" aria-hidden="true" />
            </DialogClose>
          </div>
        </div>

        {subview === "list" && (
          <div className="flex">
            <SegmentedControl<TeamModalTab>
              aria-label={t("teamModalTitle")}
              size="sm"
              fullWidth={false}
              layoutId="execution-team-tab-narrow"
              value={tab}
              onValueChange={next => {
                setTab(next);
                setFocusReturnHint("none");
              }}
              options={[
                { value: "presets", label: t("teamTabPresets"), icon: <Layers className="size-3.5" /> },
                { value: "crew", label: t("pickerSaved"), icon: <Users className="size-3.5" /> },
              ]}
            />
          </div>
        )}
      </header>}

      {subview === "list" && tab === "presets" && (
        <PresetListView
          picked={picked}
          onTogglePick={id => setPickedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])}
          onInsertPicked={() => {
            onApplyToMessage({ kind: "presets", presets: picked });
            onOpenChange(false);
          }}
          onSavePicked={() => {
            setSavedCrewDraft(undefined);
            setSaveFromPicker(true);
            setSubview("crew-save-as");
          }}
          presets={presets}
          presetSummaries={presetSummaries}
          providers={providers}
          projects={projects}
          activeMainPresetId={activeMainPresetId}
          catalogStatus={catalogStatus}
          catalogError={catalogError}
          onRetryCatalog={onRetryCatalog}
          onCreateNew={openCreatePreset}
          onEditPreset={openEditPreset}
          onDuplicatePreset={openDuplicatePreset}
          initialOpenMenuPresetId={initialMoreMenuPresetId}
          onInsertPresetMention={(preset, summary) => {
            onApplyToMessage({
              kind: "presets",
              presets: [
                summary ?? {
                  id: preset.id,
                  name: preset.name,
                  description: preset.description,
                  projectId: preset.projectId ?? null,
                  available: true,
                },
              ],
            });
            onOpenChange(false);
          }}
          onApplyToMainThread={
            onApplyToMainThread
              ? presetId => {
                  onApplyToMainThread(presetId);
                  onOpenChange(false);
                }
              : undefined
          }
        />
      )}

      {subview === "list" && tab === "crew" && (
        <CrewModalView
          crews={crews}
          crewDetails={crewDetails}
          onLoadCrew={onLoadCrew}
          presets={presetSummaries}
          projects={projects}
          catalogStatus={catalogStatus}
          catalogError={catalogError}
          onRetryCatalog={onRetryCatalog}
          value={localMix}
          hasCommittedSelection={crewMix.selectedPresetIds.length > 0}
          initialAdjusting={initialCrewAdjusting}
          initialOpenMenuCrewId={initialMoreMenuCrewId}
          onChange={setLocalMix}
          onOpenSaveAs={() => {
            setSavedCrewDraft(undefined);
            setSaveFromPicker(false);
            setSubview("crew-save-as");
            setFocusReturnHint("none");
          }}
          onCreateCrew={openCreateCrew}
          onEditCrew={crewId => openEditCrew(crewId, false)}
          onDeleteCrewRequest={onDeleteCrew ? crewId => openEditCrew(crewId, true) : undefined}
          onApplyToMessage={(payload, committedMix) => {
            const previousMix = crewMix;
            onCrewMixChange(committedMix);
            onApplyToMessage(payload, { fromCrew: true, previousMix });
            onOpenChange(false);
          }}
          onConfirmClear={() => {
            onCrewMixChange({ baseCrewId: null, selectedPresetIds: [] });
            onOpenChange(false);
          }}
          onRepairPreset={repair => openRepairPreset(repair, "crew")}
          onCancel={() => onOpenChange(false)}
          focusTarget={
            focusReturnHint === "crew-save-as"
              ? "save-as"
              : focusReturnHint === "crew-first"
                ? "first"
                : undefined
          }
        />
      )}

      {subview === "preset-editor" && (
        <PresetEditorView
          liveSkills={!!configure}
          {...(renderAssistant && { renderAssistant })}
          presets={presets}
          presetSummaries={presetSummaries}
          providers={providers}
          projects={projects}
          activeProjectId={activeProjectId}
          defaultSelection={currentSelection}
          skillCwd={skillCwd}
          availableSkills={availableSkills}
          availableFiles={availableFiles}
          searchFiles={searchFiles}
          initialPresetId={editorTarget.presetId}
          initialCreate={editorTarget.create}
          initialDuplicateFromId={editorTarget.duplicateFromId}
          repairContext={editorTarget.repair}
          onSavePreset={onSavePreset}
          onDeletePreset={onDeletePreset}
          onDeleted={handleBackFromSubview}
          nested={nested}
          onBack={() => leave()}
          onSaved={saved => {
            if (savedCrewDraft && returnSubview !== "list") {
              completed();
              const missing = editorTarget.repair?.presetId;
              const ids = savedCrewDraft.selectedIds;
              setSavedCrewDraft({
                ...savedCrewDraft,
                selectedIds: missing && ids.includes(missing)
                  ? ids.map(id => id === missing ? saved.id : id)
                  : [...ids, saved.id],
              });
            }
            handleBackFromSubview();
          }}
          autoFocusName={subview === "preset-editor"}
        />
      )}

      {(subview === "crew-save-as" || subview === "crew-editor") && (() => {
        const isEdit = subview === "crew-editor" && crewEditorTarget.mode === "edit";
        const editingCrew = isEdit && crewEditorTarget.crewId
          ? crews.find(c => c.id === crewEditorTarget.crewId)
          : undefined;
        const editingDetail = editingCrew ? crewDetails[editingCrew.id] : undefined;
        const isReferencedInDraft = Boolean(
          editingCrew && (crewMix.baseCrewId === editingCrew.id || referencedCrewIds.includes(editingCrew.id)),
        );
        return (
          <CrewEditorView
            {...(renderAssistant && { renderAssistant })}
            key={isEdit
              ? `edit:${editingCrew?.id ?? ""}:${savedCrewDraft ? "restored" : "fresh"}`
              : `${subview}:${savedCrewDraft ? "restored" : "fresh"}`}
            mode={isEdit ? "edit" : "create"}
            editingCrew={editingCrew}
            crewDetail={editingDetail}
            restoredDraft={savedCrewDraft}
            catalogConfirmed={catalogConfirmed}
            onRetryCatalog={onRetryCatalog}
            onLoadCrew={onLoadCrew}
            presets={presetSummaries}
            initialPresetIds={
              isEdit
                ? (editingDetail?.presetIds ?? [])
                : subview === "crew-save-as"
                  ? saveFromPicker ? picked.map(item => item.id) : localMix.selectedPresetIds
                  : []
            }
            projects={projects}
            activeProjectId={activeProjectId}
            confirmDelete={isEdit && Boolean(crewEditorTarget.confirmDelete)}
            deleteEntryOrigin={crewEditorTarget.deleteOrigin}
            isReferencedInDraft={isReferencedInDraft}
            onSaveCrew={onSaveCrew}
            onDeleteCrew={onDeleteCrew}
            onCreatePresetForMissing={openCreatePresetFromCrewEditor}
            onConfirmDeleteChange={confirming => {
              setCrewEditorTarget(prev => ({
                ...prev,
                confirmDelete: confirming,
                ...(confirming ? { deleteOrigin: prev.deleteOrigin ?? "editor" } : {}),
              }));
            }}
            onSaved={saved => {
              setSavedCrewDraft(undefined);
              const nextMix: CrewMixSelection = {
                baseCrewId: saved.id,
                selectedPresetIds: [...saved.presetIds],
              };
              if (subview === "crew-save-as" || localMix.baseCrewId === saved.id) {
                setLocalMix(nextMix);
              }
              if (crewMix.baseCrewId === saved.id && referencedCrewIds.includes(saved.id)) {
                onCrewMixChange(nextMix);
              }
              setSubview("list");
              setTab("crew");
              setFocusReturnHint("crew-first");
            }}
            onDeleted={deletedCrewId => {
              setSavedCrewDraft(undefined);
              if (localMix.baseCrewId === deletedCrewId) {
                setLocalMix({ baseCrewId: null, selectedPresetIds: [] });
              }
              setSubview("list");
              setTab("crew");
              setFocusReturnHint("crew-first");
            }}
            onCancel={() => leave()}
          />
        );
      })()}
    </div>
  );
}
