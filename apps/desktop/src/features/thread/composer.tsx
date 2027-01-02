import { MessageDialog } from "@/components/ui/action-dialogs";
import { PersistentFeedback } from "./pending-outcome";
import { useRefreshProviders } from "@/api/use-refresh-providers";
import { useModelPreview } from "./use-model-preview";
import { MaterialPortal } from "@/components/ui/material-portal";
import { ProjectRecoveryNotice } from "./project-recovery-notice";
import { useGitAdoption } from "./use-git-adoption";
import { ProjectDirectoryAction } from "@/features/thread/project-directory-action";
import { useUiStore } from "@/stores/ui-store";
import { providerCheckPending } from "@/lib/provider-check";
import { ProviderSetup } from "@/features/thread/project-input";
import { permissionCopy } from "./permission-copy";
import { RememberModel, useThreadSettings } from "./thread-settings";
import { Input } from "@base-ui/react/input";
import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import {
  delegationModes, getProviderSnapshotUnavailableReason,
  mergeModelOptionSelection,
  type AttachmentRef,
  type ModelSelection,
  type Project,
  type RuntimeMode,
  type ServerProvider,
  type ServerProviderModel,
  type ThreadBinding,
  type WorktreeSlotView,
} from "@workloom/contracts";
import { instanceHint } from "@/lib/provider-label";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { MotionMenuHighlight } from "@/components/ui/motion";
import { Check, ChevronDown, Users } from "lucide-react";
import { useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { useComposerCommands } from "./composer-command-dispatch";
import { useComposerTarget } from "./composer-target-validation";
import type {
  ComposerAgentCandidate,
  ComposerCrewMentionCandidate,
  ComposerFileCandidate,
  ComposerMemberMentionCandidate,
  ComposerPresetMentionCandidate,
  ComposerSkillCandidate,
} from "./composer-trigger";
import { ReferenceScope } from "./reference-scope";
import { filesQuery } from "./api";
import { ComposerContextStrip, type ComposerContextStripProps } from "./composer-context-strip";
import { ComposerControl, ComposerPopupContent } from "./composer-control";
import { findReasoningDescriptor, resolveOptions, unsupportedOptions, formatOptionLabel, formatOptionValue, readyModels } from "./composer-options";
import { useRunClickGuard, type ComposerRunControl } from "./composer-action";
import { ComposerPrimaryAction, type ComposerPrimaryActionProps } from "./composer-primary-action";
import { restoreModelOptions, toggleFollowUp, useDraftStore } from "./draft-store";
import { TiptapComposer, type ComposerFocusHandle, type ComposerSubmission, type TiptapComposerProps } from "./tiptap-composer";
import { useAttachmentInput } from "./use-attachment-input";

const popupStyle = popoverSurfaceClass("max-h-[var(--available-height)] overflow-auto");

function modelDisplay(model: ServerProviderModel) {
  return model.shortName ?? model.name;
}

function needsProviderSetup(providers: readonly ServerProvider[], loading: boolean, capabilities: ComponentProps<typeof ModelPicker>["capabilities"]) {
  return !loading && !capabilities.retry && !capabilities.retryOptions &&
    !providers.some(item => readyModels(item).length);
}

export function ModelListRecovery({ retry }: { retry: () => void }) {
  const { t } = useTranslation("workbench");
  return <div role="alert" className="flex items-center justify-between gap-2 bg-surface px-3 py-2 text-xs text-secondary">
    {t("pickerLoadFailed")}<Button size="sm" variant="outline" onClick={retry}>{t("usageRetry")}</Button>
  </div>;
}

export function ModelPicker({ previewScope, capabilities, anchor, open, setOpen, providers, selection, onChange, disabled, loading, emptyLabel, returnFocusTarget }: {
  previewScope?: string | undefined;
  emptyLabel?: string | undefined;
  returnFocusTarget?: (() => ComposerFocusHandle | null) | undefined;
  capabilities: {
    retry?: () => void;
    retryOptions?: () => void;
    preference: "steer" | "queue";
    changePreference?: (value: "steer" | "queue") => void;
    restore: (value: ModelSelection) => ModelSelection;
  };
  anchor?: RefObject<HTMLDivElement | null>;
  open: boolean;
  setOpen: (open: boolean) => void;
  providers: readonly ServerProvider[];
  selection: ModelSelection | undefined;
  onChange: (value: ModelSelection) => void;
  disabled: boolean;
  loading: boolean;
}) {
  const { t } = useTranslation("workbench");
  const { preference, restore, changePreference } = capabilities;
  const retry = capabilities.retry ?? capabilities.retryOptions;
  const retryMessage = capabilities.retry
    ? (providers.length ? "pickerFailed" : "pickerLoadFailed") : "pickerOptionsFailed";
  const [providerId, setProviderId] = useState("");
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const suppressFinalFocusRef = useRef(false);
  const selectionCommittedRef = useRef(false);
  const openedFromEditorRef = useRef(false);
  const readEditorFocused = useEffectEvent(() => Boolean(returnFocusTarget?.()?.contains(document.activeElement)));
  useLayoutEffect(() => {
    if (!open || disabled) return;
    suppressFinalFocusRef.current = false;
    selectionCommittedRef.current = false;
    if (readEditorFocused()) openedFromEditorRef.current = true;
  }, [open, disabled]);
  const available = providers.filter(provider => readyModels(provider).length);
  const showPickerLabel = !selection && !loading && !emptyLabel && available.length > 0;
  const selectedProvider = available.find(provider => provider.instanceId === selection?.instanceId);
  const selectedModel = selectedProvider && readyModels(selectedProvider).find(model => model.slug === selection?.model);
  const hint = selectedProvider && instanceHint(providers, selectedProvider);
  const sharedModel = selectedModel && available.some(other => other !== selectedProvider &&
    other.models.some(model => modelDisplay(model) === modelDisplay(selectedModel)));
  const viewed = available.find(provider => provider.instanceId === providerId) ?? selectedProvider ?? available[0];
  const descriptor = findReasoningDescriptor(selectedModel);
  const steerDisabled = selectedProvider?.supportsSteer === false;
  const effort = selection?.options?.find(option => option.id === descriptor?.id)?.value;
  const reasoning = descriptor?.options.find(choice => choice.id === effort)
    ?? (effort !== undefined ? undefined : descriptor?.options.find(choice => choice.isDefault));
  const reasoningLabel = descriptor && reasoning ? formatOptionValue(descriptor.id, reasoning.id, descriptor, t)
    : effort !== undefined ? String(effort) + " · " + t("pickerUnsupported") : undefined;
  const preview = useModelPreview(
    previewScope, selection, selectedModel && modelDisplay(selectedModel),
    descriptor ? reasoningLabel ?? t("optionDefault") : undefined, descriptor?.id, reasoning?.id,
  );
  const instance = providers.find(item => item.instanceId === (selection?.instanceId ?? preview?.instanceId));
  const pending = loading && !retry && !selectedModel &&
    (!providers.length || (instance && providerCheckPending(instance)));
  const placeholder = pending ? preview : undefined;
  const remember = useContext(RememberModel);
  function select(next: ModelSelection, model: ServerProviderModel | undefined) {
    selectionCommittedRef.current = true;
    const resolved = resolveOptions(next, model);
    onChange(resolved);
    if (settings && model) remember?.(resolved);
  }
  function restoreEditorFocus() {
    if (returnFocusTarget?.()?.focus()) suppressFinalFocusRef.current = true;
  }
  function closeAndRestoreEditor() {
    restoreEditorFocus();
    selectionCommittedRef.current = false;
    openedFromEditorRef.current = false;
    setOpen(false);
  }
  const settings = useThreadSettings();

  function changeOption(id: string, value: string | boolean) {
    if (selection && !disabled) select({
      ...selection, options: mergeModelOptionSelection(selection.options, id, value),
    }, selectedModel);
  }
  const cycle = useEffectEvent((event: KeyboardEvent) => {
    const mac = /Mac/i.test(navigator.platform);
    if (document.getElementById("message-input")?.closest("[inert]") || document.querySelector('[aria-modal="true"]')) return;
    if (disabled || !selection || !descriptor?.options.length || event.isComposing || event.keyCode === 229 ||
      event.repeat || event.altKey || !event.shiftKey || (mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) ||
      event.key.toLowerCase() !== "e") return;
    event.preventDefault();
    const index = descriptor.options.findIndex(option => option.id === reasoning?.id);
    const next = descriptor.options[(index + 1) % descriptor.options.length];
    if (next) changeOption(descriptor.id, next.id);
  });
  useEffect(() => {
    window.addEventListener("keydown", cycle);
    return () => window.removeEventListener("keydown", cycle);
  }, []);

  return (
    <Popover.Root open={open && !disabled} onOpenChange={(value, eventDetails) => {
      if (value) {
        suppressFinalFocusRef.current = false;
        selectionCommittedRef.current = false;
        if (returnFocusTarget?.()?.contains(document.activeElement)) openedFromEditorRef.current = true;
        setProviderId(selection?.instanceId ?? "");
        setSearch("");
      } else {
        const outside = eventDetails.reason === "outside-press" || eventDetails.reason === "focus-out";
        const shouldRestoreEditor = !outside && (
          selectionCommittedRef.current ||
          (eventDetails.reason === "escape-key" && openedFromEditorRef.current)
        );
        selectionCommittedRef.current = false;
        openedFromEditorRef.current = false;
        if (outside) {
          suppressFinalFocusRef.current = true;
        } else if (shouldRestoreEditor) {
          restoreEditorFocus();
        } else if (eventDetails.reason === "escape-key") {
          // Let the next Tab move from the trigger, never through the closing menu.
          trigger.current?.focus({ preventScroll: true });
          suppressFinalFocusRef.current = true;
        } else {
          suppressFinalFocusRef.current = false;
        }
      }
      setOpen(value);
    }}>
      <Popover.Trigger
        ref={trigger}
        aria-busy={!!placeholder}
        disabled={disabled}
        onPointerDown={() => {
          if (!open) openedFromEditorRef.current = Boolean(returnFocusTarget?.()?.contains(document.activeElement));
        }}
        onKeyDown={() => {
          if (!open) openedFromEditorRef.current = false;
        }}
        render={<ComposerControl size="sm" className="max-w-full gap-1.5 max-[320px]:h-auto max-[320px]:min-h-7 max-[320px]:flex-wrap max-[320px]:gap-1 max-[320px]:px-1" />}
      >
        {!showPickerLabel && <span className="sr-only">{t("modelPicker")}</span>}
        <ProviderGlyph driver={selectedProvider?.driver} className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
        <span className="truncate font-medium text-primary max-[320px]:whitespace-normal max-[320px]:[overflow-wrap:anywhere]">
          {selectedModel && selectedProvider
            ? <>{hint && <span className="sr-only">{selectedProvider.displayName} </span>}
              {(hint || sharedModel) && <span data-i18n-preserve>{hint ?? selectedProvider.displayName ?? selectedProvider.instanceId} · </span>}
              {modelDisplay(selectedModel)}</>
            : showPickerLabel ? t("modelPicker")
            : placeholder ? placeholder.name : loading ? t("modelsLoading") : selection ? t("modelUnavailable") : emptyLabel ?? t("noReadyModel")}
        </span>
        {placeholder?.effort && <span className="shrink-0 text-secondary">{placeholder.effort}</span>}
        {descriptor && (
          <span aria-live="polite" data-i18n-preserve={reasoning?.label ? true : undefined} className="shrink-0 text-secondary">
            {reasoningLabel ?? t("optionDefault")}
          </span>
        )}
        <ChevronDown className="size-3 shrink-0 text-muted" aria-hidden="true" />
      </Popover.Trigger>
      <MaterialPortal as={Popover.Portal}>
        <ComposerPopupContent>{() => {
          const unsupported = unsupportedOptions(selection, selectedModel);
          const prefs = viewed && settings?.providerModelPreferences[viewed.instanceId];
          const favorite = (slug: string) => prefs?.favoriteModels.includes(slug) ?? false;
          const models = viewed ? readyModels(viewed).filter(model =>
            (!prefs?.hiddenModels.includes(model.slug) || (selectedProvider === viewed && selectedModel?.slug === model.slug)) &&
            `${model.name} ${model.slug}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => Number(favorite(b.slug)) - Number(favorite(a.slug))) : [];
          return <Popover.Positioner side="top" align="end" anchor={anchor} collisionPadding={12} sideOffset={8} className="z-30">
          <Popover.Popup
            ref={popup}
            initialFocus={input}
            finalFocus={() => {
              const suppress = suppressFinalFocusRef.current;
              suppressFinalFocusRef.current = false;
              // Never take focus from a control chosen during the exit animation.
              const active = document.activeElement;
              return !suppress && (active === document.body || popup.current?.contains(active));
            }}
            className={cn(popupStyle, "w-[min(480px,calc(100vw-24px))]")}
          >
            <Popover.Title className="sr-only">{t("modelPicker")}</Popover.Title>
            {retry && <div role="alert" className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-danger">
              {t(retryMessage)}<Button variant="outline" onClick={retry}>{t("usageRetry")}</Button>
            </div>}
            {viewed ? (
              <div className="grid grid-cols-[100px_minmax(0,1fr)] divide-hairline max-[300px]:grid-cols-1 sm:grid-cols-[100px_minmax(0,1fr)_122px]">
                <div className="space-y-0.5 p-1.5">
                  <p className="px-2 py-1 text-[11px] text-secondary">Provider</p>
                  {available.map(provider => {
                    const detail = instanceHint(providers, provider);
                    return <Button key={provider.instanceId} size="xs" aria-pressed={provider === viewed}
                      className={cn("relative isolate w-full justify-start aria-pressed:text-primary", detail && "h-auto py-1 text-left")}
                      onClick={() => {
                        setProviderId(provider.instanceId); setSearch("");
                        if (disabled || provider === selectedProvider) return;
                        const preferred = settings?.providerModelPreferences[provider.instanceId]?.defaultModelSelection;
                        const model = preferred && preferred.instanceId === provider.instanceId && readyModels(provider).find(item => item.slug === preferred.model);
                        if (model && preferred && !settings?.providerModelPreferences[provider.instanceId]?.hiddenModels.includes(model.slug)) select(restore(preferred), model);
                      }}>
                      {provider === viewed && <MotionMenuHighlight layoutId="picker-provider" className="-z-10 bg-active" />}
                      <ProviderGlyph driver={provider.driver} className="size-4 shrink-0" />
                      <span data-i18n-preserve className="min-w-0">
                        <span className="block truncate">{provider.displayName ?? provider.instanceId}</span>
                        {detail && <span className="block whitespace-normal text-secondary [overflow-wrap:anywhere]">{detail}</span>}
                      </span>
                    </Button>;
                  })}
                </div>
                <div className="min-w-0 space-y-1.5 border-l border-hairline p-2 max-[300px]:border-t max-[300px]:border-l-0">
                  <Input ref={input} aria-label={t("searchModels")} placeholder={t("searchModels")} value={search} onValueChange={setSearch}
                    className="h-7 w-full rounded-md border border-hairline bg-canvas px-2 text-xs placeholder:text-secondary" />
                  <div className="max-h-52 overflow-y-auto" aria-label={t("availableModels")}>
                    {models.map(model => {
                      const selected = selectedProvider === viewed && selectedModel === model;
                      return (
                        <Button key={model.slug} size="sm" aria-pressed={selected}
                          className="relative isolate w-full justify-between px-2 text-left font-normal aria-pressed:text-primary"
                          onClick={() => {
                            if (!selected) select(restore({ instanceId: viewed.instanceId, model: model.slug }), model);
                            if (selected || !model.capabilities?.optionDescriptors?.length) closeAndRestoreEditor();
                          }}>
                          {selected && <MotionMenuHighlight layoutId="picker-model" className="-z-10 bg-active" />}
                          <span data-i18n-preserve className="min-w-0 truncate">{favorite(model.slug) && "★ "}{modelDisplay(model)}</span>
                          {selected && <Check aria-hidden="true" />}
                        </Button>
                      );
                    })}
                    {!models.length && <p className="px-2 py-1 text-xs text-secondary">{t("noModelMatch")}</p>}
                  </div>
                </div>
                <div className="col-span-2 border-t border-hairline p-2 max-[300px]:col-span-1 sm:col-span-1 sm:border-t-0 sm:border-l">
                  {selectedProvider === viewed && unsupported.map(entry =>
                    <Button key={entry.id} size="xs" disabled className="h-auto w-full flex-wrap justify-start break-all py-1">
                      {entry.id === descriptor?.id ? "" : entry.id + " · "}{String(entry.value)} · {t("pickerUnsupported")}
                    </Button>)}
                  {selectedProvider === viewed && selectedModel && selection && unsupported.length > 0 &&
                    <Button size="xs" disabled={disabled} onClick={() => select({
                      ...selection, options: selection.options!.filter(entry => !unsupported.includes(entry)),
                    }, selectedModel)}>{t("pickerClear")}</Button>}
                  {selectedProvider === viewed && selectedModel?.capabilities?.optionDescriptors?.map(option => {
                    const value = selection?.options?.find(entry => entry.id === option.id)?.value;
                    const label = formatOptionLabel(option, t);
                    return (
                      <div key={option.id} className="flex flex-wrap gap-1 sm:flex-col" aria-label={label}>
                        {option.type === "boolean" ? (
                          <Button size="xs" role="switch" aria-checked={value === true} onClick={() => changeOption(option.id, value !== true)}>
                            <span data-i18n-preserve>{label}</span> · {value ? t("optionOn") : t("optionOff")}
                          </Button>
                        ) : (
                          <>
                            <span data-i18n-preserve className="px-2 text-[11px] text-secondary">{label}</span>
                            {option.options.map(choice => (
                              <Button key={choice.id} size="xs" aria-pressed={value === choice.id}
                                className="relative isolate justify-start" onClick={() => { changeOption(option.id, choice.id); closeAndRestoreEditor(); }}>
                                {value === choice.id && <MotionMenuHighlight layoutId={`picker-option-${option.id}`} className="-z-10 bg-active" />}
                                <span data-i18n-preserve>{formatOptionValue(option.id, choice.id, option, t)}</span>
                              </Button>
                            ))}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : !retry && <p className="px-3 py-2 text-[12px] text-secondary">{t(loading ? "modelsLoading" : "noChatProvider")}</p>}
            {changePreference && <>{steerDisabled && <p className="px-3 py-1 text-xs text-amber">{t("pickerSteer")}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-3 py-1.5 text-[11px] text-secondary">
              <span>{t("followUpMode")}</span>
              <div className="inline-flex flex-wrap items-center gap-1">
                {(["steer", "queue"] as const).map(option => (
                  <Button key={option} size="xs" disabled={option === "steer" && steerDisabled} aria-pressed={preference === option}
                    className="px-1.5 text-[11px] aria-pressed:bg-active aria-pressed:text-primary"
                    onClick={() => {
                      if (preference !== option) {
                        selectionCommittedRef.current = true;
                        changePreference(option);
                      }
                    }}>
                    {t(option === "steer" ? "steer" : "queueAction")}
                  </Button>
                ))}
              </div>
            </div></>}
          </Popover.Popup>
        </Popover.Positioner>;
        }}</ComposerPopupContent>
      </MaterialPortal>
    </Popover.Root>
  );
}

export interface ConnectedComposerExecution {
  readonly teamPicker?: ReactNode;
  readonly presetMentions?: readonly ComposerPresetMentionCandidate[] | undefined;
  readonly crewMentions?: readonly ComposerCrewMentionCandidate[] | undefined;
  readonly memberMentions?: readonly ComposerMemberMentionCandidate[] | undefined;
  readonly invalidExecutionRefs?: TiptapComposerProps["invalidExecutionRefs"] | undefined;
  readonly headerLead?: ReactNode;
  readonly blocked?: boolean | undefined;
  readonly renderPortal?: ((caps: {
    readonly skills: readonly ComposerSkillCandidate[];
    readonly files: readonly ComposerFileCandidate[];
    readonly searchFiles: (query: string | null) => void;
  }) => ReactNode) | undefined;
}

export function ConnectedComposer({ folderFailure, editorRef, draftSession, previousMode, permissionMenu, frozenAttachments, unconfirmed, allowTargetMentions = false, execution, attachments, changeAttachments, thread, projectsRead, projectsFailed, projectsWaiting, retryProjects, projects, project, slots, slotsLoading, branchControl, onProject, onSlot, providers, providersLoading, retryProviders, retryOptions, selection, onSelection,
  prompt, chipDoc, rejectedId, onPrompt, onNativeEdit, action, tray, contextDisabled, sending, inputLocked, onEscape, onSubmit, runControl, message, worktreeIssue, recovery, workspaceInvalid = false, keepWorkspaceRecovery = false, mode, policyState, supported, allowed, onMode, historyKey, promptHistory, olderPrompts }: {
  editorRef?: TiptapComposerProps["editorRef"];
  draftSession?: TiptapComposerProps["draftSession"];
  previousMode?: RuntimeMode | undefined;
  permissionMenu?: ComposerContextStripProps["permissionMenu"];
  policyState?: ComposerContextStripProps["policyState"];
  frozenAttachments?: readonly AttachmentRef[] | undefined;
  folderFailure?: (() => void) | undefined;
  unconfirmed?: boolean;
  allowTargetMentions?: boolean | undefined;
  execution?: ConnectedComposerExecution | undefined;
  attachments: AttachmentRef[];
  changeAttachments: (fn: (refs: AttachmentRef[]) => AttachmentRef[]) => void;
  thread: ThreadBinding | undefined;
  projectsRead: boolean;
  projectsFailed: boolean;
  projectsWaiting: boolean;
  retryProjects: () => void;
  projects: readonly Project[];
  project: Project | undefined;
  slots: readonly WorktreeSlotView[];
  slotsLoading: boolean;
  branchControl?: ComposerContextStripProps["branchControl"];
  onProject: (projectId: string | null) => void;
  onSlot: (worktreeId: string | null) => void;
  providers: readonly ServerProvider[];
  providersLoading: boolean;
  retryProviders?: (() => void) | undefined;
  retryOptions?: (() => void) | undefined;
  selection: ModelSelection | undefined;
  onSelection: (selection: ModelSelection) => void;
  prompt: string;
  onNativeEdit?: TiptapComposerProps["onNativeEdit"];
  onPrompt: NonNullable<TiptapComposerProps["onChange"]>;
  chipDoc?: TiptapComposerProps["chipDoc"];
  rejectedId?: string | undefined;
  action: (invert: boolean, submission?: Pick<ComposerSubmission, "prompt" | "chipDoc">, inputBlocked?: boolean) => ComposerPrimaryActionProps;
  tray: ReactNode;
  contextDisabled: boolean;
  sending: boolean;
  inputLocked: boolean;
  onEscape: () => void;
  onSubmit: (invert: boolean, submission?: ComposerSubmission) => void;
  runControl: ComposerRunControl | undefined;
  message: ReactNode;
  worktreeIssue: string;
  workspaceInvalid?: boolean;
  keepWorkspaceRecovery?: boolean;
  recovery?: ReactNode;
  mode: RuntimeMode;
  supported: readonly RuntimeMode[];
  allowed: readonly RuntimeMode[];
  onMode: (mode: RuntimeMode) => void;
  historyKey?: string | undefined;
  promptHistory?: readonly string[] | undefined;
  olderPrompts?: (() => Promise<readonly string[]>) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const adoption = useGitAdoption(project, !thread?.worktreeId && !unconfirmed && !!(branchControl?.rootUnavailable || worktreeIssue));
  const editingQueue = !draftSession;
  const composerAnchor = useRef<HTMLDivElement>(null);
  const localEditor = useRef<ComposerFocusHandle>(null);
  const activeEditor = editorRef ?? localEditor;
  const upload = useAttachmentInput(attachments, changeAttachments, sending && editingQueue,
    () => activeEditor.current?.focus(), frozenAttachments);
  const [modelOpen, setModelOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const files = useQuery({
    ...filesQuery(project?.id ?? "", thread?.worktreeId ?? null, query ?? ""),
    enabled: !!project && query !== null,
    retry: false,
  });
  const [presetQuery, setPresetQuery] = useState<string | null>(null);
  const presetFiles = useQuery({
    ...filesQuery(project?.id ?? "", thread?.worktreeId ?? null, presetQuery ?? ""),
    enabled: !!project && presetQuery !== null,
  });
  const canDispatch = providers.find(item => item.instanceId === selection?.instanceId)?.mcpReachable === true;
  const agents = allowTargetMentions ? providers.flatMap(instance => {
    const providerReady = !getProviderSnapshotUnavailableReason(instance, { requireModels: true });
    const reason = !canDispatch ? "mcp_unavailable"
      : !providerReady ? "provider_unready"
      : delegationModes(instance, mode).length === 0 ? "scope_not_enforceable"
      : undefined;
    const hint = instanceHint(providers, instance);
    return instance.models.map(({ slug }): ComposerAgentCandidate => ({
      id: JSON.stringify([instance.instanceId, slug]),
      driver: instance.driver,
      instanceLabel: instance.displayName ?? instance.instanceId,
      instanceHint: hint,
      modelLabel: slug,
      selection: { instanceId: instance.instanceId, model: slug },
      availability: reason ? "unavailable" : "ready",
      unavailableReason: reason,
    }));
  }) : undefined;
  const issueId = useId();
  const chosen = slots.find(slot => slot.id === thread?.worktreeId);
  const [invert, setInvert] = useState(false);
  const preference = useDraftStore(state => state.followUpBehavior);
  const provider = providers.find(item => item.instanceId === selection?.instanceId);
  const git = chosen?.git ?? branchControl?.projectGit;
  const cwd = thread?.worktreeId ? chosen?.checkoutPath : thread?.projectId ? project?.workspaceRoot : "";
  const target = useComposerTarget({
    runtimeMode: mode,
    selection: provider?.status === "ready" || provider?.auth.status === "unauthenticated" ? selection : undefined, threadId: historyKey, doc: chipDoc,
    // A repaired checkout may have the same path, branch and HEAD. Suspend the probe until it returns.
    cwd: workspaceInvalid ? undefined : cwd,
    workspaceInvalid,
    checkout: [thread?.worktreeId, git?.branch, git?.head, branchControl?.isolateBaseBranch, provider?.workspaceRescannedAt],
    isolated: !!branchControl?.isolateInWorktree,
  });
  const capabilities = {
    preference, changePreference: toggleFollowUp, restore: restoreModelOptions,
    ...(retryProviders && { retry: retryProviders }), ...(retryOptions && { retryOptions }),
  };
  const setup = needsProviderSetup(providers, providersLoading, capabilities);
  const settingsOpen = useUiStore(state => state.settingsOpen);
  const restoreEditor = useRef(false);
  const signingIn = useRef<string | null>(null);
  function configure() {
    restoreEditor.current = true;
    useUiStore.getState().openSettings({ section: "providers", ...(provider && { providerId: provider.instanceId }) });
  }
  const commands = useComposerCommands(target.target, JSON.stringify([historyKey, target.key]), () => {
    onPrompt("");
    upload.clear();
  }, () => setup ? configure() : setModelOpen(true));
  const uncertain = !!unconfirmed;
  const loginRequired = provider?.auth.status === "unauthenticated" || target.loginRequired;
  const isolatedFailure = !!thread?.worktreeId || !!branchControl?.isolateInWorktree;
  const [worktreeCheck, setWorktreeCheck] = useState<"open" | "busy" | "failed">();
  const probe = useRefreshProviders();
  function recheck() {
    if (selection) probe.mutate({ instanceId: selection.instanceId, model: selection.model }, { onSettled: () => void target.retry() });
  }
  const recheckSignIn = useEffectEvent(() => {
    if (signingIn.current && signingIn.current === selection?.instanceId) recheck();
    signingIn.current = null;
  });
  useEffect(() => {
    if (settingsOpen || !restoreEditor.current) return;
    const frame = requestAnimationFrame(() => {
      restoreEditor.current = false;
      recheckSignIn();
      composerAnchor.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [settingsOpen]);
  const checkingReason = target.checking ? t("checkingInputs") : undefined;
  const blockedReason = target.reasons[0] ?? checkingReason;
  const blocked = uncertain || loginRequired || upload.blocksSubmission || commands.pending || !!blockedReason || !!execution?.blocked;
  const [blockedAttempt, setBlockedAttempt] = useState<"checking" | "changed" | "command">();
  function submit(inverted: boolean, submission?: ComposerSubmission) {
    if (submission && (target.checking || !target.coversSubmission(submission.chipDoc))) {
      setBlockedAttempt(target.checking ? "checking" : "changed");
      return;
    }
    setBlockedAttempt(undefined);
    const mode = action(inverted, submission, !!blockedReason).mode;
    if (mode === "stop" || mode === "resume") {
      // A submission is editor input, never an instruction to stop or resume.
      if (!submission && runControl?.mode === mode && (mode === "stop" || !blocked)) runControl.invoke();
      return;
    }
    if (blocked || sending) return;
    // Only a complete plain-text command uses the command API.
    const command = submission && !submission.promptFragments
      ? target.commands.find(item => item.name === submission.prompt.trim())
      : undefined;
    if (!command && submission && !submission.promptFragments && submission.prompt.trim() === "/status") {
      setBlockedAttempt("command");
      return;
    }
    if (!command) return onSubmit(inverted, submission);
    if (command.routing !== "provider") onPrompt("");
    commands.dispatch(command);
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => setInvert(e.ctrlKey || e.metaKey);
    const reset = () => setInvert(false);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", reset);
    };
  }, []);

  const recoveryShown = !!recovery && (workspaceInvalid || keepWorkspaceRecovery || target.workspaceFailed);
  const sameWorkspaceFailure = (workspaceInvalid && !target.failed) || target.workspaceFailed;
  const visibleReadFailure = (target.failed || target.paused) && !(sameWorkspaceFailure && (recoveryShown || workspaceInvalid || unconfirmed));
  const bannerReasons = loginRequired || folderFailure || uncertain ? [...target.referenceReasons, ...target.allFileReasons]
    : sameWorkspaceFailure && (recoveryShown || workspaceInvalid || unconfirmed)
    ? target.referenceReasons
    : target.fileStatus === "ready" && !visibleReadFailure && !sameWorkspaceFailure
      ? [...target.workspaceReasons, ...target.readFailureReasons, ...target.uncoveredFileReasons, ...target.skillReasons, ...target.referenceReasons]
      : target.reasons;
  const referenceScopeKey = JSON.stringify([project?.id ?? "", thread?.worktreeId ?? null, cwd ?? "", historyKey ?? ""]);
  const primary = action(invert, undefined, !!blockedReason);
  const keepPrimary = primary.mode === "stop" || primary.mode === "stop_cooldown" || (!!blockedReason && primary.mode === "queued");
  const primaryControl = runControl?.mode === primary.mode ? runControl : undefined;
  const guardRunClick = useRunClickGuard();
  return (
    <div ref={composerAnchor} {...upload.drag} onMouseDownCapture={guardRunClick} onClickCapture={guardRunClick} className="mx-auto w-full max-w-[760px]">
      {upload.picker}
      {!uncertain && loginRequired && provider && <div className="mb-2 space-y-2">
        <PersistentFeedback key={provider.instanceId} title={t("loginNeeded", { name: provider.displayName ?? provider.instanceId })}
          retry={recheck} retryLabel={t("checkAgain")} disabled={target.retrying || probe.isPending} />
        <Button variant="outline" onClick={() => { signingIn.current = provider.instanceId; configure(); }}>{t("loginAction")}</Button>
      </div>}
      {!uncertain && target.skillCatalogStatus === "unavailable" && <PersistentFeedback key={target.key}
        title={t("skillListDown")} retry={() => void target.retry()} retryLabel={t("checkAgain")} disabled={target.retrying || probe.isPending}>
        {!target.reasons.length && <p>{t("textAllowed")}</p>}
      </PersistentFeedback>}
      {folderFailure && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p role="alert" className="text-amber">{t(isolatedFailure ? "launchSlot" : "launchFolder")}</p>
        {isolatedFailure && <>
          <Button variant="outline" onClick={() => setWorktreeCheck("open")}>{t("checkSlot")}</Button>
          <MessageDialog open={!!worktreeCheck} title={t("checkSlot")} closeLabel={t("outcomeClose")}
            description={[chosen?.git?.branch ?? branchControl?.isolateBaseBranch, cwd ?? thread?.worktreeId].filter(Boolean).join(" · ")}
            pending={worktreeCheck === "busy"} onClose={() => setWorktreeCheck(undefined)}
            {...(worktreeCheck === "failed" && { error: t("worktreeVerifyFailed") })}
            primaryAction={{ label: t("checkAgain"), onClick: async () => {
              setWorktreeCheck("busy");
              const valid = await branchControl?.onCheckWorktree?.();
              setWorktreeCheck(valid ? undefined : "failed");
              if (valid) void target.retry();
            } }} />
        </>}
      </div>}
      <div aria-live="polite" className="mb-1 text-[12px] text-secondary empty:hidden">{message}</div>
      {commands.feedback && <output className="block text-xs text-secondary">{commands.feedback}
        {commands.retry && <Button size="xs" disabled={blocked} onClick={commands.retry}>{t("inspectRetry")}</Button>}
      </output>}
      {bannerReasons.length > 0 && <p role="alert" className="mb-2 flex flex-wrap items-center justify-between gap-2 break-words rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-amber">
        <span className="min-w-0 break-words">{bannerReasons.join(" · ")}</span>
        {visibleReadFailure && !loginRequired && <Button size="xs" variant="outline" disabled={target.retrying} onClick={() => void target.retry()}>{t("retryFiles")}</Button>}
      </p>}
      {recoveryShown && <div id={issueId} className="mb-2">{recovery}</div>}
      {/* Focus refetch clears the error while the native picker returns. Keep its owner mounted. */}
      {adoption && !recoveryShown && <div id={issueId} className="mb-3"><ProjectRecoveryNotice message={adoption} path={project?.workspaceRoot} /></div>}
      {!adoption && project && project.status !== "archived" && !isolatedFailure && !unconfirmed && <ProjectDirectoryAction key={project.id + project.workspaceRoot}
        project={project} recovery onRecovered={folderFailure} visible={!!folderFailure || target.unavailable || !!branchControl?.rootUnavailable}
        collapsed={recoveryShown} />}
      {!adoption && !folderFailure && !uncertain && !recoveryShown && worktreeIssue && <p id={issueId} role="alert" className="mb-2 rounded-md border border-hairline bg-surface px-3 py-2 text-[12px] text-amber">{worktreeIssue}</p>}
      {!loginRequired && !policyState && !providersLoading && selection && providers.some(p => p.instanceId === selection.instanceId && p.status === "ready") && !allowed.includes(mode) && (
        <output className="mb-2 block text-xs text-amber">{chosen?.readonly ? t("readOnlyUnsupported") : allowed.length ? t("permissionConflict", {
          requested: t(permissionCopy[mode][0]),
          available: allowed.map(item => t(permissionCopy[item][0])).join(" / "),
        }) : t("permissionUnavailable")}</output>
      )}
      {execution?.headerLead}
      <ReferenceScope.Provider value={{
        enabled: true,
        status: target.validationStatus,
        fileStatus: target.fileStatus,
        invalidFiles: target.invalidFiles,
        invalidSkillKeys: target.invalidSkillKeys,
        projectId: project?.id,
        slot: thread?.worktreeId,
        cwd,
        scopeKey: referenceScopeKey,
        retrying: target.retrying,
        onRetry: () => { void target.retry(); },
      }}>
      <UnifiedComposer
        stopControl={runControl?.mode === "stop" && (primary.mode === "steer" || primary.mode === "queue")
          ? runControl : undefined}
        configure={configure}
        teamPicker={execution?.teamPicker}
        inputFeedback={<>
          <output className="text-xs text-secondary empty:sr-only">
            {blockedAttempt === "command" && prompt.trim() === "/status" && !target.commands.some(item => item.name === "/status")
              ? t("unknownCommand") : target.checking ? (blockedAttempt ? t("checkingInputsNotSent") :
              <DelayedFeedback key={target.validationKey}>{checkingReason}</DelayedFeedback>) :
              blockedAttempt === "changed" && !blockedReason && t("inputChangedNotSent")}
          </output>
        </>}
        editor={{
          editorRef: activeEditor,
          ...(agents && { agents }),
          ...(execution?.presetMentions && { presetMentions: execution.presetMentions }),
          ...(execution?.crewMentions && { crewMentions: execution.crewMentions }),
          ...(execution?.memberMentions && { memberMentions: execution.memberMentions }),
          ...(execution?.invalidExecutionRefs && { invalidExecutionRefs: execution.invalidExecutionRefs }),
          ...upload.props, value: prompt, chipDoc, rejectedId, onChange: (text, doc) => { setBlockedAttempt(undefined); onPrompt(text, doc); }, onNativeEdit,
          placeholder: thread?.projectId ? t("projectPrompt") : t("generalPrompt"), projectName: project?.name,
          queueTray: tray, disabled: (sending && editingQueue) || commands.pending, onEscape,
          onSubmit: (submission, inverted) => submit(inverted, submission),
          onQueryFiles: setQuery, onCloseFiles: () => setQuery(null),
          onRetryFiles: project ? () => void files.refetch() : !projectsRead && projectsFailed ? retryProjects : undefined,
          fileState: !project ? !thread?.projectId ? { status: "unbound" }
            : projectsRead ? { status: "error", message: t("projectMissing") }
            : projectsFailed ? { status: "error", message: t("projectsReadError") }
            : { status: "projects-pending", visible: projectsWaiting } : files.isPending ? { status: "loading" } :
            files.isError ? { status: "error", message: t("inlineRefSearchError") } : files.data.items.length ? { status: "ready", items: files.data.items } : { status: "empty" },
          skills: target.skills, commands: setup ? target.commands.map(item => item.id === "model" ? { ...item, description: t("inputProvider") } : item) : target.commands, onSlashCommand: commands.dispatch,
          draftSession, historyKey, promptHistory, olderPrompts,
        }}
        picker={{
          previewScope: editingQueue ? undefined : thread?.projectId ?? "",
          capabilities, anchor: composerAnchor, open: modelOpen, setOpen: setModelOpen, providers, selection,
          onChange: onSelection, disabled: sending && editingQueue, loading: providersLoading,
        }}
        primary={{ ...(blocked && !keepPrimary ? { mode: "blocked" as const, blockedReason } : primary),
          submitting: sending && !keepPrimary,
          controlTarget: primaryControl?.target,
          ...((inputLocked || primaryControl) && { onAction: submit }) }}
        context={{
          project, projects, projectsRead, projectsFailed, projectsWaiting, selectedProjectId: thread?.projectId, slots, branchControl,
          slotsLoading, selectedSlotId: thread?.worktreeId, contextDisabled: contextDisabled || recoveryShown, sending,
          describedBy: worktreeIssue || recoveryShown ? issueId : undefined, mode, policyState, previousMode, permissionMenu, supported, allowed, onProject, onSlot, onMode,
          providerState: providersLoading ? "pending" : retryProviders ? "failed" : undefined,
        }}
      />
      </ReferenceScope.Provider>
      {execution?.renderPortal?.({
        skills: target.skills,
        files: presetFiles.data?.items ?? [],
        searchFiles: setPresetQuery,
      })}
    </div>
  );
}

export interface UnifiedComposerTeamTrigger {
  readonly onOpen: () => void;
  readonly open?: boolean | undefined;
  readonly active?: boolean | undefined;
  readonly badgeCount?: number | undefined;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly buttonId?: string | undefined;
}

export function UnifiedComposer({ editor, picker, primary, stopControl, context, delivery, team, teamPicker, configure, inputFeedback }: {
  configure?: () => void;
  editor: Omit<TiptapComposerProps, "primaryAction" | "footerRight" | "footerLeft" | "compact" | "inlineReferences">;
  picker: ComponentProps<typeof ModelPicker>;
  primary: ComposerPrimaryActionProps;
  stopControl?: ComposerRunControl | undefined;
  context?: ComposerContextStripProps;
  delivery?: ReactNode;
  team?: UnifiedComposerTeamTrigger | undefined;
  teamPicker?: ReactNode;
  inputFeedback?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const editorDomRef = useRef<ComposerFocusHandle | null>(null);
  const resolvedEditorRef = editor.editorRef ?? editorDomRef;
  const resolvedReturnFocusTarget = picker.returnFocusTarget ?? (() => resolvedEditorRef.current);
  const setup = !editor.referenceOnly && !picker.disabled && needsProviderSetup(picker.providers, picker.loading, picker.capabilities);
  const teamLabel = team
    ? (team.label ?? (team.badgeCount && team.badgeCount > 0
      ? t("teamTriggerLabelActive", { selected: team.badgeCount })
      : t("teamTriggerLabel")))
    : undefined;
  const teamButton = team && teamLabel ? (
    <Tooltip content={teamLabel} side="top">
      <Button
        id={team.buttonId ?? "composer-team-trigger"}
        size="sm"
        variant="ghost"
        aria-label={teamLabel}
        aria-haspopup="dialog"
        aria-expanded={team.open ?? false}
        disabled={team.disabled}
        onClick={team.onOpen}
        className={cn(
          "relative h-8 rounded-full",
          (team.active || team.open) && "bg-active text-primary",
        )}
      >
        <Users className="size-[15px]" aria-hidden="true" />
        <span className="hidden text-xs sm:inline">{t("teamTriggerLabel")}</span>
        {(team.active || (team.badgeCount && team.badgeCount > 0)) ? (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 size-1.5 rounded-full bg-sage"
          />
        ) : null}
      </Button>
    </Tooltip>
  ) : undefined;

  const retryList = picker.capabilities.retry;
  return <>
    {retryList && !picker.open && !picker.loading && picker.providers.length === 0 &&
      <ModelListRecovery retry={() => {
        retryList();
        resolvedEditorRef.current?.focus();
      }} />}
    <TiptapComposer {...editor}
      compact
      inlineReferences
      editorRef={resolvedEditorRef}
      footerLeft={<>{teamPicker ?? teamButton}{inputFeedback}</>}
      footerRight={<>{delivery}{setup ? <ProviderSetup
        instance={picker.providers.find(item => item.instanceId === picker.selection?.instanceId) ?? picker.providers[0]}
        onConfigure={configure} /> :
        <ModelPicker {...picker} returnFocusTarget={resolvedReturnFocusTarget} />}</>}
      primaryAction={submit => <>
        {stopControl && <ComposerPrimaryAction mode="stop" type="button"
          controlTarget={stopControl.target} onAction={stopControl.invoke} />}
        <ComposerPrimaryAction {...primary} type="button" onAction={primary.onAction ?? (invert => {
          if (editor.draftSession) resolvedEditorRef.current?.focus();
          submit(invert);
        })} />
      </>}
    />
    {context && <ComposerContextStrip {...context} />}
  </>;
}
