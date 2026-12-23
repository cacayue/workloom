import { ProviderSetup } from "@/features/thread/project-input";
import { findReasoningDescriptor } from "@/features/thread/composer-options";
import { optionEffort, presetSkillRef, sameSkill } from "./preset-selection";
import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import {
  isReasoningOptionId,
  saveAgentPresetBodySchema,
  type ProviderOptionSelections,
  type AgentPreset,
  type AgentPresetSummary,
  type ModelSelection,
  type PresetRepairPath,
  type PresetSkillRef,
  type Project,
  type SaveAgentPresetBody,
  type ServerProvider,
} from "@workloom/contracts";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Copy,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { Select, type SelectOption } from "@/components/ui/select";
import type { ComposerFileCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";
import { cn } from "@/lib/cn";

export interface PresetListViewProps {
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly providers: readonly ServerProvider[];
  readonly projects: readonly Project[];
  readonly activeMainPresetId: string | null;
  readonly catalogStatus?: "ready" | "loading" | "error" | undefined;
  readonly catalogError?: string | undefined;
  readonly onRetryCatalog?: (() => void) | undefined;
  readonly onCreateNew: () => void;
  readonly onEditPreset: (presetId: string) => void;
  readonly onDuplicatePreset: (presetId: string) => void;
  readonly onInsertPresetMention: (preset: AgentPreset, summary?: AgentPresetSummary) => void;
  readonly onApplyToMainThread?: ((presetId: string | null) => void) | undefined;
  readonly initialOpenMenuPresetId?: string | undefined;
  readonly onCancel: () => void;
}

const menuItemClass =
  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-primary outline-none data-highlighted:bg-hover data-disabled:cursor-not-allowed data-disabled:opacity-45";

export function PresetListView({
  presets,
  presetSummaries,
  providers,
  projects,
  activeMainPresetId,
  catalogStatus = "ready",
  catalogError,
  onRetryCatalog,
  onCreateNew,
  onEditPreset,
  onDuplicatePreset,
  onInsertPresetMention,
  onApplyToMainThread,
  initialOpenMenuPresetId,
  onCancel,
}: PresetListViewProps) {
  const { t } = useTranslation("workbench");
  const [query, setQuery] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(initialOpenMenuPresetId ?? null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialOpenMenuPresetId) return;
    const id = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [initialOpenMenuPresetId]);

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(preset =>
      preset.name.toLowerCase().includes(q)
      || preset.description.toLowerCase().includes(q)
      || preset.selection.model.toLowerCase().includes(q),
    );
  }, [presets, query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input
              ref={searchRef}
              id="preset-search-input"
              aria-label={t("teamSearchPresetsPlaceholder")}
              placeholder={t("teamSearchPresetsPlaceholder")}
              value={query}
              onValueChange={setQuery}
              className="h-8 w-full rounded-md border border-hairline bg-canvas pr-3 pl-8 text-xs text-primary placeholder:text-muted focus:border-strong"
            />
          </div>
          <Button id="team-new-preset-btn" size="sm" variant="ink" className="shrink-0" onClick={onCreateNew}>
            <Plus className="size-3.5" aria-hidden="true" />
            {t("presetCreateButton")}
          </Button>
        </div>

        {catalogStatus === "loading" && (
          <output className="flex items-center gap-2 rounded-md border border-hairline bg-canvas px-3 py-3 text-xs text-secondary">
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

        {catalogStatus === "ready" && presets.length === 0 && (
          <div className="rounded-lg border border-hairline bg-canvas px-4 py-6 text-center text-xs text-secondary">
            {t("presetEmptyList")}
          </div>
        )}

        {catalogStatus === "ready" && presets.length > 0 && filteredPresets.length === 0 && (
          <div className="rounded-lg border border-hairline bg-canvas px-4 py-5 text-center text-xs text-secondary">
            {t("teamSearchNoMatch")}
          </div>
        )}

        {catalogStatus === "ready" && filteredPresets.length > 0 && (
          <ul className="space-y-1.5">
            {filteredPresets.map(preset => {
              const summary = presetSummaries.find(item => item.id === preset.id);
              const provider = providers.find(item => item.instanceId === preset.selection.instanceId);
              const effort = optionEffort(preset.selection, providers);
              const available = summary?.available ?? true;
              const isMainActive = activeMainPresetId === preset.id;
              const scopeProject = preset.projectId ? projects.find(p => p.id === preset.projectId)?.name : null;
              const unavailableReason = summary?.unavailableReason === "preset_forbidden"
                ? t("executionMentionForbidden")
                : summary?.unavailableReason;

              return (
                <li
                  key={preset.id}
                  className={cn(
                    "rounded-lg border bg-canvas px-3 py-2.5 transition-colors",
                    isMainActive ? "border-strong bg-active/40" : "border-hairline",
                  )}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                          <StatusDot tone={!available ? "amber" : "sage"} />
                          <span data-i18n-preserve className="min-w-0 truncate text-[13px] font-medium text-primary" title={preset.name}>
                            {preset.name}
                          </span>
                        </span>
                        <Badge tone="neutral">
                          <span className="inline-flex items-center gap-1 font-mono-code">
                            <ProviderGlyph driver={provider?.driver} className="size-3 shrink-0" aria-hidden="true" />
                            <span>{preset.selection.model}</span>
                            {typeof effort === "string" && <span>· {effort}</span>}
                          </span>
                        </Badge>
                        {isMainActive && (
                          <Badge tone="sage">
                            <span className="inline-flex items-center gap-1">
                              <Check className="size-3" aria-hidden="true" />
                              {t("teamPresetActiveBadge")}
                            </span>
                          </Badge>
                        )}
                        {scopeProject && <Badge tone="neutral">{scopeProject}</Badge>}
                      </div>

                      {(preset.description || (!available && unavailableReason)) && (
                        <p className="truncate text-xs text-secondary" title={preset.description}>
                          {preset.description}
                          {!available && unavailableReason ? (
                            <span className="ml-1.5 text-amber">· {unavailableReason}</span>
                          ) : null}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {onApplyToMainThread ? (
                        isMainActive ? (
                          <Button size="xs" variant="outline" onClick={() => onApplyToMainThread(null)}>
                            <X className="size-3" aria-hidden="true" />
                            {t("presetClearMainShort")}
                          </Button>
                        ) : (
                          <Button
                            size="xs"
                            variant="ink"
                            disabled={!available}
                            onClick={() => onApplyToMainThread(preset.id)}
                          >
                            <SlidersHorizontal className="size-3" aria-hidden="true" />
                            {t("presetApplyMainShort")}
                          </Button>
                        )
                      ) : (
                        <Button
                          size="xs"
                          variant="ink"
                          disabled={!available}
                          onClick={() => onInsertPresetMention(preset, summary)}
                        >
                          <Sparkles className="size-3" aria-hidden="true" />
                          {t("teamInsertPreset")}
                        </Button>
                      )}

                      <Menu.Root
                        open={openMenuId === preset.id}
                        onOpenChange={nextOpen => setOpenMenuId(nextOpen ? preset.id : null)}
                      >
                        <Menu.Trigger
                          aria-label={t("presetMoreActions", { name: preset.name })}
                          render={<Button size="iconSm" variant="ghost" />}
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </Menu.Trigger>
                        <Menu.Portal>
                          <Menu.Positioner align="end" sideOffset={4} collisionPadding={8} className="z-40">
                            <Menu.Popup
                              aria-label={t("presetMoreActions", { name: preset.name })}
                              className={popoverSurfaceClass("min-w-[168px] p-1")}
                            >
                              {onApplyToMainThread && (
                                <Menu.Item
                                  disabled={!available}
                                  className={menuItemClass}
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onInsertPresetMention(preset, summary);
                                  }}
                                >
                                  <Sparkles className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                  <span>{t("teamInsertPreset")}</span>
                                </Menu.Item>
                              )}
                              <Menu.Item
                                className={menuItemClass}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onEditPreset(preset.id);
                                }}
                              >
                                <Pencil className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span>{t("presetEditButton")}</span>
                              </Menu.Item>
                              <Menu.Item
                                className={menuItemClass}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onDuplicatePreset(preset.id);
                                }}
                              >
                                <Copy className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span>{t("presetDuplicateAction")}</span>
                              </Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.Root>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-surface px-5 py-3">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t("teamModalCancel")}
        </Button>
      </footer>
    </div>
  );
}

export interface PresetEditorViewProps {
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly providers: readonly ServerProvider[];
  readonly projects: readonly Project[];
  readonly activeProjectId: string | null;
  readonly defaultSelection?: ModelSelection | undefined;
  readonly skillCwd?: string | undefined;
  readonly availableSkills: readonly ComposerSkillCandidate[];
  readonly availableFiles: readonly ComposerFileCandidate[];
  readonly initialPresetId?: string | undefined;
  readonly initialCreate?: boolean | undefined;
  readonly initialDuplicateFromId?: string | undefined;
  readonly repairContext?: PresetRepairPath | undefined;
  readonly pending?: boolean | undefined;
  readonly errorMessage?: string | undefined;
  readonly onSavePreset: (body: SaveAgentPresetBody) => Promise<AgentPreset | void> | void;
  readonly onDeletePreset: (presetId: string) => Promise<void> | void;
  readonly onBack: () => void;
  readonly onSaved?: ((saved: AgentPreset) => void) | undefined;
  readonly autoFocusName?: boolean | undefined;
}

interface PresetDraft {
  readonly id?: string | undefined;
  readonly name: string;
  readonly description: string;
  readonly projectId: string | null;
  readonly instanceId: string;
  readonly model: string;
  readonly options: ProviderOptionSelections;
  readonly skills: readonly PresetSkillRef[];
  readonly prompt: string;
  readonly refs: readonly string[];
}

function resolveDefaultModelSelection(
  defaultSelection: ModelSelection | undefined,
  providers: readonly ServerProvider[],
): ModelSelection {
  if (defaultSelection) {
    const prov = providers.find(
      p => p.instanceId === defaultSelection.instanceId
        && p.status === "ready"
        && p.models.some(m => m.slug === defaultSelection.model),
    );
    if (prov) return defaultSelection;
  }
  const readyProvider = providers.find(p => p.status === "ready" && p.models.length > 0) ?? providers[0];
  return {
    instanceId: readyProvider?.instanceId ?? "",
    model: readyProvider?.models[0]?.slug ?? "",
  };
}

function buildDraftFromPreset(
  preset: AgentPreset | undefined,
  providers: readonly ServerProvider[],
  activeProjectId: string | null,
  defaultSelection?: ModelSelection,
): PresetDraft {
  if (!preset) {
    const inherited = resolveDefaultModelSelection(defaultSelection, providers);
    return {
      name: "",
      description: "",
      projectId: activeProjectId,
      instanceId: inherited.instanceId,
      model: inherited.model,
      options: inherited.options ?? [],
      skills: [],
      prompt: "",
      refs: [],
    };
  }
  return {
    id: preset.id,
    name: preset.name,
    description: preset.description,
    projectId: preset.projectId ?? null,
    instanceId: preset.selection.instanceId,
    model: preset.selection.model,
    options: preset.selection.options ?? [],
    skills: preset.skills ?? [],
    prompt: preset.prompt ?? "",
    refs: preset.refs ?? [],
  };
}

export function PresetEditorView({
  presets,
  presetSummaries,
  providers,
  projects,
  activeProjectId,
  defaultSelection,
  skillCwd,
  availableSkills,
  availableFiles,
  initialPresetId,
  initialCreate = false,
  initialDuplicateFromId,
  repairContext,
  pending = false,
  errorMessage,
  onSavePreset,
  onDeletePreset,
  onBack,
  onSaved,
  autoFocusName = false,
}: PresetEditorViewProps) {
  const { t } = useTranslation("workbench");
  const initialTarget = initialCreate ? undefined : presets.find(item => item.id === initialPresetId);
  const initialDuplicateSource = initialCreate && initialDuplicateFromId
    ? presets.find(item => item.id === initialDuplicateFromId)
    : undefined;
  const [draft, setDraft] = useState<PresetDraft>(() => {
    if (initialDuplicateSource) {
      const copied = buildDraftFromPreset(initialDuplicateSource, providers, activeProjectId, defaultSelection);
      return { ...copied, id: undefined, name: `${initialDuplicateSource.name}${t("presetCopySuffix")}` };
    }
    return buildDraftFromPreset(initialTarget, providers, activeProjectId, defaultSelection);
  });
  const [duplicateFromId, setDuplicateFromId] = useState<string>(initialDuplicateSource?.id ?? "__none__");
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() => {
    const src = initialDuplicateSource ?? initialTarget;
    return !!src && ((src.skills?.length ?? 0) > 0 || !!src.prompt || (src.refs?.length ?? 0) > 0);
  });
  const [newRefInput, setNewRefInput] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | undefined>();
  const formStartRef = useRef<HTMLDivElement>(null);
  const busy = pending || saving;

  useEffect(() => {
    if (autoFocusName) {
      const input = formStartRef.current?.querySelector<HTMLElement>("input, textarea");
      input?.focus({ preventScroll: true });
    }
  }, [autoFocusName]);

  const editingPreset = draft.id ? presets.find(p => p.id === draft.id) : undefined;
  const activeProvider = providers.find(item => item.instanceId === draft.instanceId);
  const activeModels = activeProvider?.models ?? [];
  const activeModelObj = activeModels.find(item => item.slug === draft.model);
  const reasoningDesc = findReasoningDescriptor(activeModelObj);
  const effort = draft.options.find(option => option.id === reasoningDesc?.id)?.value;
  const selectedSummary = draft.id ? presetSummaries.find(s => s.id === draft.id) : undefined;
  const activeProject = projects.find(p => p.id === activeProjectId);

  const cwd = skillCwd ?? activeProject?.workspaceRoot ?? "";
  const skillChoices = availableSkills.map(skill => presetSkillRef(skill, cwd));
  const selectedSkills = draft.skills.map(skill => presetSkillRef(skill, cwd));

  const duplicateOptions: SelectOption[] = [
    { value: "__none__", label: t("presetDuplicateNone") },
    ...presets.map(p => ({
      value: p.id,
      label: p.name,
      description: p.selection.model,
      preserveI18n: true,
    })),
  ];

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

  function handleDuplicateChange(sourceId: string) {
    setDuplicateFromId(sourceId);
    if (sourceId === "__none__") {
      setDraft(buildDraftFromPreset(undefined, providers, activeProjectId, defaultSelection));
      setAdvancedOpen(false);
      return;
    }
    const source = presets.find(p => p.id === sourceId);
    if (!source) return;
    const copied = buildDraftFromPreset(source, providers, activeProjectId, defaultSelection);
    setDraft({
      ...copied,
      id: undefined,
      name: `${source.name}${t("presetCopySuffix")}`,
    });
    if ((source.skills?.length ?? 0) > 0 || !!source.prompt || (source.refs?.length ?? 0) > 0) {
      setAdvancedOpen(true);
    }
  }

  function toggleSkill(skill: PresetSkillRef) {
    setDraft(prev => {
      const skills = prev.skills.map(item => presetSkillRef(item, cwd));
      const exists = skills.some(item => sameSkill(item, skill));
      return { ...prev, skills: exists ? skills.filter(item => !sameSkill(item, skill)) : [...skills, skill] };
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
    const candidate: SaveAgentPresetBody = {
      ...(draft.id ? { id: draft.id } : {}),
      name: draft.name.trim(),
      description: draft.description.trim(),
      selection: {
        instanceId: draft.instanceId,
        model: draft.model,
        ...(draft.options.length ? { options: [...draft.options] } : {}),
      },
      ...(selectedSkills.length > 0 ? { skills: selectedSkills } : {}),
      ...(draft.prompt.trim() ? { prompt: draft.prompt.trim() } : {}),
      ...(draft.refs.length > 0 ? { refs: [...draft.refs] } : {}),
      projectId: draft.projectId,
    };
    const parsed = saveAgentPresetBodySchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalError(parsed.error.issues[0]?.message ?? t("presetFieldName"));
      return;
    }
    setSaving(true);
    try {
      const saved = await onSavePreset(parsed.data);
      if (saved) {
        onSaved?.(saved);
      }
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : t("presetFieldName"));
    } finally {
      setSaving(false);
    }
  }

  const repairText = repairContext?.reason ?? selectedSummary?.unavailableReason;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={formStartRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {repairText && (
          <Banner tone="amber" role="alert">
            <div className="flex items-start gap-2 text-xs">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{t("presetRepairBanner", { reason: repairText })}</span>
            </div>
          </Banner>
        )}
        {(localError || errorMessage) && (
          <Banner tone="danger" role="alert">
            <span className="text-xs">{localError ?? errorMessage}</span>
          </Banner>
        )}

        {!editingPreset && presets.length > 0 && (
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetDuplicateFromLabel")}
            <Select
              aria-label={t("presetDuplicateFromLabel")}
              value={duplicateFromId}
              onValueChange={handleDuplicateChange}
              options={duplicateOptions}
            />
          </label>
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
                  options: [],
                }));
              }}
              options={instanceOptions}
            />
          </label>
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetFieldModel")}
            {!activeModels.length ? <ProviderSetup instance={activeProvider} /> : <Select
              aria-label={t("presetFieldModel")}
              value={draft.model}
              onValueChange={nextModel => setDraft(prev => ({ ...prev, model: nextModel, options: [] }))}
              options={modelOptions}
            />}
          </label>
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            {t("presetFieldEffort")}
            <Select
              aria-label={t("presetFieldEffort")}
              value={typeof effort === "string" ? effort : "__default__"}
              onValueChange={nextEffort => {
                if (!reasoningDesc) return;
                setDraft(prev => {
                  const options = prev.options.filter(item => item.id !== reasoningDesc.id && !isReasoningOptionId(item.id));
                  if (nextEffort !== "__default__") options.push({ id: reasoningDesc.id, value: nextEffort });
                  return { ...prev, options };
                });
              }}
              options={effortOptions}
            />
          </label>
        </div>

        <details
          open={advancedOpen}
          onToggle={event => setAdvancedOpen((event.currentTarget as HTMLDetailsElement).open)}
          className="rounded-lg border border-hairline bg-canvas"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-secondary hover:text-primary">
            <span className="flex items-center gap-1.5">
              <ChevronRight className={cn("size-3.5 transition-transform", advancedOpen && "rotate-90")} aria-hidden="true" />
              <span>{t("presetAdvancedToggle")}</span>
            </span>
            {(draft.skills.length > 0 || draft.refs.length > 0) && (
              <span className="text-[11px] text-muted">
                {t("presetAdvancedSummary", { skills: draft.skills.length, refs: draft.refs.length })}
              </span>
            )}
          </summary>

          <div className="space-y-3 border-t border-hairline px-3 py-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-secondary">{t("presetFieldSkills")}</span>
              <div className="flex flex-wrap gap-1.5">
                {skillChoices.map(skill => {
                  const checked = selectedSkills.some(item => sameSkill(item, skill));
                  return (
                    <Button
                      key={JSON.stringify(skill)}
                      title={skill.path}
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
                {selectedSkills
                  .filter(ref => !skillChoices.some(s => sameSkill(s, ref)))
                  .map(missing => (
                    <Badge key={JSON.stringify(missing)} tone="amber">
                      <span className="inline-flex items-center gap-1 py-0.5 font-mono-code">
                        ${missing.name} · {t("executionMentionMissing")}
                        <button
                          type="button"
                          aria-label={t("executionMentionRemove", { label: missing.name })}
                          onClick={() =>
                            setDraft(prev => ({ ...prev, skills: prev.skills.filter(s => !sameSkill(presetSkillRef(s, cwd), missing)) }))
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
                className="w-full min-w-0 rounded-md border border-hairline bg-surface px-2.5 py-2 text-xs text-primary placeholder:text-muted focus:border-strong"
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
                  className="h-8 min-w-40 flex-1 rounded-md border border-hairline bg-surface px-2.5 font-mono-code text-xs text-primary placeholder:text-muted focus:border-strong"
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
          </div>
        </details>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {editingPreset &&
            (confirmDelete ? (
              <>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={async () => {
                    setLocalError(undefined);
                    setSaving(true);
                    try {
                      await onDeletePreset(editingPreset.id);
                      setConfirmDelete(false);
                      onBack();
                    } catch (error) {
                      setLocalError(error instanceof Error ? error.message : t("presetDeleteButton"));
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  {t("presetDeleteConfirm")}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
                  {t("presetDeleteCancel")}
                </Button>
              </>
            ) : (
              <Button size="sm" variant="danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-3.5" aria-hidden="true" />
                {t("presetDeleteButton")}
              </Button>
            ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" disabled={busy} onClick={onBack}>
            {t("teamModalCancel")}
          </Button>
          <Button size="sm" variant="ink" disabled={busy || (!activeModelObj) || !draft.name.trim() || !draft.description.trim()} onClick={() => void handleSave()}>
            {editingPreset ? t("presetSaveButton") : t("presetSaveCreateButton")}
          </Button>
        </div>
      </footer>
    </div>
  );
}
