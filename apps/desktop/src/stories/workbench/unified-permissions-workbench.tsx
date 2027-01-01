import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  delegationModes,
  getProviderSnapshotUnavailableReason,
  type AgentPreset,
  type ModelSelection,
  type RuntimeMode,
  type SaveAgentPresetBody,
  type SettingsSnapshot,
} from "@workloom/contracts";
import { useMemo, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PresetEditorView, PresetListView } from "@/components/workbench/execution-preset-editor";
import { MemberFollowUpPane, useMemberSubmissions } from "@/components/workbench/member-follow-up-pane";
import { UnifiedComposer } from "@/features/thread/composer";
import { inputPermissionLabel } from "@/features/thread/permission-copy";
import { ThreadSettings } from "@/features/thread/thread-settings";
import { cn } from "@/lib/cn";
import {
  buildPermissionPresetSummaries,
  CAPABILITY_PROFILES,
  createMemberScenarios,
  PERMISSION_FILES,
  PERMISSION_PRESETS,
  PERMISSION_PROJECTS,
  PERMISSION_PROVIDERS,
  PERMISSION_SKILLS,
  PERMISSION_SLOTS,
  validatePlannedResolution,
  withProviderCapabilityProfile,
  type CapabilityProfileKey,
  type MemberScenarioKey,
} from "./unified-permissions-fixtures";

export type PermissionStoryScenario =
  | "overview"
  | "main-composer"
  | "preset-follow"
  | "preset-reselect"
  | "legacy-partial"
  | "member-ceiling"
  | "readonly-unavailable"
  | "narrow";

export type PermissionStorySurface = "composer" | "preset" | "member";

export interface UnifiedPermissionsWorkbenchProps {
  readonly initialScenario?: PermissionStoryScenario;
  readonly initialSurface?: PermissionStorySurface;
  readonly initialMemberKey?: MemberScenarioKey;
  readonly initialPresetId?: string;
  readonly initialPresetView?: "list" | "editor";
  readonly initialMainInstanceId?: string;
  readonly initialMainMode?: RuntimeMode;
  readonly initialReadonlySlot?: boolean;
  readonly initialLongNames?: boolean;
  readonly initialCapabilityProfile?: CapabilityProfileKey;
}

const SCENARIO_OPTIONS: ReadonlyArray<{ value: PermissionStoryScenario; zh: string; en: string }> = [
  { value: "overview", zh: "三端同构总览", en: "Isomorphic overview" },
  { value: "main-composer", zh: "主输入框与切换实例", en: "Main composer & switch" },
  { value: "preset-follow", zh: "编辑预设 · 跟随父级", en: "Preset · follow parent" },
  { value: "preset-reselect", zh: "失效预设 · 需重选", en: "Preset · reselect required" },
  { value: "legacy-partial", zh: "旧部分审批转换", en: "Legacy partial approval" },
  { value: "member-ceiling", zh: "成员追问与上限", en: "Member follow-up & ceiling" },
  { value: "readonly-unavailable", zh: "只读与不可用保草稿", en: "Read-only & unavailable" },
  { value: "narrow", zh: "窄屏与长名称", en: "Narrow & long names" },
];

export function UnifiedPermissionsWorkbench(props: UnifiedPermissionsWorkbenchProps) {
  const { i18n, t } = useTranslation("workbench");
  const isEn = i18n.language.startsWith("en");
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
  const submissions = useMemberSubmissions();

  const [scenario, setScenario] = useState<PermissionStoryScenario>(props.initialScenario ?? "overview");
  const [surface, setSurface] = useState<PermissionStorySurface>(
    props.initialSurface
      ?? (props.initialScenario === "preset-follow" || props.initialScenario === "preset-reselect"
        ? "preset"
        : props.initialScenario === "legacy-partial" || props.initialScenario === "member-ceiling"
          ? "member"
          : "composer"),
  );

  // Main composer state
  const [mainSelection, setMainSelection] = useState<ModelSelection>(() => {
    const id = props.initialMainInstanceId
      ?? (props.initialScenario === "readonly-unavailable" ? "codex-offline" : "codex-main");
    const prov = PERMISSION_PROVIDERS.find(item => item.instanceId === id) ?? PERMISSION_PROVIDERS[0]!;
    return { instanceId: prov.instanceId, model: prov.models[0]?.slug ?? "gpt-5.4" };
  });
  const [mainDraft, setMainDraft] = useState(
    isEn
      ? "Review unified permission behavior across presets, composer, and member follow-ups."
      : "核对统一运行权限：编辑预设默认跟随父级，切换实例时保留这段草稿。",
  );
  const [mainModelOpen, setMainModelOpen] = useState(false);
  const [readonlySlot, setReadonlySlot] = useState(
    props.initialReadonlySlot ?? props.initialScenario === "readonly-unavailable",
  );
  const [projectDefaultMode] = useState<RuntimeMode>("full-access");
  const [explicitMainMode, setExplicitMainMode] = useState<RuntimeMode | undefined>(props.initialMainMode);
  const [changeCount, setChangeCount] = useState(0);
  const [lastPayload, setLastPayload] = useState<string>("");

  // Preset state
  const [presets, setPresets] = useState<readonly AgentPreset[]>(PERMISSION_PRESETS);
  const [presetView, setPresetView] = useState<"list" | "editor">(props.initialPresetView ?? "editor");
  const [editingPresetId, setEditingPresetId] = useState<string | undefined>(
    props.initialPresetId
      ?? (props.initialScenario === "preset-reselect"
        ? "preset-legacy-unknown"
        : props.initialScenario === "narrow"
          ? "preset-long-name"
          : "preset-frontend"),
  );
  const [creatingPreset, setCreatingPreset] = useState(false);
  const [duplicatingFromId, setDuplicatingFromId] = useState<string | undefined>();
  const [presetNotice, setPresetNotice] = useState<string>();

  // Member follow-up state
  const memberScenarios = useMemo(() => createMemberScenarios(), []);
  const [memberKey, setMemberKey] = useState<MemberScenarioKey>(
    props.initialMemberKey
      ?? (props.initialScenario === "legacy-partial" ? "legacy-converted" : "follow-parent-demo"),
  );
  const [memberSelections, setMemberSelections] = useState<Readonly<Record<string, ModelSelection>>>({});
  const [memberPickedIds, setMemberPickedIds] = useState<readonly string[]>([]);
  const [mockSendResult, setMockSendResult] = useState<"accept" | "reject">("accept");
  const [memberNotice, setMemberNotice] = useState<string>();

  const longNames = props.initialLongNames ?? props.initialScenario === "narrow";
  const activeProject = PERMISSION_PROJECTS[longNames ? 1 : 0]!;
  const activeSlot = PERMISSION_SLOTS[readonlySlot ? 1 : 0]!;
  const [capabilityProfile, setCapabilityProfile] = useState<CapabilityProfileKey>(props.initialCapabilityProfile ?? "full-5");
  const liveProviders = useMemo(
    () => withProviderCapabilityProfile(PERMISSION_PROVIDERS, "codex-main", capabilityProfile),
    [capabilityProfile],
  );
  const activeProvider = liveProviders.find(item => item.instanceId === mainSelection.instanceId);
  const providerUnavailable = !activeProvider || !!getProviderSnapshotUnavailableReason(activeProvider);
  const mainSupported = activeProvider ? delegationModes(activeProvider) : [];
  const mainAllowed = providerUnavailable
    ? []
    : readonlySlot
      ? mainSupported.filter(mode => mode === "read-only")
      : mainSupported;
  const mainMode: RuntimeMode = readonlySlot && mainAllowed.includes("read-only")
    ? "read-only"
    : explicitMainMode ?? projectDefaultMode;
  const mainExplicit = explicitMainMode !== undefined && explicitMainMode !== projectDefaultMode;
  const mainModeUnsupported = !providerUnavailable && !mainAllowed.includes(mainMode);

  const presetSummaries = useMemo(
    () => buildPermissionPresetSummaries(presets, liveProviders),
    [presets, liveProviders],
  );
  const selectedMemberBundle = memberScenarios.find(item => item.key === memberKey) ?? memberScenarios[0]!;
  const threadSettings = useMemo<SettingsSnapshot["settings"]>(() => ({
    defaultRuntimeMode: "approval-required",
    defaultCrewId: null,
    defaultModelSelection: null,
    providerModelPreferences: {},
    projectOverrides: {
      [activeProject.id]: { defaultRuntimeMode: projectDefaultMode },
    },
  } as SettingsSnapshot["settings"]), [activeProject.id, projectDefaultMode]);

  const planned = mainAllowed.includes(mainMode)
    ? validatePlannedResolution({
        instanceId: mainSelection.instanceId,
        model: mainSelection.model,
        cwd: activeSlot.checkoutPath,
        runtimeMode: mainMode,
        ceilingMode: readonlySlot ? "read-only" : undefined,
      })
    : undefined;

  function applyScenario(next: PermissionStoryScenario) {
    setScenario(next);
    setPresetNotice(undefined);
    setCreatingPreset(false);
    setDuplicatingFromId(undefined);
    if (next === "main-composer") {
      setSurface("composer");
      setReadonlySlot(false);
      setMainSelection({ instanceId: "codex-main", model: "gpt-5.4" });
      setExplicitMainMode(undefined);
    } else if (next === "preset-follow") {
      setSurface("preset");
      setPresetView("editor");
      setEditingPresetId("preset-frontend");
    } else if (next === "preset-reselect") {
      setSurface("preset");
      setPresetView("editor");
      setEditingPresetId("preset-legacy-unknown");
    } else if (next === "legacy-partial") {
      setSurface("member");
      setMemberKey("legacy-converted");
    } else if (next === "member-ceiling") {
      setSurface("member");
      setMemberKey("follow-parent-demo");
    } else if (next === "readonly-unavailable") {
      setSurface("composer");
      setReadonlySlot(true);
      setMainSelection({ instanceId: "codex-offline", model: "gpt-5.4" });
    } else if (next === "narrow") {
      setSurface("preset");
      setPresetView("editor");
      setEditingPresetId("preset-long-name");
    }
  }

  async function handleSavePreset(body: SaveAgentPresetBody): Promise<AgentPreset> {
    const existing = body.id ? presets.find(item => item.id === body.id) : undefined;
    const now = new Date().toISOString();
    const resolvedMode = body.runtimeMode === null
      ? undefined
      : body.runtimeMode !== undefined
        ? body.runtimeMode
        : existing?.runtimeMode;
    const saved: AgentPreset = {
      id: body.id ?? `preset-copy-${presets.length + 1}`,
      name: body.name,
      description: body.description,
      selection: body.selection,
      ...(resolvedMode !== undefined && { runtimeMode: resolvedMode }),
      ...(body.skills && { skills: body.skills }),
      ...(body.prompt && { prompt: body.prompt }),
      ...(body.refs && { refs: body.refs }),
      projectId: body.projectId ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    setPresets(prev => {
      const exists = prev.some(item => item.id === saved.id);
      return exists ? prev.map(item => (item.id === saved.id ? saved : item)) : [saved, ...prev];
    });
    setChangeCount(count => count + 1);
    setLastPayload(`PUT /api/presets · runtimeMode=${body.runtimeMode === null ? "null" : body.runtimeMode ?? "(omitted)"}`);
    setPresetNotice(
      isEn
        ? `Saved “${saved.name}” (${saved.runtimeMode ? inputModeText(saved.runtimeMode, t) : t("policyFollowParent")})`
        : `已保存「${saved.name}」（${saved.runtimeMode ? inputModeText(saved.runtimeMode, t) : t("policyFollowParent")}）`,
    );
    setEditingPresetId(saved.id);
    setCreatingPreset(false);
    setDuplicatingFromId(undefined);
    return saved;
  }

  const showAll = scenario === "overview";
  const surfaceControl = (
    <SegmentedControl
      size="sm"
      aria-label={isEn ? "Surface" : "界面"}
      value={surface}
      onValueChange={setSurface}
      options={[
        { value: "composer", label: isEn ? "Composer" : "主输入框" },
        { value: "preset", label: isEn ? "Preset" : "编辑预设" },
        { value: "member", label: isEn ? "Member" : "成员追问" },
      ]}
    />
  );

  const composerSection = (
    <section
      aria-label={isEn ? "Main composer" : "主输入框"}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-lg border border-hairline bg-surface p-3 sm:p-4",
        !showAll && surface !== "composer" && "hidden",
        showAll && surface !== "composer" && "hidden lg:flex",
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-primary">{isEn ? "Main composer" : "主输入框"}</h2>
          <p className="text-xs text-secondary">
            {isEn
              ? "Standard shield menu · project default vs explicit request."
              : "唯一盾牌标准 · 区分项目默认与本次显式选择。"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={mainExplicit ? "neutral" : "sage"}>
            {t(mainExplicit ? "policyExplicitBadge" : "policyInheritedBadge")}
          </Badge>
          {readonlySlot && <Badge tone="amber">{isEn ? "Read-only" : "只读槽位"}</Badge>}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-y border-hairline py-2 text-xs text-secondary">
        <span className="shrink-0">{isEn ? "Instance:" : "实例："}</span>
        <div className="flex flex-wrap gap-1">
          {liveProviders.map(prov => {
            const active = prov.instanceId === mainSelection.instanceId;
            return (
              <Button
                key={prov.instanceId}
                size="xs"
                variant={active ? "secondary" : "ghost"}
                aria-pressed={active}
                onClick={() => {
                  setMainSelection({ instanceId: prov.instanceId, model: prov.models[0]?.slug ?? "gpt-5.4" });
                }}
              >
                {prov.displayName}
              </Button>
            );
          })}
        </div>
        <Button
          size="xs"
          variant={readonlySlot ? "outline" : "ghost"}
          aria-pressed={readonlySlot}
          className="ml-auto"
          onClick={() => setReadonlySlot(prev => !prev)}
        >
          {readonlySlot
            ? (isEn ? "Switch to writable" : "切回可写")
            : (isEn ? "Test read-only slot" : "模拟只读槽位")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 pb-1 text-xs text-secondary">
        <span className="shrink-0">{isEn ? "Codex capabilities:" : "同实例能力（Codex）："}</span>
        <fieldset className="flex flex-wrap gap-1 border-0 p-0 m-0" aria-label={isEn ? "Simulated Codex capabilities" : "模拟 Codex 实例能力"}>
          {CAPABILITY_PROFILES.map(profile => {
            const active = profile.key === capabilityProfile;
            return (
              <Button
                key={profile.key}
                size="xs"
                variant={active ? "secondary" : "ghost"}
                aria-pressed={active}
                onClick={() => setCapabilityProfile(profile.key)}
              >
                {isEn ? profile.labelEn : profile.labelZh}
              </Button>
            );
          })}
        </fieldset>
      </div>

      {mainModeUnsupported && (
        <p role="alert" className="text-xs text-amber">
          {t("policyModeUnsupportedDraft", { mode: inputModeText(mainMode, t) })}
        </p>
      )}
      {providerUnavailable && (
        <p role="alert" className="text-xs text-amber">
          {isEn
            ? "Selected instance is offline. Draft is preserved — pick another instance or switch back."
            : "当前实例离线。草稿已保留，不会自动换驱动或提高权限。"}
        </p>
      )}

      <ThreadSettings.Provider value={threadSettings}>
        <UnifiedComposer
          editor={{
            inputId: "p34-main-message-input",
            value: mainDraft,
            initialText: mainDraft,
            projectName: activeProject.name,
            fileState: { status: "ready", items: PERMISSION_FILES },
            onChange: text => setMainDraft(text),
            onSubmit: submission => {
              setLastPayload(`POST /api/threads/send · runtimeMode=${mainMode} · ${submission.prompt.slice(0, 18)}`);
            },
          }}
          picker={{
            providers: liveProviders,
            selection: mainSelection,
            open: mainModelOpen,
            setOpen: setMainModelOpen,
            onChange: setMainSelection,
            disabled: false,
            loading: false,
            capabilities: { preference: "queue", restore: value => value },
          }}
          primary={{
            mode: providerUnavailable || mainModeUnsupported || !mainDraft.trim() ? "blocked" : "send",
            blockedReason: providerUnavailable
              ? (isEn ? "Instance unavailable" : "实例不可用")
              : mainModeUnsupported
                ? (isEn ? "Mode unsupported on this instance" : "当前实例不支持所选档位")
                : undefined,
          }}
          context={{
            project: activeProject,
            projects: PERMISSION_PROJECTS,
            projectsRead: true,
            selectedProjectId: activeProject.id,
            slots: PERMISSION_SLOTS,
            slotsLoading: false,
            selectedSlotId: activeSlot.id,
            contextDisabled: false,
            sending: false,
            mode: mainMode,
            supported: mainSupported,
            allowed: mainAllowed,
            permissionMenu: {
              baseline: projectDefaultMode,
              projectDefault: true,
              explicitSelected: mainExplicit,
              effectiveMode: planned?.resolvedPolicy?.runtimeMode,
              showSameSelectionHint: true,
            },
            onProject: () => {},
            onSlot: slotId => setReadonlySlot(slotId === "slot-readonly"),
            onMode: nextMode => {
              if (nextMode === mainMode) return;
              setExplicitMainMode(nextMode);
              setChangeCount(count => count + 1);
              setLastPayload(`composer.mode=${nextMode} (${nextMode === projectDefaultMode ? "inherited" : "explicit"})`);
            },
          }}
        />
      </ThreadSettings.Provider>
    </section>
  );

  const presetSection = (
    <section
      aria-label={isEn ? "Preset editor" : "编辑预设"}
      className={cn(
        "flex min-h-[380px] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-hairline bg-surface",
        !showAll && surface !== "preset" && "hidden",
        showAll && surface !== "preset" && "hidden lg:flex",
      )}
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-primary">{isEn ? "Presets & editor" : "编辑预设 · 执行配置"}</h2>
          <p className="text-xs text-secondary">
            {isEn
              ? "Reuses the same shield menu with Follow parent; no bypass toggle."
              : "同款盾牌加「默认 · 跟随父级」，无独立免审批开关。"}
          </p>
        </div>
        <SegmentedControl
          size="sm"
          aria-label={isEn ? "Preset view" : "预设视图"}
          value={presetView}
          onValueChange={next => {
            setPresetView(next);
            if (next === "list") {
              setCreatingPreset(false);
              setDuplicatingFromId(undefined);
            }
          }}
          options={[
            { value: "list", label: isEn ? "List" : "列表" },
            { value: "editor", label: isEn ? "Editor" : "编辑" },
          ]}
        />
      </header>
      {presetNotice && (
        <output className="shrink-0 border-b border-hairline bg-canvas px-4 py-1.5 text-xs text-secondary">
          {presetNotice}
        </output>
      )}
      {presetView === "list" ? (
        <PresetListView
          picked={presets
            .filter(item => memberPickedIds.includes(item.id))
            .map(item => presetSummaries.find(summary => summary.id === item.id)!)
            .filter(Boolean)}
          onTogglePick={id => setMemberPickedIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]))}
          onInsertPicked={() => {}}
          onSavePicked={() => {}}
          presets={presets}
          presetSummaries={presetSummaries}
          providers={liveProviders}
          projects={PERMISSION_PROJECTS}
          activeMainPresetId="preset-frontend"
          onCreateNew={() => {
            setCreatingPreset(true);
            setDuplicatingFromId(undefined);
            setEditingPresetId(undefined);
            setPresetView("editor");
          }}
          onEditPreset={id => {
            setCreatingPreset(false);
            setDuplicatingFromId(undefined);
            setEditingPresetId(id);
            setPresetView("editor");
          }}
          onDuplicatePreset={id => {
            setCreatingPreset(true);
            setDuplicatingFromId(id);
            setEditingPresetId(undefined);
            setPresetView("editor");
          }}
          onInsertPresetMention={() => {}}
        />
      ) : (
        <PresetEditorView
          key={`${creatingPreset ? "new" : editingPresetId ?? "blank"}:${duplicatingFromId ?? ""}`}
          presets={presets}
          presetSummaries={presetSummaries}
          providers={liveProviders}
          projects={PERMISSION_PROJECTS}
          activeProjectId={activeProject.id}
          defaultSelection={{ instanceId: "codex-main", model: "gpt-5.4" }}
          availableSkills={PERMISSION_SKILLS}
          availableFiles={PERMISSION_FILES}
          initialPresetId={editingPresetId}
          initialCreate={creatingPreset}
          initialDuplicateFromId={duplicatingFromId}
          onSavePreset={handleSavePreset}
          onDeletePreset={async presetId => {
            setPresets(prev => prev.filter(item => item.id !== presetId));
            setPresetView("list");
          }}
          onBack={() => setPresetView("list")}
        />
      )}
    </section>
  );

  const memberSection = (
    <section
      aria-label={isEn ? "Member follow-up" : "成员追问"}
      className={cn(
        "flex min-h-[520px] min-w-0 flex-col overflow-hidden rounded-lg border border-hairline bg-surface",
        showAll && "lg:sticky lg:top-3 lg:h-[calc(100vh-116px)] lg:min-h-[640px]",
        !showAll && surface !== "member" && "hidden",
        showAll && surface !== "member" && "hidden lg:flex",
      )}
    >
      <header className="shrink-0 space-y-2 border-b border-hairline px-4 py-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-medium text-primary">{isEn ? "Member follow-up" : "成员追问"}</h2>
            <p className="text-xs text-secondary">
              {isEn
                ? "Consumes Host-resolved effectiveRuntimeMode, ceilingRuntimeMode, allowedRuntimeModes, and blockedReason (fixture-simulated, pending Host wiring)."
                : "直接消费 Host 已解析的有效档位、上限、允许集合与阻断原因，不在面板内计算或降档（夹具模拟，待接 Host）。"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-xs text-secondary">
            <span>{isEn ? "Mock send:" : "模拟提交："}</span>
            <SegmentedControl
              size="sm"
              aria-label={isEn ? "Mock send outcome" : "模拟提交结果"}
              value={mockSendResult}
              onValueChange={setMockSendResult}
              options={[
                { value: "accept", label: isEn ? "Accept" : "受理" },
                { value: "reject", label: isEn ? "Fail" : "失败" },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {memberScenarios.map(item => (
            <Button
              key={item.key}
              size="xs"
              variant={item.key === memberKey ? "secondary" : "ghost"}
              aria-pressed={item.key === memberKey}
              onClick={() => {
                setMemberKey(item.key);
                setMemberNotice(undefined);
              }}
            >
              {isEn ? item.labelEn : item.labelZh}
            </Button>
          ))}
        </div>
      </header>
      {memberNotice && (
        <output className="shrink-0 border-b border-hairline bg-canvas px-4 py-1.5 text-xs text-secondary">
          {memberNotice}
        </output>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <MemberFollowUpPane
          key={selectedMemberBundle.key}
          submissions={submissions}
          switchedSelection={memberSelections[selectedMemberBundle.task.childThreadId]}
          onSelection={selection =>
            setMemberSelections(prev => ({ ...prev, [selectedMemberBundle.task.childThreadId]: selection }))
          }
          evidence={null}
          headerSlot={null}
          returnFile={undefined}
          onSource={undefined}
          onReturnFile={() => {}}
          onBack={() => setSurface("composer")}
          project={activeProject}
          providers={liveProviders}
          results={{ [selectedMemberBundle.task.id]: selectedMemberBundle.result }}
          conversations={{ [selectedMemberBundle.task.childThreadId]: selectedMemberBundle.view }}
          requests={[]}
          selected={selectedMemberBundle.task}
          selectedMember={selectedMemberBundle.member}
          followUpPolicy={selectedMemberBundle.followUpPolicy}
          dock={null}
          onFollowUp={async command => {
            if (mockSendResult === "reject") {
              setMemberNotice(t("policySendFailedKept"));
              setLastPayload(`followUp REJECTED · mode=${command.runtimeMode ?? "(follow parent)"} · draft & choice kept`);
              return false;
            }
            const resolvedFollow = selectedMemberBundle.followUpPolicy.status === "ready"
              ? selectedMemberBundle.followUpPolicy.effectiveRuntimeMode
              : undefined;
            setChangeCount(count => count + 1);
            setMemberNotice(
              command.runtimeMode
                ? t("policyAcceptedRestored", { mode: inputModeText(command.runtimeMode, t) })
                : resolvedFollow
                  ? t("policyAcceptedFollowRestored", { mode: inputModeText(resolvedFollow, t) })
                  : t("policyFollowParent"),
            );
            setLastPayload(
              `followUp · mode=${command.runtimeMode ?? "(follow parent)"} · delivery=${command.deliveryMode ?? "queue"}`,
            );
            return { inputId: `accepted-${Date.now()}` };
          }}
        />
      </div>
    </section>
  );

  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <main className="flex min-h-screen flex-col bg-canvas text-primary">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-primary">
                {isEn ? "Unified runtime access · P3.4" : "统一运行权限 · P3.4"}
              </h1>
              <Badge tone="neutral">{isEn ? "Storybook" : "同构评审"}</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-[200px] max-w-full">
                <Select
                  size="sm"
                  aria-label={isEn ? "Scenario" : "评审场景"}
                  value={scenario}
                  onValueChange={applyScenario}
                  options={SCENARIO_OPTIONS.map(item => ({ value: item.value, label: isEn ? item.en : item.zh }))}
                />
              </div>
              <div className={cn(showAll ? "lg:hidden" : "block")}>{surfaceControl}</div>
            </div>
          </header>

          <output
            className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline bg-canvas px-4 py-1.5 text-xs text-secondary"
          >
            <span>
              {isEn ? "Main source:" : "主输入来源："}{" "}
              <strong className="font-medium text-primary">
                {t(mainExplicit ? "policyExplicitBadge" : "policyInheritedBadge")}
              </strong>
            </span>
            <span>
              {isEn ? "Planned:" : "拟生效："}{" "}
              <strong className="font-medium text-primary">
                {planned?.resolvedPolicy ? inputModeText(planned.resolvedPolicy.runtimeMode, t) : (isEn ? "Blocked" : "已阻断")}
              </strong>
            </span>
            <span>
              {isEn ? "Changes:" : "权限变更："}{" "}
              <strong className="font-medium text-primary" data-testid="permission-change-count">
                {changeCount}
              </strong>
            </span>
            {lastPayload && (
              <span data-i18n-preserve className="ml-auto truncate font-mono-code text-[11px] text-muted">
                {lastPayload}
              </span>
            )}
          </output>

          <div
            className={cn(
              "mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3 p-3 sm:p-4",
              showAll && "lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-start",
            )}
          >
            {showAll ? (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-3 lg:h-[calc(100vh-116px)] lg:min-h-[640px]">
                  {composerSection}
                  {presetSection}
                </div>
                {memberSection}
              </>
            ) : (
              <div className="mx-auto flex w-full max-w-[920px] min-w-0 flex-1 flex-col gap-3">
                {composerSection}
                {presetSection}
                {memberSection}
              </div>
            )}
          </div>
        </main>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

function inputModeText(mode: RuntimeMode, t: TFunction<"workbench">): string {
  return t(inputPermissionLabel(mode, true));
}
