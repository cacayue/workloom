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
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ComposerFileCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";
import { CrewModalView, CrewSaveAsView, type CrewMixSelection } from "./crew-popover";
import { PresetEditorView, PresetListView } from "./execution-preset-editor";

export type TeamModalTab = "presets" | "crew";
export type TeamModalSubview = "list" | "preset-editor" | "crew-save-as";

export interface ExecutionTeamDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initialTab?: TeamModalTab | undefined;
  readonly initialSubview?: TeamModalSubview | undefined;
  readonly initialCrewAdjusting?: boolean | undefined;
  readonly initialMoreMenuPresetId?: string | undefined;
  readonly initialPresetId?: string | undefined;
  readonly initialCreate?: boolean | undefined;
  readonly repairContext?: PresetRepairPath | undefined;
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly crews: readonly CrewSummary[];
  readonly crewDetails: Readonly<Record<string, CrewDetail>>;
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
  readonly crewMix: CrewMixSelection;
  readonly onCrewMixChange: (next: CrewMixSelection) => void;
  readonly onSavePreset: (body: SaveAgentPresetBody) => Promise<AgentPreset | void>;
  readonly onDeletePreset: (presetId: string) => Promise<void>;
  readonly onSaveCrew: (body: SaveCrewBody) => Promise<Crew>;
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
    props.initialTab ?? "presets",
    props.initialSubview ?? "list",
    props.initialCrewAdjusting ? "adj" : "lite",
    props.initialPresetId ?? "",
    props.initialCreate ? "create" : "edit",
    props.repairContext?.presetId ?? "",
  ].join(":");

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      size="lg"
      chrome="centered"
      title={t("teamModalTitle")}
      description={t("teamModalDesc")}
      closeLabel={t("closePanel")}
    >
      <ExecutionTeamDialogBody key={sessionKey} {...props} />
    </Dialog>
  );
}

function ExecutionTeamDialogBody({
  onOpenChange,
  initialTab = "presets",
  initialSubview = "list",
  initialCrewAdjusting = false,
  initialMoreMenuPresetId,
  initialPresetId,
  initialCreate = false,
  repairContext,
  presets,
  presetSummaries,
  crews,
  crewDetails,
  catalogStatus = "ready",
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
  crewMix,
  onCrewMixChange,
  onSavePreset,
  onDeletePreset,
  onSaveCrew,
  onApplyToMainThread,
  onApplyToMessage,
}: ExecutionTeamDialogProps) {
  const { t } = useTranslation("workbench");
  const [tab, setTab] = useState<TeamModalTab>(initialTab);
  const [subview, setSubview] = useState<TeamModalSubview>(initialSubview);
  const [returnTab, setReturnTab] = useState<TeamModalTab>(initialTab);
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
  const [draftMix, setLocalMix] = useState<CrewMixSelection>(crewMix);
  const catalogIds = new Set(presetSummaries.map(preset => preset.id));
  const localMix = {
    baseCrewId: draftMix.baseCrewId,
    selectedPresetIds: draftMix.selectedPresetIds.filter(id => catalogIds.has(id)),
  };
  const [focusReturnHint, setFocusReturnHint] = useState<"none" | "crew-save-as" | "crew-first">("none");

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
      setSubview("list");
      setTab("crew");
      setFocusReturnHint("crew-save-as");
      return;
    }
    setSubview("list");
    setTab(returnTab);
    setFocusReturnHint(returnTab === "crew" ? "crew-first" : "none");
  }

  const subviewTitle =
    subview === "crew-save-as"
      ? t("teamSaveAsTitle")
      : editorTarget.repair
        ? t("teamEditorRepairTitle")
        : editorTarget.create
          ? t("teamEditorCreateTitle")
          : t("teamEditorEditTitle");

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface text-primary">
      <header className="shrink-0 space-y-2.5 border-b border-hairline bg-surface px-5 py-3">
        <div className="flex items-center justify-between gap-2">
          {subview === "list" ? (
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-semibold text-primary">{t("teamModalTitle")}</h2>
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Button id="team-modal-back-btn" size="xs" variant="ghost" onClick={handleBackFromSubview}>
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                {t("teamModalBack")}
              </Button>
              <h2 className="min-w-0 truncate text-sm font-semibold text-primary">{subviewTitle}</h2>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-2">
            {subview === "list" && (
              <div className="hidden sm:block">
                <SegmentedControl<TeamModalTab>
                  aria-label={t("teamModalTitle")}
                  size="sm"
                  layoutId="execution-team-tab"
                  value={tab}
                  onValueChange={next => {
                    setTab(next);
                    setFocusReturnHint("none");
                  }}
                  options={[
                    { value: "presets", label: t("teamTabPresets"), icon: <Layers className="size-3.5" /> },
                    { value: "crew", label: t("teamTabCrew"), icon: <Users className="size-3.5" /> },
                  ]}
                />
              </div>
            )}
            <DialogClose render={<Button size="iconSm" variant="ghost" aria-label={t("closePanel")} />}>
              <X className="size-4" aria-hidden="true" />
            </DialogClose>
          </div>
        </div>

        {subview === "list" && (
          <div className="sm:hidden">
            <SegmentedControl<TeamModalTab>
              aria-label={t("teamModalTitle")}
              size="sm"
              fullWidth
              layoutId="execution-team-tab-narrow"
              value={tab}
              onValueChange={next => {
                setTab(next);
                setFocusReturnHint("none");
              }}
              options={[
                { value: "presets", label: t("teamTabPresets"), icon: <Layers className="size-3.5" /> },
                { value: "crew", label: t("teamTabCrew"), icon: <Users className="size-3.5" /> },
              ]}
            />
          </div>
        )}
      </header>

      {subview === "list" && tab === "presets" && (
        <PresetListView
          presets={presets}
          presetSummaries={presetSummaries}
          providers={providers}
          projects={projects}
          activeProjectId={activeProjectId}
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
          onCancel={() => onOpenChange(false)}
        />
      )}

      {subview === "list" && tab === "crew" && (
        <CrewModalView
          crews={crews}
          crewDetails={crewDetails}
          presets={presetSummaries}
          catalogStatus={catalogStatus}
          catalogError={catalogError}
          onRetryCatalog={onRetryCatalog}
          value={localMix}
          hasCommittedSelection={crewMix.selectedPresetIds.length > 0}
          initialAdjusting={initialCrewAdjusting}
          onChange={setLocalMix}
          onOpenSaveAs={() => {
            setSubview("crew-save-as");
            setFocusReturnHint("none");
          }}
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
          presets={presets}
          presetSummaries={presetSummaries}
          providers={providers}
          projects={projects}
          activeProjectId={activeProjectId}
          defaultSelection={currentSelection}
          skillCwd={skillCwd}
          availableSkills={availableSkills}
          availableFiles={availableFiles}
          initialPresetId={editorTarget.presetId}
          initialCreate={editorTarget.create}
          initialDuplicateFromId={editorTarget.duplicateFromId}
          repairContext={editorTarget.repair}
          onSavePreset={onSavePreset}
          onDeletePreset={onDeletePreset}
          onBack={handleBackFromSubview}
          onSaved={() => handleBackFromSubview()}
          autoFocusName={subview === "preset-editor"}
        />
      )}

      {subview === "crew-save-as" && (
        <CrewSaveAsView
          presets={presetSummaries}
          selectedPresetIds={localMix.selectedPresetIds}
          activeProjectId={activeProjectId}
          onSaveCrew={onSaveCrew}
          onSaved={created => {
            const nextMix: CrewMixSelection = {
              baseCrewId: created.id,
              selectedPresetIds: [...created.presetIds],
            };
            setLocalMix(nextMix);
            onCrewMixChange(nextMix);
            setSubview("list");
            setTab("crew");
            setFocusReturnHint("crew-first");
          }}
          onCancel={handleBackFromSubview}
        />
      )}
    </div>
  );
}
