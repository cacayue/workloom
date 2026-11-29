import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import {
  ArrowUp, Check, ChevronDown, ChevronUp, Folder, GitBranch, LoaderCircle, Paperclip, Shield, Square, Terminal,
} from "lucide-react";
import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import type { ModelSelection, Project, ServerProvider, ServerProviderModel, ThreadBinding, WorktreeSlotView } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { readyModels, slotLabel, usableSlot } from "./composer-options";

const popupStyle = "max-h-[var(--available-height)] overflow-auto rounded-lg border border-hairline bg-surface text-primary shadow-[var(--popover-shadow)]";
const itemStyle = "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] data-highlighted:bg-hover";
const triggerStyle = "h-6 min-w-0 rounded-md px-1.5 font-normal [&_svg]:size-3.5";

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

function ModelPicker({ providers, selection, onChange, disabled, loading }: {
  providers: readonly ServerProvider[];
  selection: ModelSelection | undefined;
  onChange: (value: ModelSelection) => void;
  disabled: boolean;
  loading: boolean;
}) {
  const [open, setOpen] = useState(false);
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
  const models = viewed ? readyModels(viewed).filter(model =>
    `${model.name} ${model.slug}`.toLowerCase().includes(search.trim().toLowerCase())) : [];

  return (
    <Popover.Root open={open} onOpenChange={value => {
      if (value) { setProviderId(selection?.instanceId ?? ""); setSearch(""); }
      setOpen(value);
    }}>
      <Popover.Trigger aria-label="选择 Provider 与模型" render={<Button size="xs" disabled={disabled}
        className="h-7 min-w-0 rounded-full border border-hairline bg-elevated px-2.5 font-mono-code text-[11px] [&_svg]:size-3" />}>
        <Terminal aria-hidden="true" />
        <span className="truncate text-primary">{selectedModel && selectedProvider
          ? modelDisplay(selectedModel) : loading ? "读取模型…" : selection ? "模型不可用" : "无就绪模型"}</span>
        {descriptor && <span className="shrink-0">· {reasoning?.label ?? "默认"}</span>}
        <ChevronUp aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="end" sideOffset={8} className="z-20">
          <Popover.Popup initialFocus={input} className={cn(popupStyle, "w-[min(480px,calc(100vw-24px))]")}>
            <Popover.Title className="sr-only">选择 Provider 与模型</Popover.Title>
            {viewed ? (
              <div className="grid grid-cols-[100px_minmax(0,1fr)] divide-hairline sm:grid-cols-[100px_minmax(0,1fr)_122px]">
                <div className="space-y-0.5 p-1.5">
                  <p className="px-2 py-1 text-[11px] text-secondary">Provider</p>
                  {available.map(provider => (
                    <Button key={provider.instanceId} size="xs" aria-pressed={provider === viewed}
                      className="w-full justify-start aria-pressed:bg-active aria-pressed:text-primary"
                      onClick={() => { setProviderId(provider.instanceId); setSearch(""); }}>
                      <Terminal aria-hidden="true" /><span className="truncate">{provider.displayName ?? provider.instanceId}</span>
                    </Button>
                  ))}
                </div>
                <div className="min-w-0 space-y-1.5 border-l border-hairline p-2">
                  <Input ref={input} aria-label="搜索模型" placeholder="搜索模型" value={search} onValueChange={setSearch}
                    className="h-7 w-full rounded-md border border-hairline bg-canvas px-2 text-xs placeholder:text-secondary" />
                  <div className="max-h-52 overflow-y-auto" aria-label="可用模型">
                    {models.map(model => {
                      const selected = selectedProvider === viewed && selectedModel === model;
                      return <Button key={model.slug} size="sm" aria-pressed={selected}
                        className="w-full justify-between px-2 text-left font-normal aria-pressed:bg-active aria-pressed:text-primary"
                        onClick={() => {
                          if (!selected) onChange({ instanceId: viewed.instanceId, model: model.slug });
                          if (!reasoningFor(model)?.options.length) setOpen(false);
                        }}>
                        <span className="min-w-0 truncate">{modelDisplay(model)}</span>
                        {selected && <Check aria-hidden="true" />}
                      </Button>;
                    })}
                    {!models.length && <p className="px-2 py-1 text-xs text-secondary">无匹配模型</p>}
                  </div>
                </div>
                <div className="col-span-2 border-t border-hairline p-2 sm:col-span-1 sm:border-t-0 sm:border-l">
                  {selectedProvider === viewed && descriptor && descriptor.options.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 sm:flex-col sm:items-stretch" aria-label="推理档位">
                      <span className="px-2 pb-0.5 text-[11px] text-secondary">推理档位</span>
                      {descriptor.options.map(choice => <Button key={choice.id} size="xs" aria-pressed={reasoning?.id === choice.id}
                        className="justify-start aria-pressed:bg-active aria-pressed:text-primary" onClick={() => {
                          if (selectedModel) onChange({ instanceId: viewed.instanceId, model: selectedModel.slug,
                            options: [{ id: descriptor.id, value: choice.id }] });
                          setOpen(false);
                        }}>{choice.label}</Button>)}
                    </div>
                  )}
                </div>
              </div>
            ) : <p className="px-3 py-2 text-[12px] text-secondary">没有可用于对话的 Provider，请检查 Provider 状态。</p>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function UnifiedComposer({ thread, projects, project, slots, slotsLoading, onProject, onSlot, providers, providersLoading, selection, onSelection,
  prompt, onPrompt, canSend, contextDisabled, sending, inputLocked, runState, stopping, onCancel, onSubmit, message, worktreeIssue, readOnly, inputRef }: {
  thread: ThreadBinding | undefined;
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
  canSend: boolean;
  contextDisabled: boolean;
  sending: boolean;
  inputLocked: boolean;
  runState: "queued" | "running" | undefined;
  stopping: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  message: string;
  worktreeIssue: string;
  readOnly: boolean;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const issueId = useId();
  const chosen = slots.find(slot => slot.id === thread?.worktreeId);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSend) onSubmit();
  }

  return (
    <div className="mx-auto w-full max-w-[760px]">
      <div aria-live="polite" className="mb-1 text-[12px] text-secondary empty:hidden">{message}</div>
      {worktreeIssue && <p id={issueId} role="alert" className="mb-2 rounded-md border border-hairline bg-surface px-3 py-2 text-[12px] text-amber">{worktreeIssue}</p>}
      <form aria-label="统一对话输入框" onSubmit={submit}
        className="rounded-composer border border-hairline bg-surface p-2.5 focus-within:border-strong motion-safe:transition-colors">
        <textarea ref={inputRef} aria-label="消息" placeholder={project ? "输入开发指令或问题…" : "输入任何问题或需求…"} rows={2} value={prompt} readOnly={sending || inputLocked}
          onChange={event => onPrompt(event.target.value)}
          onKeyDown={event => {
            if (event.key !== "Enter" || event.shiftKey || event.altKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            event.preventDefault();
            if (!event.repeat) event.currentTarget.form?.requestSubmit();
          }}
          className="block field-sizing-content max-h-[min(32dvh,224px)] min-h-12 w-full resize-none bg-transparent px-1 text-[13px]/relaxed placeholder:text-muted focus-visible:outline-none"
        />
        <div className="flex items-center justify-between gap-2 px-0.5 pt-1.5">
          <span className="grid size-7 shrink-0 place-items-center text-muted" title="附件暂未开放" aria-label="附件暂未开放" role="img">
            <Paperclip className="size-[15px]" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 items-center gap-1.5">
            <ModelPicker providers={providers} selection={selection} onChange={onSelection} disabled={sending || inputLocked} loading={providersLoading} />
            {runState ? (
              <Button type="button" variant="ink" size="icon" disabled={stopping || runState === "queued"}
                className="size-7 rounded-full [&_svg]:size-3.5" aria-label={stopping ? "正在停止" : runState === "queued" ? "排队中" : "停止运行"}
                onClick={onCancel}>
                {stopping || runState === "queued" ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Square className="fill-current" aria-hidden="true" />}
              </Button>
            ) : (
              <Button type="submit" variant={canSend ? "ink" : "ghost"} size="icon" aria-label="发送" title="发送（Enter）"
                className={cn("size-7 rounded-full [&_svg]:size-4", !canSend && "bg-elevated")} disabled={!canSend}>
                {sending ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
              </Button>
            )}
          </div>
        </div>
      </form>
      <div className="flex min-h-8 items-center justify-between gap-2 px-1 pt-1.5 text-[11px] text-secondary">
        <div className="flex min-w-0 items-center gap-1.5">
          <ContextMenu label="切换项目" disabled={contextDisabled} trigger={<><Folder className="shrink-0" aria-hidden="true" />
            <span className="truncate">{project?.name ?? (thread?.projectId ? "项目不可用" : "无项目")}</span></>}>
            <Menu.Item className={itemStyle} onClick={() => onProject(null)}>
              自由对话 {!thread?.projectId && <Check className="size-3.5" aria-label="已选中" />}
            </Menu.Item>
            {projects.filter(project => project.status === "active").map(option => (
              <Menu.Item key={option.id} className={itemStyle} onClick={() => onProject(option.id)}>
                <span className="truncate">{option.name}</span>
                {thread?.projectId === option.id && <Check className="size-3.5 shrink-0" aria-label="已选中" />}
              </Menu.Item>
            ))}
            {!projects.some(project => project.status === "active") && <p className="px-2.5 py-1 text-xs text-secondary">暂无已登记项目</p>}
          </ContextMenu>
          {project && <ContextMenu label="切换 Worktree" disabled={contextDisabled} describedBy={worktreeIssue ? issueId : undefined}
            trigger={<><GitBranch className="shrink-0" aria-hidden="true" /><span className="truncate font-mono-code">
              {worktreeIssue ? "重新选择 Worktree" : chosen ? slotLabel(chosen) : thread?.worktreeId ? "核对 Worktree…" : "项目目录"}</span></>}>
            <Menu.Item className={itemStyle} onClick={() => onSlot(null)}>
              <span className="min-w-0">
                <span className="block">项目目录</span>
                <span className="block truncate font-mono-code text-[11px] text-secondary" title={project.workspaceRoot}>{project.workspaceRoot}</span>
              </span>
              {!thread?.worktreeId && <Check className="size-3.5 shrink-0" aria-label="已选中" />}
            </Menu.Item>
            {slots.map(slot => {
              const usable = usableSlot(slot, project);
              return <Menu.Item key={slot.id} className={cn(itemStyle, "data-disabled:text-secondary")}
                disabled={!usable} onClick={() => onSlot(slot.id)}>
                <span className="min-w-0">
                  <span className="block truncate font-mono-code" title={slot.id}>{slot.id.slice(0, 8)} · {slotLabel(slot)}</span>
                  <span className="block truncate font-mono-code text-[11px] text-secondary" title={slot.checkoutPath}>
                    {!usable ? "槽位已失效 · " : slot.readonly ? "只读 · " : ""}…/{slot.checkoutPath.split(/[\\/]/).at(-1)}
                  </span>
                </span>
                {thread?.worktreeId === slot.id && <Check className="size-3.5 shrink-0" aria-label="已选中" />}
              </Menu.Item>;
            })}
            {slotsLoading && <p className="px-2.5 py-1 text-xs text-secondary">正在读取 Worktree…</p>}
          </ContextMenu>}
        </div>
        {readOnly && <span className="flex shrink-0 items-center gap-1 px-1.5 font-mono-code">
          <Shield className="size-3" aria-hidden="true" /> Read only
        </span>}
      </div>
    </div>
  );
}
