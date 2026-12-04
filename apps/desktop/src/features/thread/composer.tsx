import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { filesQuery } from "./api";
import { useAttachmentInput } from "./use-attachment-input";
import type { AttachmentRef } from "@workloom/contracts";
import { TiptapComposer } from "./tiptap-composer";
import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import {
  Check, ChevronDown, ChevronUp, Folder, GitBranch, Shield, Terminal,
} from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";
import { normalizeModelSelection, mergeModelOptionSelection } from "@workloom/contracts";
import { ComposerPrimaryAction, type ComposerPrimaryActionProps } from "./composer-primary-action";
import { toggleFollowUp, useDraftStore, restoreModelOptions } from "./draft-store";
import type { RuntimeMode, ModelSelection, Project, ServerProvider, ServerProviderModel, ThreadBinding, WorktreeSlotView } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatOptionValue, readyModels, slotLabel, usableSlot } from "./composer-options";

const popupStyle = "max-h-[var(--available-height)] overflow-auto rounded-lg border border-hairline bg-surface text-primary shadow-[var(--popover-shadow)]";
const itemStyle = "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] data-highlighted:bg-hover";
const triggerStyle = "h-6 min-w-0 rounded-md px-1.5 font-normal [&_svg]:size-3.5";

const permissionCopy = {
  "read-only": ["runtimeRead", "runtimeReadHint"],
  "approval-required": ["runtimeAsk", "runtimeAskHint"],
  "auto-accept-edits": ["runtimeEdit", "runtimeEditHint"],
  auto: ["runtimeAuto", "runtimeAutoHint"],
  "full-access": ["runtimeFull", "runtimeFullHint"],
} as const;

function ContextMenu({ label, trigger, children, disabled, describedBy }: {
  label: string; trigger: ReactNode; children: ReactNode; disabled: boolean; describedBy?: string | undefined;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={label} aria-describedby={describedBy} render={<Button size="xs" className={triggerStyle} disabled={disabled} />}>
        {trigger}<ChevronDown className="shrink-0" aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" align="start" sideOffset={5} className="z-20">
          <Menu.Popup aria-label={label} className={cn(popupStyle, "w-[min(304px,calc(100vw-24px))] p-1")}>{children}</Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function modelDisplay(model: ServerProviderModel) {
  return model.shortName ?? model.name;
}

function reasoningFor(model: ServerProviderModel | undefined) {
  return model?.capabilities?.optionDescriptors?.filter(option => option.type === "select").find(option => option.role === "reasoning");
}

function ModelPicker({ open, setOpen, providers, selection, onChange, disabled, loading }: {
  open: boolean;
  setOpen: (open: boolean) => void;
  providers: readonly ServerProvider[];
  selection: ModelSelection | undefined;
  onChange: (value: ModelSelection) => void;
  disabled: boolean;
  loading: boolean;
}) {
  const { t } = useTranslation("workbench");

  const [providerId, setProviderId] = useState("");
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const available = providers.filter(provider => readyModels(provider).length);
  const selectedProvider = available.find(provider => provider.instanceId === selection?.instanceId);
  const selectedModel = selectedProvider && readyModels(selectedProvider).find(model => model.slug === selection?.model);
  const viewed = available.find(provider => provider.instanceId === providerId) ?? selectedProvider ?? available[0];
  const descriptor = reasoningFor(selectedModel);
  const reasoning = descriptor?.options.find(choice => choice.id === selection?.options?.find(option => option.id === descriptor.id)?.value)
    ?? descriptor?.options.find(choice => choice.isDefault);
  const reasoningLabel = descriptor && reasoning && formatOptionValue(descriptor.id, reasoning.id, descriptor, t);
  const models = viewed ? readyModels(viewed).filter(model =>
    `${model.name} ${model.slug}`.toLowerCase().includes(search.trim().toLowerCase())) : [];

  function changeOption(id: string, value: string | boolean) {
    if (selection && !disabled) onChange(normalizeModelSelection({
      ...selection, options: mergeModelOptionSelection(selection.options, id, value),
    }, selectedModel));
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
    <Popover.Root open={open} onOpenChange={value => {
      if (value) { setProviderId(selection?.instanceId ?? ""); setSearch(""); }
      setOpen(value);
    }}>
      <Popover.Trigger aria-label={t("modelPicker")} render={<Button size="xs" disabled={disabled}
        className="h-7 min-w-0 rounded-full border border-hairline bg-elevated px-2.5 font-mono-code text-[11px] [&_svg]:size-3" />}>
        <Terminal aria-hidden="true" />
        <span className="truncate text-primary">{selectedModel && selectedProvider
          ? modelDisplay(selectedModel) : loading ? t("modelsLoading") : selection ? t("modelUnavailable") : t("noReadyModel")}</span>
        <span className="sr-only" aria-live="polite">{reasoningLabel}</span>
        {descriptor && <span data-i18n-preserve={reasoning?.label ? true : undefined} className="shrink-0">· {reasoningLabel ?? t("optionDefault")}</span>}
        <ChevronUp aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="end" sideOffset={8} className="z-20">
          <Popover.Popup initialFocus={input} className={cn(popupStyle, "w-[min(480px,calc(100vw-24px))]")}>
            <Popover.Title className="sr-only">{t("modelPicker")}</Popover.Title>
            {viewed ? (
              <div className="grid grid-cols-[100px_minmax(0,1fr)] divide-hairline sm:grid-cols-[100px_minmax(0,1fr)_122px]">
                <div className="space-y-0.5 p-1.5">
                  <p className="px-2 py-1 text-[11px] text-secondary">Provider</p>
                  {available.map(provider => (
                    <Button key={provider.instanceId} size="xs" aria-pressed={provider === viewed}
                      className="w-full justify-start aria-pressed:bg-active aria-pressed:text-primary"
                      onClick={() => { setProviderId(provider.instanceId); setSearch(""); }}>
                      <Terminal aria-hidden="true" /><span data-i18n-preserve className="truncate">{provider.displayName ?? provider.instanceId}</span>
                    </Button>
                  ))}
                </div>
                <div className="min-w-0 space-y-1.5 border-l border-hairline p-2">
                  <Input ref={input} aria-label={t("searchModels")} placeholder={t("searchModels")} value={search} onValueChange={setSearch}
                    className="h-7 w-full rounded-md border border-hairline bg-canvas px-2 text-xs placeholder:text-secondary" />
                  <div className="max-h-52 overflow-y-auto" aria-label={t("availableModels")}>
                    {models.map(model => {
                      const selected = selectedProvider === viewed && selectedModel === model;
                      return <Button key={model.slug} size="sm" aria-pressed={selected}
                        className="w-full justify-between px-2 text-left font-normal aria-pressed:bg-active aria-pressed:text-primary"
                        onClick={() => {
                          if (!selected) onChange(normalizeModelSelection(restoreModelOptions({ instanceId: viewed.instanceId, model: model.slug }), model));
                          if (!model.capabilities?.optionDescriptors?.length) setOpen(false);
                        }}>
                        <span data-i18n-preserve className="min-w-0 truncate">{modelDisplay(model)}</span>
                        {selected && <Check aria-hidden="true" />}
                      </Button>;
                    })}
                    {!models.length && <p className="px-2 py-1 text-xs text-secondary">{t("noModelMatch")}</p>}
                  </div>
                </div>
                <div className="col-span-2 border-t border-hairline p-2 sm:col-span-1 sm:border-t-0 sm:border-l">
                  {selectedProvider === viewed && selectedModel?.capabilities?.optionDescriptors?.map(option => {
                    const value = selection?.options?.find(entry => entry.id === option.id)?.value;
                    const label = option.type === "select" && option.role === "reasoning" ? t("reasoningEffort") : option.label;
                    return <div key={option.id} className="flex flex-wrap gap-1 sm:flex-col" aria-label={label}>
                      {option.type === "boolean"
                        ? <Button size="xs" role="switch" aria-checked={value === true} onClick={() => changeOption(option.id, value !== true)}>
                            <span data-i18n-preserve>{label}</span> · {value ? t("optionOn") : t("optionOff")}</Button>
                        : <><span data-i18n-preserve className="px-2 text-[11px] text-secondary">{label}</span>
                          {option.options.map(choice => <Button key={choice.id} size="xs" aria-pressed={value === choice.id}
                            className="justify-start aria-pressed:bg-active" onClick={() => { changeOption(option.id, choice.id); setOpen(false); }}>
                            <span data-i18n-preserve>{formatOptionValue(option.id, choice.id, option, t)}</span></Button>)}</>}
                    </div>;
                  })}
                </div>
              </div>
            ) : <p className="px-3 py-2 text-[12px] text-secondary">{t("noChatProvider")}</p>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function UnifiedComposer({ attachments, changeAttachments, thread, projectsRead, projects, project, slots, slotsLoading, onProject, onSlot, providers, providersLoading, selection, onSelection,
  prompt, onPrompt, action, tray, contextDisabled, sending, inputLocked, onEscape, onSubmit, message, worktreeIssue, mode, supported, allowed, onMode }: {
  attachments: AttachmentRef[];
  changeAttachments: (fn: (refs: AttachmentRef[]) => AttachmentRef[]) => void;
  thread: ThreadBinding | undefined;
  projectsRead: boolean;
  projects: readonly Project[];
  project: Project | undefined;
  slots: readonly WorktreeSlotView[];
  slotsLoading: boolean;
  onProject: (projectId: string | null) => void;
  onSlot: (worktreeId: string | null) => void;
  providers: readonly ServerProvider[];
  providersLoading: boolean;
  selection: ModelSelection | undefined;
  onSelection: (selection: ModelSelection) => void;
  prompt: string;
  onPrompt: (prompt: string) => void;
  action: (invert: boolean) => ComposerPrimaryActionProps;
  tray: ReactNode;
  contextDisabled: boolean;
  sending: boolean;
  inputLocked: boolean;
  onEscape: () => void;
  onSubmit: (invert: boolean, text?: string) => void;
  message: ReactNode;
  worktreeIssue: string;
  mode: RuntimeMode;
  supported: readonly RuntimeMode[];
  allowed: readonly RuntimeMode[];
  onMode: (mode: RuntimeMode) => void;

}) {
  const { t } = useTranslation("workbench");
  const upload = useAttachmentInput(attachments, changeAttachments, sending || inputLocked);
  const submit = (invert: boolean, text?: string) => { if (!upload.busy) onSubmit(invert, text); };
  const [policyOpen, setPolicyOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const files = useQuery({ ...filesQuery(project?.id ?? "", thread?.worktreeId ?? null, query ?? ""), enabled: !!project && query !== null });
  const issueId = useId();
  const chosen = slots.find(slot => slot.id === thread?.worktreeId);
  const preference = useDraftStore(state => state.followUpBehavior);
  const [invert, setInvert] = useState(false);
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

  return (
    <div {...upload.drag} className="mx-auto w-full max-w-[760px]">{upload.picker}
      <div aria-live="polite" className="mb-1 text-[12px] text-secondary empty:hidden">{message}</div>
      {worktreeIssue && <p id={issueId} role="alert" className="mb-2 rounded-md border border-hairline bg-surface px-3 py-2 text-[12px] text-amber">{worktreeIssue}</p>}
      {!providersLoading && selection && providers.some(p => p.instanceId === selection.instanceId && p.status === "ready") && !allowed.includes(mode) && <output className="mb-2 block text-xs text-amber">{chosen?.readonly
        ? t("readOnlyUnsupported") : t("permissionUnavailable")}</output>}
      <TiptapComposer {...upload.props} value={prompt} onChange={onPrompt} placeholder={project ? t("projectPrompt") : t("generalPrompt")}
        projectName={project?.name} queueTray={tray} disabled={sending || inputLocked} onEscape={onEscape}
        onSubmit={(_, inverted) => submit(!!inverted)} onQueryFiles={setQuery} onRetryFiles={() => void files.refetch()}
        fileState={!project ? { status: "unbound" } : files.isPending ? { status: "loading" } :
          files.isError ? { status: "error", message: files.error.message } : files.data.items.length ? { status: "ready", items: files.data.items } : { status: "empty" }}
        onSlashCommand={command => { if (command.id === "model") setModelOpen(true); else if (command.id === "compact") submit(false, command.name); }}
        footerRight={<><ModelPicker open={modelOpen} setOpen={setModelOpen} providers={providers} selection={selection} onChange={onSelection} disabled={sending || inputLocked} loading={providersLoading} />
          <Button type="button" size="xs" onClick={toggleFollowUp}>{t("followUpDefault", { mode: t(preference === "steer" ? "steer" : "queueAction") })}</Button></>}
        primaryAction={<ComposerPrimaryAction {...(upload.busy ? { mode: "blocked" as const } : action(invert))} type="button" onAction={submit} />} />
      <div className="flex min-h-8 min-w-0 flex-wrap items-center justify-between gap-2 px-1 pt-1.5 text-[11px] text-secondary">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ContextMenu label={t("switchProject")} disabled={contextDisabled} trigger={<><Folder className="shrink-0" aria-hidden="true" />
            <span data-i18n-preserve={project ? true : undefined} className="truncate">{project?.name ?? (thread?.projectId ? t("projectMissing") : t("chooseProject"))}</span></>}>
            <Menu.RadioGroup value={thread?.projectId ?? ""} onValueChange={value => onProject(value || null)}>
              <Menu.RadioItem className={itemStyle} value="">
                {t("noProject")} {!thread?.projectId && <Check className="size-3.5" aria-hidden="true" />}
              </Menu.RadioItem>
              {projects.filter(project => project.status === "active").map(option => (
                <Menu.RadioItem key={option.id} className={itemStyle} value={option.id}>
                  <span data-i18n-preserve className="truncate">{option.name}</span>
                  {thread?.projectId === option.id && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            {projectsRead && !projects.some(project => project.status === "active") && <p className="px-2.5 py-1 text-xs text-secondary">{t("noRegisteredProjects")}</p>}
          </ContextMenu>
          {project && <ContextMenu label={t("switchWorktree")} disabled={contextDisabled} describedBy={worktreeIssue ? issueId : undefined}
            trigger={<><GitBranch className="shrink-0" aria-hidden="true" /><span className="truncate font-mono-code">
              {worktreeIssue ? t("reselectWorktree") : chosen ? slotLabel(chosen, t) : thread?.worktreeId ? t("checkingWorktree") : t("directory")}</span></>}>
            <Menu.RadioGroup value={thread?.worktreeId ?? ""} onValueChange={value => onSlot(value || null)}>
              <Menu.RadioItem className={itemStyle} value="">
                <span className="min-w-0">
                  <span className="block">{t("directory")}</span>
                  <span className="block truncate font-mono-code text-[11px] text-secondary" title={project.workspaceRoot}>{project.workspaceRoot}</span>
                </span>
                {!thread?.worktreeId && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
              </Menu.RadioItem>
              {slots.map(slot => {
                const usable = usableSlot(slot, project);
                const path = `…/${slot.checkoutPath.split(/[\\/]/).at(-1)}`;
                return <Menu.RadioItem key={slot.id} className={cn(itemStyle, "data-disabled:text-secondary")}
                  disabled={!usable} value={slot.id}>
                  <span className="min-w-0">
                    <span className="block truncate font-mono-code" title={slot.id}>{slot.id.slice(0, 8)} · {slotLabel(slot, t)}</span>
                    <span className="block truncate font-mono-code text-[11px] text-secondary" title={slot.checkoutPath}>
                      {!usable ? t("invalidSlotPath", { path }) : slot.readonly ? t("readOnlySlotPath", { path }) : path}
                    </span>
                  </span>
                  {thread?.worktreeId === slot.id && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                </Menu.RadioItem>;
              })}
            </Menu.RadioGroup>
            {slotsLoading && <p className="px-2.5 py-1 text-xs text-secondary">{t("worktreesLoading")}</p>}
          </ContextMenu>}
        </div>
        <Popover.Root open={policyOpen && !contextDisabled && !sending} onOpenChange={setPolicyOpen}>
          <Popover.Trigger disabled={contextDisabled || sending} render={<Button size="xs" className={triggerStyle} />}>
            <Shield aria-hidden="true" /> {t("selectedPermission", { mode: t(permissionCopy[mode][0]) })} <ChevronDown aria-hidden="true" />
          </Popover.Trigger>
          <Popover.Portal><Popover.Positioner side="top" align="end" sideOffset={6} className="z-20">
            <Popover.Popup className={cn(popupStyle, "w-[min(280px,calc(100vw-24px))] p-2")}>
              <Popover.Title className="px-2 py-1 text-xs text-secondary">{t("runPermissions")}</Popover.Title>
              {chosen?.readonly && <p className="px-2 py-1 text-xs text-secondary">{t("readOnlySlot")}</p>}
              {supported.map(option => <Button key={option} disabled={!allowed.includes(option)}
                aria-pressed={mode === option} className="h-auto w-full justify-between px-2 py-1.5 text-left aria-pressed:bg-active"
                onClick={() => { if (!chosen?.readonly) onMode(option); setPolicyOpen(false); }}>
                <span><span className="block">{t(permissionCopy[option][0])}</span>
                  <span className="block text-xs font-normal text-secondary">{t(permissionCopy[option][1])}</span></span>
                {mode === option && <Check aria-hidden="true" />}
              </Button>)}
            </Popover.Popup>
          </Popover.Positioner></Popover.Portal>
        </Popover.Root>
      </div>
    </div>
  );
}
