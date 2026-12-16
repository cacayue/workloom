import { Input } from "@base-ui/react/input";
import {
  saveAgentPresetBodySchema,
  type AgentPreset,
  type AgentPresetSummary,
  type PresetRepairPath,
  type PresetSkillRef,
  type Project,
  type SaveAgentPresetBody,
  type ServerProvider,
} from "@workloom/contracts";
import { AlertTriangle, Plus, SlidersHorizontal, Sparkles, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { Select, type SelectOption } from "@/components/ui/select";
import type { ComposerFileCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";
import { cn } from "@/lib/cn";

export interface ExecutionPresetEditorProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly providers: readonly ServerProvider[];
  readonly projects: readonly Project[];
  readonly activeProjectId: string | null;
  readonly availableSkills: readonly ComposerSkillCandidate[];
  readonly availableFiles: readonly ComposerFileCandidate[];
  readonly initialPresetId?: string | undefined;
  readonly initialCreate?: boolean | undefined;
  readonly repairContext?: PresetRepairPath | undefined;
  readonly pending?: boolean | undefined;
  readonly errorMessage?: string | undefined;
  readonly onSavePreset: (body: SaveAgentPresetBody) => Promise<AgentPreset | void> | void;
  readonly onDeletePreset: (presetId: string) => Promise<void> | void;
  readonly onApplyToMainThread?: ((preset: AgentPreset) => void) | undefined;
}

interface PresetDraft {
  readonly id?: string | undefined;
  readonly name: string;
  readonly description: string;
  readonly projectId: string | null;
  readonly instanceId: string;
  readonly model: string;
  readonly effort: string;
  readonly skills: readonly PresetSkillRef[];
  readonly prompt: string;
  readonly refs: readonly string[];
}

function buildDraftFromPreset(
  preset: AgentPreset | undefined,
  providers: readonly ServerProvider[],
  activeProjectId: string | null,
): PresetDraft {
  const readyProvider = providers.find(p => p.status === "ready" && p.models.length > 0) ?? providers[0];
  const fallbackInstanceId = readyProvider?.instanceId ?? "";
  const fallbackModel = readyProvider?.models[0]?.slug ?? "";
  if (!preset) {
    return {
      name: "",
      description: "",
      projectId: activeProjectId,
      instanceId: fallbackInstanceId,
      model: fallbackModel,
      effort: "__default__",
      skills: [],
      prompt: "",
      refs: [],
    };
  }
  const effortOpt = preset.selection.options?.find(o => o.id === "reasoningEffort");
  return {
    id: preset.id,
    name: preset.name,
    description: preset.description,
    projectId: preset.projectId ?? null,
    instanceId: preset.selection.instanceId,
    model: preset.selection.model,
    effort: typeof effortOpt?.value === "string" ? effortOpt.value : "__default__",
    skills: preset.skills ?? [],
    prompt: preset.prompt ?? "",
    refs: preset.refs ?? [],
  };
}

export function ExecutionPresetEditorDialog(props: ExecutionPresetEditorProps) {
  const { t } = useTranslation("workbench");
  const sessionKey = `${props.open ? "1" : "0"}:${props.initialPresetId ?? ""}:${props.initialCreate ? "create" : "edit"}`;
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      size="lg"
      title={t("presetModalTitle")}
      description={t("presetModalDesc")}
      closeLabel={t("closePanel")}
    >
      <PresetEditorBody key={sessionKey} {...props} />
    </Dialog>
  );
}

function PresetEditorBody({
  presets,
  presetSummaries,
  providers,
  projects,
  activeProjectId,
  availableSkills,
  availableFiles,
  initialPresetId,
  initialCreate = false,
  repairContext,
  pending = false,
  errorMessage,
  onSavePreset,
  onDeletePreset,
  onApplyToMainThread,
  onOpenChange,
}: ExecutionPresetEditorProps) {
  const { t } = useTranslation("workbench");
  const initialTarget = initialCreate ? undefined : presets.find(item => item.id === initialPresetId) ?? presets[0];
  const [selectedId, setSelectedId] = useState<string | null>(initialCreate ? null : initialTarget?.id ?? null);
  const [draft, setDraft] = useState<PresetDraft>(() => buildDraftFromPreset(initialTarget, providers, activeProjectId));
  const [newRefInput, setNewRefInput] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [localError, setLocalError] = useState<string | undefined>();

  function selectPreset(preset: AgentPreset) {
    setSelectedId(preset.id);
    setDraft(buildDraftFromPreset(preset, providers, activeProjectId));
    setConfirmDelete(false);
    setLocalError(undefined);
  }

  function startCreate() {
    setSelectedId(null);
    setDraft(buildDraftFromPreset(undefined, providers, activeProjectId));
    setConfirmDelete(false);
    setLocalError(undefined);
  }

  const activeProvider = providers.find(item => item.instanceId === draft.instanceId);
  const activeModels = activeProvider?.models ?? [];
  const activeModelObj = activeModels.find(item => item.slug === draft.model);
  const reasoningDesc = activeModelObj?.capabilities?.optionDescriptors?.find(
    opt => opt.type === "select" && opt.role === "reasoning",
  );
  const selectedSummary = selectedId ? presetSummaries.find(s => s.id === selectedId) : undefined;
  const activeProject = projects.find(p => p.id === activeProjectId);

  const instanceOptions: SelectOption[] = providers.map(provider => ({
    value: provider.instanceId,
    label: provider.displayName ?? provider.instanceId,
    description: provider.status === "ready" ? provider.driver : `${provider.driver} · ${t("executionMentionUnavailable")}`,
    icon: <ProviderGlyph driver={provider.driver} className="size-3.5" aria-hidden="true" />,
    preserveI18n: true,
  }));
  if (draft.instanceId && !providers.some(p => p.instanceId === draft.instanceId)) {
    instanceOptions.unshift({
      value: draft.instanceId,
      label: `${draft.instanceId} (${t("executionMentionUnavailable")})`,
      preserveI18n: true,
    });
  }

  const modelOptions: SelectOption[] = activeModels.map(model => ({
    value: model.slug,
    label: model.shortName ?? model.name,
    description: model.slug,
    preserveI18n: true,
  }));
  if (draft.model && !activeModels.some(m => m.slug === draft.model)) {
    modelOptions.unshift({
      value: draft.model,
      label: `${draft.model} (${t("executionMentionUnavailable")})`,
      preserveI18n: true,
    });
  }

  const effortOptions: SelectOption[] = [
    { value: "__default__", label: t("presetFieldEffortDefault") },
    ...(reasoningDesc?.type === "select"
      ? reasoningDesc.options.map(choice => ({ value: choice.id, label: choice.label, preserveI18n: true }))
      : []),
  ];

  const scopeOptions: SelectOption[] = [
    { value: "__global__", label: t("presetScopeGlobal") },
    ...(activeProject
      ? [{ value: activeProject.id, label: t("presetScopeProject", { project: activeProject.name }) }]
      : []),
  ];

  function toggleSkill(skill: ComposerSkillCandidate) {
    setDraft(prev => {
      const exists = prev.skills.some(item => item.name === skill.name);
      return {
        ...prev,
        skills: exists
          ? prev.skills.filter(item => item.name !== skill.name)
          : [...prev.skills, { name: skill.name, scope: skill.scope, ...(skill.path && { path: skill.path }) }],
      };
    });
  }

  function addRef(path: string) {
    const trimmed = path.trim();
    if (!trimmed) return;
    setDraft(prev => (prev.refs.includes(trimmed) ? prev : { ...prev, refs: [...prev.refs, trimmed] }));
    setNewRefInput("");
  }

  async function handleSave() {
    setLocalError(undefined);
    const options: SaveAgentPresetBody["selection"]["options"] =
      draft.effort !== "__default__" ? [{ id: "reasoningEffort", value: draft.effort }] : undefined;
    const candidate: SaveAgentPresetBody = {
      ...(draft.id ? { id: draft.id } : {}),
      name: draft.name.trim(),
      description: draft.description.trim(),
      selection: {
        instanceId: draft.instanceId,
        model: draft.model,
        ...(options ? { options } : {}),
      },
      ...(draft.skills.length > 0 ? { skills: [...draft.skills] } : {}),
      ...(draft.prompt.trim() ? { prompt: draft.prompt.trim() } : {}),
      ...(draft.refs.length > 0 ? { refs: [...draft.refs] } : {}),
      projectId: draft.projectId,
    };
    const parsed = saveAgentPresetBodySchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalError(parsed.error.issues[0]?.message ?? t("presetFieldName"));
      return;
    }
    const saved = await onSavePreset(parsed.data);
    if (saved) {
      setSelectedId(saved.id);
      setDraft(buildDraftFromPreset(saved, providers, activeProjectId));
    }
  }

  const editingPreset = selectedId ? presets.find(p => p.id === selectedId) : undefined;
  const repairText = repairContext?.reason ?? selectedSummary?.unavailableReason;

  return (
    <div className="grid min-h-0 gap-4 sm:grid-cols-[210px_minmax(0,1fr)]">
      <aside className="flex min-w-0 flex-col gap-2 rounded-lg border border-hairline bg-canvas p-2">
        <Button size="sm" variant="outline" className="w-full justify-start" onClick={startCreate}>
          <Plus className="size-3.5" aria-hidden="true" />
          {t("presetCreateButton")}
        </Button>
        <div className="max-h-52 space-y-1 overflow-y-auto sm:max-h-[420px]">
          {presets.length === 0 ? (
            <p className="px-2 py-3 text-xs text-secondary">{t("presetEmptyList")}</p>
          ) : (
            presets.map(preset => {
              const summary = presetSummaries.find(s => s.id === preset.id);
              const active = selectedId === preset.id;
              const unavailable = summary ? !summary.available : false;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  title={`${preset.name} · ${preset.selection.model}`}
                  onClick={() => selectPreset(preset)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-left text-xs motion-interactive",
                    active ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary",
                  )}
                >
                  <StatusDot tone={unavailable ? "amber" : "sage"} />
                  <span className="min-w-0 flex-1">
                    <span data-i18n-preserve className="block truncate font-medium text-primary">
                      {preset.name}
                    </span>
                    <span data-i18n-preserve className="block truncate font-mono-code text-[11px] text-muted">
                      {preset.selection.model}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </aside>

      <div className="min-w-0 space-y-3 overflow-y-auto pr-0.5 sm:max-h-[66vh]">
        {repairText && (
          <Banner tone="amber" role="alert">
            <div className="flex items-start gap-2 text-xs">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("presetRepairBanner", { reason: repairText })}</span>
            </div>
          </Banner>
        )}
        {(localError || errorMessage) && (
          <Banner tone="danger" role="alert">
            <span className="text-xs">{localError ?? errorMessage}</span>
          </Banner>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            label={t("presetFieldName")}
            placeholder={t("presetFieldNamePlaceholder")}
            value={draft.name}
            onValueChange={value => setDraft(prev => ({ ...prev, name: value }))}
          />
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetFieldScope")}
            <Select
              aria-label={t("presetFieldScope")}
              value={draft.projectId ?? "__global__"}
              onValueChange={val => setDraft(prev => ({ ...prev, projectId: val === "__global__" ? null : val }))}
              options={scopeOptions}
            />
          </label>
        </div>

        <FormField
          label={t("presetFieldDesc")}
          placeholder={t("presetFieldDescPlaceholder")}
          value={draft.description}
          onValueChange={value => setDraft(prev => ({ ...prev, description: value }))}
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetFieldInstance")}
            <Select
              aria-label={t("presetFieldInstance")}
              value={draft.instanceId}
              onValueChange={nextId => {
                const prov = providers.find(p => p.instanceId === nextId);
                setDraft(prev => ({
                  ...prev,
                  instanceId: nextId,
                  model: prov?.models[0]?.slug ?? prev.model,
                  effort: "__default__",
                }));
              }}
              options={instanceOptions}
            />
          </label>
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetFieldModel")}
            <Select
              aria-label={t("presetFieldModel")}
              value={draft.model}
              onValueChange={nextModel => setDraft(prev => ({ ...prev, model: nextModel }))}
              options={modelOptions}
            />
          </label>
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetFieldEffort")}
            <Select
              aria-label={t("presetFieldEffort")}
              value={draft.effort}
              onValueChange={nextEffort => setDraft(prev => ({ ...prev, effort: nextEffort }))}
              options={effortOptions}
            />
          </label>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-secondary">{t("presetFieldSkills")}</span>
          <div className="flex flex-wrap gap-1.5">
            {availableSkills.map(skill => {
              const checked = draft.skills.some(item => item.name === skill.name);
              return (
                <Button
                  key={skill.name}
                  size="xs"
                  variant={checked ? "secondary" : "outline"}
                  aria-pressed={checked}
                  onClick={() => toggleSkill(skill)}
                >
                  <Sparkles className="size-3" aria-hidden="true" />
                  <span data-i18n-preserve className="font-mono-code">${skill.name}</span>
                </Button>
              );
            })}
            {draft.skills
              .filter(ref => !availableSkills.some(s => s.name === ref.name))
              .map(missing => (
                <Badge key={missing.name} tone="amber">
                  <span className="inline-flex items-center gap-1 py-0.5 font-mono-code">
                    ${missing.name} · {t("executionMentionMissing")}
                    <button
                      type="button"
                      aria-label={t("executionMentionRemove", { label: missing.name })}
                      onClick={() =>
                        setDraft(prev => ({ ...prev, skills: prev.skills.filter(s => s.name !== missing.name) }))
                      }
                      className="cursor-pointer hover:text-primary"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                </Badge>
              ))}
          </div>
        </div>

        <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
          {t("presetFieldPrompt")}
          <textarea
            rows={2}
            placeholder={t("presetFieldPromptPlaceholder")}
            value={draft.prompt}
            onChange={event => setDraft(prev => ({ ...prev, prompt: event.target.value }))}
            className="w-full min-w-0 rounded-md border border-hairline bg-canvas px-2.5 py-2 text-xs text-primary placeholder:text-muted focus:border-strong"
          />
        </label>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-secondary">{t("presetFieldRefs")}</span>
          <div className="flex flex-wrap gap-1.5">
            {draft.refs.map(ref => (
              <Badge key={ref} tone="neutral">
                <span className="inline-flex max-w-[260px] items-center gap-1 py-0.5 font-mono-code" title={ref}>
                  <span className="truncate">{ref}</span>
                  <button
                    type="button"
                    aria-label={t("executionMentionRemove", { label: ref })}
                    onClick={() => setDraft(prev => ({ ...prev, refs: prev.refs.filter(item => item !== ref) }))}
                    className="shrink-0 cursor-pointer hover:text-primary"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              aria-label={t("presetFieldRefs")}
              placeholder={t("presetFieldRefPlaceholder")}
              value={newRefInput}
              onValueChange={setNewRefInput}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addRef(newRefInput);
                }
              }}
              className="h-8 min-w-40 flex-1 rounded-md border border-hairline bg-canvas px-2.5 font-mono-code text-xs text-primary placeholder:text-muted focus:border-strong"
            />
            <Button size="sm" variant="outline" disabled={!newRefInput.trim()} onClick={() => addRef(newRefInput)}>
              {t("presetAddRef")}
            </Button>
          </div>
          {availableFiles.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {availableFiles
                .filter(file => !draft.refs.includes(file.path))
                .slice(0, 4)
                .map(file => (
                  <Button key={file.path} size="xs" variant="ghost" className="max-w-full" title={file.path} onClick={() => addRef(file.path)}>
                    + <span className="min-w-0 truncate font-mono-code">{file.path}</span>
                  </Button>
                ))}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {editingPreset &&
              (confirmDelete ? (
                <>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={pending}
                    onClick={async () => {
                      await onDeletePreset(editingPreset.id);
                      setConfirmDelete(false);
                      startCreate();
                    }}
                  >
                    {t("presetDeleteConfirm")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    {t("presetDeleteCancel")}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="danger" disabled={pending} onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  {t("presetDeleteButton")}
                </Button>
              ))}
            <span className="text-[11px] text-muted">{t("presetSaveNote")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editingPreset && onApplyToMainThread && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  onApplyToMainThread(editingPreset);
                  onOpenChange(false);
                }}
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                {t("presetApplyMainButton")}
              </Button>
            )}
            <Button size="sm" variant="ink" disabled={pending || !draft.name.trim()} onClick={() => void handleSave()}>
              {editingPreset ? t("presetSaveButton") : t("presetSaveCreateButton")}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
