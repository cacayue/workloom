import { MaterialPortal } from "@/components/ui/material-portal";
import { ChangeNotSent, OutstandingChange } from "@/api/guarded-change";
import { useExitPart } from "./configuration-exit";
import { ConfigurationDeleteCheck, UnconfirmedSave, deleteConfiguration, saveConfiguration } from "./unconfirmed-save";
import { formatApiFailure } from "@/features/thread/thread-failure";
import { useWorkspaceTarget } from "@/features/thread/composer-target-validation";
import type { AssistantRenderer } from "./configuration-assistant";
import { instanceHint, instanceLabel } from "@/lib/provider-label";
import { ProviderSetup } from "@/features/thread/project-input";
import { findReasoningDescriptor } from "@/features/thread/composer-options";
import { PermissionMenu } from "@/features/thread/permission-toolbar";
import { inputPermissionLabel } from "@/features/thread/permission-copy";
import { optionEffort, presetSkillRef, sameSkill } from "./preset-selection";
import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import {
  delegationModes,
  getProviderSnapshotUnavailableReason,
  isReasoningOptionId,
  saveAgentPresetBodySchema,
  type ProviderOptionSelections,
  type AgentPreset,
  type AgentPresetSummary,
  type ModelSelection,
  type PresetRepairPath,
  type PresetSkillRef,
  type Project,
  type RuntimeMode,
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
import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from "react";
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
  readonly picked: readonly AgentPresetSummary[];
  readonly onTogglePick: (id: string) => void;
  readonly onInsertPicked: () => void;
  readonly onSavePicked: () => void;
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
  catalogError: _catalogError,
  onRetryCatalog,
  onCreateNew,
  onEditPreset,
  onDuplicatePreset,
  onInsertPresetMention,
  onApplyToMainThread,
  initialOpenMenuPresetId,
  picked, onTogglePick, onInsertPicked, onSavePicked,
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
        {(presets.length > 0) && <div className="flex flex-wrap items-center gap-2">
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
        </div>}

        {catalogStatus === "loading" && (
          <output className="flex items-center gap-2 rounded-md border border-hairline bg-canvas px-3 py-3 text-xs text-secondary">
            <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
            <span>{t("crewCatalogLoading")}</span>
          </output>
        )}

        {catalogStatus === "error" && (
          <Banner tone="danger" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="min-w-0 flex-1 break-words">{t("crewCatalogError")}</span>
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
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-primary">{t("pickerEmpty")}</h3>
              <p>{t("pickerIntro")}</p>
              <Button variant="ink" onClick={onCreateNew}>{t("pickerFirst")}</Button>
            </div>
          </div>
        )}

        {catalogStatus === "ready" && presets.length > 0 && filteredPresets.length === 0 && (
          <div className="rounded-lg border border-hairline bg-canvas px-4 py-5 text-center text-xs text-secondary">
            {t("teamSearchNoMatch")} <Button onClick={() => setQuery("")}>{t("pickerClear")}</Button>
          </div>
        )}

        {catalogStatus === "ready" && filteredPresets.length > 0 && (
          <ul className="space-y-1.5">
            {filteredPresets.map(preset => {
              const summary = presetSummaries.find(item => item.id === preset.id);
              const provider = providers.find(item => item.instanceId === preset.selection.instanceId);
              const hint = provider && instanceHint(providers, provider);
              const effort = optionEffort(preset.selection, providers);
              const available = summary?.available ?? true;
              const checked = picked.some(item => item.id === preset.id);
              const isMainActive = activeMainPresetId === preset.id;
              const scopeProject = preset.projectId ? projects.find(p => p.id === preset.projectId)?.name : null;
              const unavailableReason = summary?.unavailableReason === "preset_forbidden"
                ? t("executionMentionForbidden")
                : summary?.unavailableReason;

              return (
                <li
                  key={preset.id}
                  className={cn(
                    "rounded-md border px-3 py-3 hover:bg-canvas",
                    checked && "bg-active",
                    isMainActive ? "border-strong bg-active/40" : "border-hairline",
                  )}
                >
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                    <input type="checkbox" className="size-4 cursor-pointer accent-primary" id={`picker-${preset.id}`} aria-label={preset.name} checked={checked}
                      disabled={!available || !summary} onChange={() => onTogglePick(preset.id)} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                          <StatusDot tone={!available ? "amber" : "sage"} />
                          <span data-i18n-preserve className="min-w-0 truncate text-[13px] font-medium text-primary" title={preset.name}>
                            <label className="cursor-pointer" htmlFor={`picker-${preset.id}`}>{preset.name}</label>
                          </span>
                        </span>
                        <Badge tone="neutral">
                          <span className="inline-flex items-center gap-1 font-mono-code">
                            <ProviderGlyph driver={provider?.driver} className="size-3 shrink-0" aria-hidden="true" />
                            {hint && <span data-i18n-preserve>{hint} ·</span>}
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
                        {preset.runtimeModeReselectionRequired ? (
                          <Badge tone="amber">{t("presetReselectBadge")}</Badge>
                        ) : preset.runtimeMode ? (
                          <Badge tone={preset.runtimeMode === "full-access" ? "amber" : "neutral"}>
                            {t("policyDefaultPrefix")} · {t(inputPermissionLabel(preset.runtimeMode, true))}
                          </Badge>
                        ) : null}
                        {scopeProject && <Badge tone="neutral" truncate>{scopeProject}</Badge>}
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

                    <div className={cn("flex shrink-0 items-center gap-1", "col-start-2 sm:col-start-3")}>
                      {onApplyToMainThread ? (
                        isMainActive ? (
                          <Button size="xs" variant="outline" onClick={() => onApplyToMainThread(null)}>
                            <X className="size-3" aria-hidden="true" />
                            {t("presetClearMainShort")}
                          </Button>
                        ) : (
                          <Button
                            size="xs"
                            variant="outline"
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
                          variant="outline"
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
                        <MaterialPortal as={Menu.Portal}>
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
                                disabled={preset.runtimeModeReselectionRequired === true}
                                title={preset.runtimeModeReselectionRequired ? t("presetDuplicateBlockedHint") : undefined}
                                className={menuItemClass}
                                onClick={() => {
                                  if (preset.runtimeModeReselectionRequired) return;
                                  setOpenMenuId(null);
                                  onDuplicatePreset(preset.id);
                                }}
                              >
                                <Copy className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span>{t("presetDuplicateAction")}</span>
                              </Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </MaterialPortal>
                      </Menu.Root>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {picked.length > 0 && catalogStatus === "ready" && (
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-hairline px-5 py-3">
          <span className="mr-auto text-xs text-secondary">{t("crewEditorMembersCount", { count: picked.length })}</span>
          <Button variant="outline" onClick={onSavePicked}>{t("crewSaveAsTrigger")}</Button>
          <Button variant="ink" onClick={onInsertPicked}>{t("pickerInsert")}</Button>
        </footer>
      )}
    </div>
  );
}

export interface PresetEditorViewProps {
  readonly liveSkills?: boolean;
  readonly renderAssistant?: AssistantRenderer;
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly providers: readonly ServerProvider[];
  readonly projects: readonly Project[];
  readonly activeProjectId: string | null;
  readonly defaultSelection?: ModelSelection | undefined;
  readonly skillCwd?: string | undefined;
  readonly availableSkills: readonly ComposerSkillCandidate[];
  readonly availableFiles: readonly ComposerFileCandidate[];
  readonly searchFiles?: ((query: string | null) => void) | undefined;
  readonly initialPresetId?: string | undefined;
  readonly initialCreate?: boolean | undefined;
  readonly initialDuplicateFromId?: string | undefined;
  readonly repairContext?: PresetRepairPath | undefined;
  readonly pending?: boolean | undefined;
  readonly errorMessage?: string | undefined;
  readonly onSavePreset: (body: SaveAgentPresetBody) => Promise<AgentPreset | void> | void;
  readonly onDeletePreset: (presetId: string) => Promise<void> | void;
  readonly unconfirmedSave?: ReactElement | undefined;
  readonly onDeleted?: () => void;
  readonly nested?: boolean;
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
  readonly runtimeMode?: RuntimeMode | undefined;
  readonly runtimeModeReselectionRequired?: boolean | undefined;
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
      runtimeMode: undefined,
      runtimeModeReselectionRequired: false,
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
    runtimeMode: preset.runtimeMode,
    runtimeModeReselectionRequired: preset.runtimeModeReselectionRequired === true,
    skills: preset.skills ?? [],
    prompt: preset.prompt ?? "",
    refs: preset.refs ?? [],
  };
}

const editorTextArea = "w-full min-w-0 resize-y rounded-md border border-hairline bg-canvas px-3 py-2 text-sm leading-5 text-primary placeholder:text-muted focus:border-strong";

interface AttachmentOption {
  key: string;
  label: string;
  detail?: string | undefined;
  selected: boolean;
  toggle: () => void;
}

function AttachmentPicker({ title, placeholder, options, onAddPath, searchFiles }: {
  title: string;
  placeholder: string;
  options: AttachmentOption[];
  onAddPath?: (path: string) => void;
  searchFiles?: ((query: string | null) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const term = query.trim();
  useEffect(() => {
    if (!open || !searchFiles) return;
    const timer = setTimeout(() => searchFiles(term), term ? 150 : 0);
    return () => clearTimeout(timer);
  }, [open, searchFiles, term]);
  useEffect(() => {
    if (open && searchFiles) return () => searchFiles(null);
  }, [open, searchFiles]);
  const matches = options.filter(item =>
    [item.label, item.detail].some(text => text?.toLowerCase().includes(term.toLowerCase())),
  );
  const selected = options.filter(item => item.selected);
  const canAdd = onAddPath && term && !options.some(item => item.label === term);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    setQuery("");
    trigger.current?.focus();
  }

  function dismiss(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  function addPath() {
    if (!canAdd) return;
    onAddPath(term);
    setQuery("");
    input.current?.focus();
  }

  return (
    <section aria-label={title} className="min-w-0 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-secondary">{title}</h3>
        <Button ref={trigger} size="xs" variant="ghost" aria-expanded={open}
          aria-label={open ? t("pickerDone") : t("pickerChoose", { title })}
          onClick={() => open ? close() : setOpen(true)}>
          {open ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
          {open ? t("pickerDone") : t("pickerAdd")}
        </Button>
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map(item => (
            <Button key={item.key} size="xs" variant="secondary" className="max-w-full"
              title={item.label} aria-label={t("executionMentionRemove", { label: item.label })} onClick={item.toggle}>
              <span className="min-w-0 truncate">{item.label}</span>
              <X className="size-3 shrink-0" aria-hidden="true" />
            </Button>
          ))}
        </div>
      )}
      {open && (
        <div className="workspace-inline-picker rounded-md border border-hairline bg-canvas focus-within:border-strong">
          <div className="flex items-center gap-2 px-3">
            <Search className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            <Input ref={input} aria-label={placeholder} placeholder={placeholder} value={query}
              className="h-9 min-w-0 flex-1 bg-transparent text-sm text-primary placeholder:text-muted"
              onValueChange={setQuery} onKeyDown={event => {
                dismiss(event);
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                const exact = matches.find(item => item.label === term);
                if (exact && !exact.selected) exact.toggle();
                else if (canAdd) addPath();
                else if (!exact && matches.length === 1) matches[0]?.toggle();
              }} />
            {canAdd && <Button size="xs" variant="outline" onClick={addPath}>{t("presetAddRef")}</Button>}
          </div>
          <div className="max-h-36 overflow-y-auto border-t border-hairline">
            {matches.map(item => (
              <label key={item.key} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs hover:bg-active">
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={item.selected} onKeyDown={dismiss} onChange={item.toggle} />
                <span className="min-w-0 break-all">{item.label}</span>
                {item.detail && <span className="ml-auto min-w-0 truncate text-secondary" title={item.detail}>{item.detail}</span>}
              </label>
            ))}
            {!matches.length && !canAdd && <p className="px-3 py-2 text-xs text-muted">{t("teamSearchNoMatch")}</p>}
          </div>
        </div>
      )}
    </section>
  );
}

function usePresetDraft({ initialCreate, initialPresetId, initialDuplicateFromId, presets, providers, activeProjectId, defaultSelection, renderAssistant }: PresetEditorViewProps) {
  const { t } = useTranslation("workbench");
  const initialTarget = initialCreate ? undefined : presets.find(item => item.id === initialPresetId);
  const initialDuplicateSource = initialCreate && initialDuplicateFromId
    ? presets.find(item => item.id === initialDuplicateFromId)
    : undefined;
  const [draft, setDraft] = useState<PresetDraft>(() => {
    if (initialDuplicateSource) {
      const copied = buildDraftFromPreset(initialDuplicateSource, providers, activeProjectId, defaultSelection);
      return { ...copied, id: undefined, runtimeModeReselectionRequired: false, name: `${initialDuplicateSource.name}${t("presetCopySuffix")}` };
    }
    return buildDraftFromPreset(initialTarget, providers, activeProjectId, defaultSelection);
  });
  const [duplicateFromId, setDuplicateFromId] = useState<string>(initialDuplicateSource?.id ?? "__none__");
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() => {
    if (renderAssistant) return false;
    const src = initialDuplicateSource ?? initialTarget;
    return !!src && ((src.skills?.length ?? 0) > 0 || !!src.prompt || (src.refs?.length ?? 0) > 0);
  });
  return { draft, setDraft, duplicateFromId, setDuplicateFromId, advancedOpen, setAdvancedOpen };
}

type FormProps = PresetEditorViewProps & { state: ReturnType<typeof usePresetDraft> };

export function PresetEditorView(props: PresetEditorViewProps) {
  const state = usePresetDraft(props);
  return props.liveSkills ? <LivePresetForm {...props} state={state} /> : <PresetForm {...props} state={state} />;
}

function LivePresetForm(props: FormProps) {
  const { instanceId, model, options } = props.state.draft;
  const cwd = props.skillCwd ?? props.projects.find(project => project.id === props.activeProjectId)?.workspaceRoot;
  const { skills } = useWorkspaceTarget({
    selection: instanceId ? { instanceId, model, options } : undefined, cwd, checkout: [], isolated: false,
  });
  return <PresetForm {...props} availableSkills={skills} />;
}

function PresetForm({
  presets,
  presetSummaries,
  providers,
  projects,
  activeProjectId,
  defaultSelection,
  skillCwd,
  availableSkills,
  availableFiles,
  searchFiles,
  renderAssistant,
  repairContext,
  pending = false,
  errorMessage,
  onSavePreset,
  onDeletePreset,
  unconfirmedSave: preview,
  nested,
  onDeleted,
  onBack,
  onSaved,
  autoFocusName = false,
  state,
}: FormProps) {
  const { t } = useTranslation("workbench");
  const { t: tError } = useTranslation("errors");
  const { draft, setDraft, duplicateFromId, setDuplicateFromId, advancedOpen, setAdvancedOpen } = state;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | undefined>();
  const formStartRef = useRef<HTMLDivElement>(null);
  const busy = pending || saving;
  const [original] = useState(draft);
  const [deleteOutcome, setDeleteOutcome] = useState<OutstandingChange>();
  const [unknown, setUnknown] = useState<{ body: SaveAgentPresetBody; outcome: OutstandingChange }>();
  const unconfirmedSave = unknown ? <UnconfirmedSave body={unknown.body} outcome={unknown.outcome} projects={projects} onVerified={() => setUnknown(undefined)} /> : preview;
  useExitPart("form", {
    name: draft.name, saving: busy, unknown: !!unknown,
    dirty: duplicateFromId !== "__none__" || JSON.stringify(original) !== JSON.stringify(draft),
  });

  useEffect(() => {
    if (autoFocusName) {
      const input = formStartRef.current?.querySelector<HTMLElement>("input, textarea");
      input?.focus({ preventScroll: true });
    }
  }, [autoFocusName]);

  const editingPreset = draft.id ? presets.find(p => p.id === draft.id) : undefined;
  const activeProvider = providers.find(item => item.instanceId === draft.instanceId);
  const providerUnavailable = !activeProvider || !!getProviderSnapshotUnavailableReason(activeProvider);
  const supportedModes = activeProvider ? delegationModes(activeProvider) : [];
  const allowedModes = providerUnavailable ? [] : supportedModes;
  const needsReselection = draft.runtimeModeReselectionRequired === true;
  const reselectionUnresolved = needsReselection && (!draft.runtimeMode || !allowedModes.includes(draft.runtimeMode));
  const modeUnsupported = draft.runtimeMode !== undefined && !allowedModes.includes(draft.runtimeMode);
  const activeModels = activeProvider?.models ?? [];
  const activeModelObj = activeModels.find(item => item.slug === draft.model);
  const reasoningDesc = findReasoningDescriptor(activeModelObj);
  const effort = draft.options.find(option => option.id === reasoningDesc?.id)?.value;
  const selectedSummary = draft.id ? presetSummaries.find(s => s.id === draft.id) : undefined;
  const activeProject = projects.find(p => p.id === activeProjectId);
  const permissionLabelId = useId();

  const cwd = skillCwd ?? activeProject?.workspaceRoot ?? "";
  const skillChoices = availableSkills.map(skill => presetSkillRef(skill, cwd));
  const selectedSkills = draft.skills.map(skill => presetSkillRef(skill, cwd));

  const duplicateOptions: SelectOption[] = [
    { value: "__none__", label: t("presetDuplicateNone") },
    ...presets.map(p => ({
      value: p.id,
      label: p.name,
      description: p.runtimeModeReselectionRequired ? t("presetReselectBadge") : p.selection.model,
      disabled: p.runtimeModeReselectionRequired === true,
      preserveI18n: true,
    })),
  ];

  const instanceOptions: SelectOption[] = providers.map(provider => ({
    value: provider.instanceId,
    label: instanceLabel(providers, provider),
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
    if (!source || source.runtimeModeReselectionRequired) return;
    const copied = buildDraftFromPreset(source, providers, activeProjectId, defaultSelection);
    setDraft({
      ...copied,
      id: undefined,
      runtimeModeReselectionRequired: false,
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
  }

  async function handleSave() {
    if (unconfirmedSave || busy) return;
    setLocalError(undefined);
    if (reselectionUnresolved) {
      setLocalError(t("presetSaveNeedMode"));
      return;
    }
    if (modeUnsupported && draft.runtimeMode) {
      setLocalError(allowedModes.length
        ? t("presetModeUnsupported", {
          mode: t(inputPermissionLabel(draft.runtimeMode, true)),
          available: allowedModes.map(mode => t(inputPermissionLabel(mode, true))).join(" / "),
        })
        : t("presetNoEnforceableModes"));
      return;
    }
    const runtimeModeField = draft.id
      ? (draft.runtimeMode === original.runtimeMode && !original.runtimeModeReselectionRequired
        ? {}
        : { runtimeMode: draft.runtimeMode ?? null })
      : (draft.runtimeMode !== undefined ? { runtimeMode: draft.runtimeMode } : {});
    const candidate: SaveAgentPresetBody = {
      ...(draft.id ? { id: draft.id } : {}),
      ...runtimeModeField,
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
      setLocalError(tError("codeHttpInvalidInput"));
      return;
    }
    setSaving(true);
    try {
      const saved = await saveConfiguration(parsed.data, editingPreset?.updatedAt, async () => onSavePreset(parsed.data));
      if (saved) {
        onSaved?.(saved);
      }
    } catch (error) {
      if (error instanceof OutstandingChange) {
        setUnknown({ body: parsed.data, outcome: error });
        formStartRef.current?.scrollTo(0, 0);
      } else setLocalError(error instanceof ChangeNotSent ? t("changeNotSent") : error instanceof Error ? formatApiFailure(error, tError) : tError("codeClientHttp"));
    } finally {
      setSaving(false);
    }
  }

  const repairText = repairContext?.reason ?? selectedSummary?.unavailableReason;

  const frequentFields = <>
            <div className="space-y-1.5">

              <AttachmentPicker title={t("pickerSkills")} placeholder={t("pickerSkill")}
                options={skillChoices.map((skill, index) => ({
                  key: JSON.stringify(skill),
                  label: skill.name,
                  detail: availableSkills[index]?.description,
                  selected: selectedSkills.some(item => sameSkill(item, skill)),
                  toggle: () => toggleSkill(skill),
                }))} />
              <div className="flex flex-wrap gap-1.5 empty:hidden">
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
              {t("pickerPrompt")}
              <textarea
                rows={3}
                placeholder={t("presetFieldPromptPlaceholder")}
                value={draft.prompt}
                onChange={event => setDraft(prev => ({ ...prev, prompt: event.target.value }))}
                className={editorTextArea}
              />
            </label>
  </>;
  const permissionSummaryLabel = needsReselection && !draft.runtimeMode
    ? t("policyReselectShort")
    : draft.runtimeMode
      ? t(inputPermissionLabel(draft.runtimeMode, true))
      : t("presetModeFollowShort");
  const executionFields = (
        <div className="space-y-2">
        <div className="grid gap-3 sm:grid-cols-2">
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
          <div className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
            <span id={permissionLabelId}>{t("presetFieldPermission")}</span>
            <PermissionMenu
              project={activeProject}
              projects={projects}
              projectsRead
              selectedProjectId={draft.projectId}
              slots={[]}
              slotsLoading={false}
              selectedSlotId={null}
              contextDisabled={false}
              permissionDisabled={busy}
              sending={busy}
              mode={draft.runtimeMode ?? "approval-required"}
              supported={supportedModes}
              allowed={allowedModes}
              onProject={() => {}}
              onSlot={() => {}}
              onMode={nextMode => setDraft(prev => (prev.runtimeMode === nextMode ? prev : { ...prev, runtimeMode: nextMode }))}
              triggerPrefix={t("policyDefaultPrefix")}
              menuTitle={t("presetFieldPermission")}
              menuSide="bottom"
              menuAlign="start"
              menuZIndexClassName="z-50"
              triggerAriaLabelledBy={permissionLabelId}
              triggerClassName="h-8 w-full justify-between rounded-md border border-hairline bg-canvas px-2.5 text-xs font-normal text-primary hover:border-strong"
              allowFollowParent
              followParentSelected={draft.runtimeMode === undefined}
              onFollowParent={() => {
                if (needsReselection) return;
                setDraft(prev => (prev.runtimeMode === undefined ? prev : { ...prev, runtimeMode: undefined }));
              }}
              reselectionRequired={needsReselection}
              explicitSelected={draft.runtimeMode !== undefined}
              showSameSelectionHint
            />
          </div>
        </div>
        {modeUnsupported && draft.runtimeMode && (
          <p role="alert" className="text-xs text-amber">
            {allowedModes.length
              ? t("presetModeUnsupported", {
                mode: t(inputPermissionLabel(draft.runtimeMode, true)),
                available: allowedModes.map(mode => t(inputPermissionLabel(mode, true))).join(" / "),
              })
              : t("presetNoEnforceableModes")}
          </p>
        )}
        </div>
  );
  const editor = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={formStartRef} className={cn("min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4", "[@media(max-height:420px)]:py-2")}>
        {nested && <p className="text-xs text-secondary">{t("assistSeparate")}</p>}
        {needsReselection && (
          <Banner tone="amber" role="alert">
            <div className="flex items-start gap-2 text-xs">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{t("presetReselectBanner")}</span>
            </div>
          </Banner>
        )}
        {repairText && !needsReselection && (
          <Banner tone="amber" role="alert">
            <div className="flex items-start gap-2 text-xs">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{t("presetRepairBanner", { reason: repairText })}</span>
            </div>
          </Banner>
        )}
        {deleteOutcome && <ConfigurationDeleteCheck outcome={deleteOutcome} dismiss={() => setDeleteOutcome(undefined)} />}
        {unconfirmedSave ?? ((localError || errorMessage) && (
          <Banner tone="danger" role="alert">
            <span className="text-xs">{localError ?? errorMessage}</span>
          </Banner>
        ))}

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

        <label className="grid gap-1.5 text-sm text-secondary">
          {t("pickerRole")}
          <textarea rows={2} className={editorTextArea}
            value={draft.description} placeholder={t("presetFieldDescPlaceholder")}
            onChange={event => { const description = event.currentTarget.value; setDraft(prev => ({ ...prev, description })); }} />
        </label>

        {renderAssistant ? <>
          {frequentFields}
          <details className="space-y-3 border-t border-hairline pt-3">
            <summary className="cursor-pointer text-xs text-secondary">{t("assistExecution")} · {activeProvider ? instanceLabel(providers, activeProvider) : draft.instanceId} · {activeModelObj?.name ?? draft.model} · {effortOptions.find(item => item.value === effort)?.label ?? t("assistDefault")} · {permissionSummaryLabel}</summary>
            {executionFields}
          </details>
        </> : executionFields}

        <details
          open={advancedOpen}
          onToggle={event => setAdvancedOpen((event.currentTarget as HTMLDetailsElement).open)}
          className="border-t border-hairline"
        >
          <summary className={cn("flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-secondary hover:text-primary", "pt-3 pb-1")}>
            <span className="flex items-center gap-1.5">
              <ChevronRight className={cn("size-3.5 transition-transform", advancedOpen && "rotate-90")} aria-hidden="true" />
              <span>{t("pickerAdvanced")}</span>
            </span>
            {(draft.skills.length > 0 || draft.refs.length > 0) && (
              <span className="text-[11px] text-muted">
                {t("presetAdvancedSummary", { skills: draft.skills.length, refs: draft.refs.length })}
              </span>
            )}
          </summary>

          <div className="space-y-3 pt-3">
            {!renderAssistant && frequentFields}

            <AttachmentPicker title={t("pickerFiles")} placeholder={t("pickerPath")} onAddPath={addRef} searchFiles={searchFiles}
              options={[...new Set([...draft.refs, ...availableFiles.map(file => file.path)])].map(path => ({
                key: path,
                label: path,
                selected: draft.refs.includes(path),
                toggle: () => setDraft(prev => ({
                  ...prev,
                  refs: prev.refs.includes(path) ? prev.refs.filter(ref => ref !== path) : [...prev.refs, path],
                })),
              }))} />
          </div>
        </details>
      </div>

      <footer className={cn("workspace-pane flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-5 py-3", "[@media(max-height:420px)]:py-1")}>
        <div className="flex flex-wrap items-center gap-2">
          {editingPreset && !unknown &&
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
                      setDeleteOutcome(undefined);
                      await deleteConfiguration("preset", editingPreset.id, editingPreset.name, activeProjectId, () => onDeletePreset(editingPreset.id));
                      setConfirmDelete(false);
                      (onDeleted ?? onBack)();
                    } catch (error) {
                      if (error instanceof OutstandingChange) { setDeleteOutcome(error); return; }
                      setLocalError(error instanceof ChangeNotSent ? t("changeNotSent") : error instanceof Error ? formatApiFailure(error, tError) : tError("codeClientHttp"));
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
          <Button size="sm" variant="ink" disabled={busy || !!unconfirmedSave || (!activeModelObj) || providerUnavailable || reselectionUnresolved || modeUnsupported || !draft.name.trim() || !draft.description.trim()} onClick={() => void handleSave()}>
            {editingPreset ? t("presetSaveButton") : t("presetSaveCreateButton")}
          </Button>
        </div>
      </footer>
    </div>
  );
  return renderAssistant ? renderAssistant(editor, { name: draft.name, description: draft.description, prompt: draft.prompt, skills: draft.skills }, patch => setDraft(prev => ({ ...prev, ...patch })),
    { instanceId: draft.instanceId, model: draft.model, options: draft.options }, { skills: availableSkills, cwd, source: draft.id ?? duplicateFromId }) : editor;
}
