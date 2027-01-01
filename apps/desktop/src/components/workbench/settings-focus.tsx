import { useUiStore } from "@/stores/ui-store";
import { instanceLabel } from "@/lib/provider-label";
import { MotionMenuHighlight } from "@/components/ui/motion";
import {ModelPreferences, type SavedPreferences} from "./settings-model-picker";
import { Input } from "@base-ui/react/input";
import {
  Bot,
  FolderGit2,
  HardDrive,
  Keyboard,
  RotateCcw,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { SettingsDiagnosticBanner } from "@/components/ui/settings-primitives";
import { cn } from "@/lib/cn";
import { SettingsGeneralSection } from "./settings-general-section";
import { SettingsKeybindingsSection, useShortcutLabels } from "./settings-keybindings-section";
import { SettingsProvidersSection } from "./settings-providers-section";
import { SettingsSystemSection } from "./settings-system-section";
import {
  DEFAULT_GENERAL_SETTINGS,
  type GeneralSettingsEnvLocks,
  type GeneralSettingsState,
  type ProvidersSettingsState,
  type SettingsDiagnosticState,
  type SettingsPageCallbacks,
  type SettingsSectionId,
  type SystemSettingsState,
  type WorkspacePolicyState,
  type WorkspaceProjectAsset,
} from "./settings-types";
import { SettingsWorkspaceSection, type SettingsWorkspaceSectionProps } from "./settings-workspace-section";

const SETTINGS_NAV_SECTIONS = [
  {
    id: "general",
    labels: [
      "generalAppearanceGroup", "language", "theme",
      "generalConversationGroup", "crewRoutingTitle", "generalFollowUpTitle", "generalContinueRestartTitle",
      "generalCollapseRepliesTitle", "generalSidebarGroup", "generalProjectSortTitle",
      "generalGroupRunningTitle", "aboutProduct", "checkUpdates",
      "restoreGeneralDefaults", "sortNameAsc", "sortPinnedRecent",
      "sortRecent",
    ],
    labelKey: "sectionGeneral",
    icon: Settings2,
    keywords: [
      "general", "通用", "language", "语言", "theme", "主题", "外观", "重启", "对话", "运行", "发送", "回复", "light", "dark",
      "steer", "queue", "插话", "排队", "restart", "续跑", "collapse", "折叠", "sidebar", "侧栏", "排序",
    ],
  },
  {
    id: "providers",
    labels: [
      "providersDefaultsGroup", "providersDefaultModeTitle", "providersDefaultModelTitle",
      "providersEnabledLabel", "advancedSettings", "providersBinaryPath",
      "providersHomePath", "providersLaunchArgs", "providersAddModel",
      "customModel", "hiddenGroup", "hideAll",
      "filterModels", "runtimeExecutable", "runtimeHome",
    ],
    labelKey: "sectionProviders",
    icon: Bot,
    keywords: [
      "高级", "收藏", "推理", "目录", "参数", "provider", "提供方", "codex", "pi", "driver", "驱动", "model", "模型", "binary", "路径",
      "launch", "启动参数", "custom", "自定义", "permission", "权限",
    ],
  },
  {
    id: "workspace",
    labels: [
      "projectScope", "workspaceProjectsGroup", "workspaceActiveTab",
      "workspaceArchivedTab", "projectDirectory", "projectModel",
      "manageWorktrees", "projectOverrides", "editName",
    ],
    labelKey: "sectionWorkspace",
    icon: FolderGit2,
    keywords: [
      "团队", "team", "工作树", "模型", "推理", "workspace", "工作区", "local", "project", "项目", "archive", "归档", "清理", "pin", "置顶",
    ],
  },
  {
    id: "keybindings",
    labels: [
      "keybindingsNavGroup", "keybindingsSidebarGroup", "keybindingsChatGroup",
      "keybindingsOverlayGroup",
    ],
    labelKey: "sectionKeybindings",
    icon: Keyboard,
    keywords: [
      "发送", "换行", "查找", "推理", "面板", "对话", "enter", "shift", "keybinding", "shortcut", "快捷键", "esc", "cmd", "ctrl", "sidebar", "surface", "search",
    ],
  },
  {
    id: "system",
    labels: [
      "baseDir", "stateDir", "settingsPath", "envLockedLabel",
      "dataGroup", "workbench:transferTitle", "workbench:transferChoose",
      "workbench:transferExport", "settingsDirectory", "systemCopyPath",
      "systemStorageGroup", "diagnosticDetails", "diagnosticReload",
      "systemHostGroup", "systemHostStatusTitle", "systemProviderHealthTitle",
      "systemConfigGroup", "systemConfigHealthyTitle",
    ],
    labelKey: "sectionSystem",
    icon: HardDrive,
    keywords: [
      "导入", "草稿", "版本", "连接", "配置", "读取", "system", "storage", "系统", "存储", "host", "诊断", "settings.json", "host-state.db",
      "attachments", "scratch", "worktrees", "目录", "体积",
    ],
  },
] as const;

export interface SettingsViewProps {
  readonly activeSection: SettingsSectionId;
  readonly diagnostic?: SettingsDiagnosticState | undefined;
  readonly pending?: boolean;
  readonly feedback?: string | undefined;
  readonly refreshIssue?: { kind: "offline" | "stale"; retry: () => void } | undefined;
  readonly saved?: SavedPreferences;
  readonly general: GeneralSettingsState;
  readonly generalDefaults?: GeneralSettingsState | undefined;
  readonly generalEnvLocks?: GeneralSettingsEnvLocks | undefined;
  readonly providers: ProvidersSettingsState;
  readonly workspacePolicy: WorkspacePolicyState;
  readonly projects: readonly WorkspaceProjectAsset[];
  readonly initialProjectScope?: boolean;
  readonly projectRead?: SettingsWorkspaceSectionProps["projectRead"];
  readonly selectedProjectId: string | null;
  readonly system: SystemSettingsState;
  readonly callbacks: SettingsPageCallbacks;
}

export function SettingsFocus({
  activeSection, saved, pending, feedback, refreshIssue,
  diagnostic,
  general,
  generalDefaults = DEFAULT_GENERAL_SETTINGS,
  generalEnvLocks,
  providers,
  workspacePolicy,
  projects,
  initialProjectScope,
  projectRead,
  selectedProjectId,
  system,
  callbacks,
}: SettingsViewProps) {
  const { t } = useTranslation(["settings", "workbench"]);
  const [filterQuery, setFilterQuery] = useState("");
  const activeTabRef = useRef<HTMLButtonElement | null>(null);
  const normalizedQuery = filterQuery.trim().toLowerCase();

  const [selectedProvider, selectProvider] = useState(() => useUiStore.getState().settingsTarget?.providerId ?? "");
  const [selection, setSelection] = useState({ target: "" });
  const [projectScope, setProjectScope] = useState(initialProjectScope ?? (!!projectRead || projects.length > 0));
  const content = useRef<HTMLDivElement>(null);
  const matches = (value: string) => value.toLowerCase().includes(normalizedQuery);
  const globalScopeMatch = [t("globalScope"), t("workspaceNewThreadEnv"), "新建对话", "new conversations", t("workspaceDefaultEnvTitle"),
    t("worktreeSettings"), t("workspaceWorktreesDirTitle"), t("workspaceOriginTitle"),
    t("workspaceEnvLocal"), t("workspaceEnvWorktree"), "工作树", "全局", "global", "origin", "目录", "worktree"].some(matches);
  const shortcuts = useShortcutLabels();
  const filteredSections = normalizedQuery
    ? SETTINGS_NAV_SECTIONS.filter((section) => {
        const label = t(section.labelKey).toLowerCase();
        if (section.id === "keybindings" && shortcuts.some(matches)) return true;
        if (section.id === "system" && Object.values(system.envLocks ?? {}).some(matches)) return true;
        if (section.id === "providers" && providers.instances.some(i => matches(instanceLabel(providers.instances, i)))) return true;
        if (section.id === "workspace" && (globalScopeMatch || matches(t("projectScope")) || projects.some(i => matches(i.project.name)))) return true;
        return matches(label) || section.labels.some(key => matches(t(key))) || section.keywords.some((kw) => kw.includes(normalizedQuery));
      })
    : SETTINGS_NAV_SECTIONS;


  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeSection]);

  useEffect(() => {
    const { target } = selection;
    if (!target) return;
    const panel = content.current?.querySelector("fieldset");
    if (!panel) return;
    for (const fold of panel.querySelectorAll("details")) {
      if (!fold.closest("[hidden]") && fold.textContent?.toLowerCase().includes(target)) fold.open = true;
    }
    const row = [...panel.querySelectorAll<HTMLElement>('[data-slot="settings-row"], summary, h2, label, button')]
      .find(item => item.getClientRects().length && item.textContent?.toLowerCase().includes(target));
    row?.scrollIntoView({ block: "center" });
  }, [selection, activeSection]);

  function chooseSection(section: SettingsSectionId) {
    if (normalizedQuery && section === "workspace") {
      const match = projects.find(i => matches(i.project.name));
      setProjectScope(Boolean(match) || !globalScopeMatch);
      if (match) callbacks.onSelectProject(match.project.id);
    }
    if (normalizedQuery && section === "providers") {
      const match = providers.instances.find(i => matches(instanceLabel(providers.instances, i)));
      if (match) selectProvider(match.instanceId);
    }
    setSelection({ target: normalizedQuery });
    setFilterQuery("");
    callbacks.onChangeSection(section);
    content.current?.scrollTo(0, 0);
    content.current?.focus();
  }

  const hasGeneralChanges = (Object.keys(generalDefaults) as (keyof GeneralSettingsState)[]).some(
    (key) => general[key] !== generalDefaults[key],
  );

  const currentSectionMeta =
    SETTINGS_NAV_SECTIONS.find((section) => section.id === activeSection) ?? SETTINGS_NAV_SECTIONS[0]!;

  return (
    <ModelPreferences state={providers} saved={saved}><div className="workspace-clear settings-center @container/settings-shell flex min-h-0 flex-1 flex-col bg-canvas text-primary">
      <div className="flex min-h-0 flex-1 flex-col @[640px]/settings-shell:flex-row">
        <nav
          aria-label={t("navAriaLabel")}
          className="workspace-pane flex shrink-0 flex-col border-b border-hairline bg-surface @[640px]/settings-shell:w-[188px] @[640px]/settings-shell:border-b-0 @[640px]/settings-shell:border-r"
        >
        <div className="p-3"><div className="mb-4 hidden px-1 pt-2 text-page-title font-semibold @[640px]/settings-shell:block">{t("title")}</div>
          <div className="flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-canvas px-2 material-recessed field-frame">
            <Search className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            <Input
              type="text"
              value={filterQuery}
              onValueChange={setFilterQuery}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter" && normalizedQuery && filteredSections.length === 1) {
                  event.preventDefault();
                  chooseSection(filteredSections[0]!.id);
                }
                if (event.key === "Escape" && filterQuery) {
                  event.stopPropagation();
                  event.preventDefault();
                  setFilterQuery("");
                }
              }}
              placeholder={t("filterPlaceholder")}
              aria-label={t("filterAriaLabel")}
              className="field-editor min-w-0 flex-1 bg-transparent text-xs text-primary placeholder:text-muted"
            />
            {filterQuery ? (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t("clearFilter")}
                onClick={() => setFilterQuery("")}
              >
                <X className="size-3" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="relative min-w-0 pb-2 @[640px]/settings-shell:flex-1 @[640px]/settings-shell:overflow-y-auto @[640px]/settings-shell:px-2">
          {filteredSections.length === 0 ? (
            <div className="space-y-2 px-4 py-3 text-center text-xs text-muted @[640px]/settings-shell:px-2">
              <output className="block">{t("noFilterMatches")}</output>
              <Button size="xs" variant="ghost" onClick={() => setFilterQuery("")}>
                {t("clearFilter")}
              </Button>
            </div>
          ) : (
            <div className="relative min-w-0">
              <ul
                className="flex flex-wrap gap-1 px-2 @[640px]/settings-shell:flex-col @[640px]/settings-shell:px-0"
              >
                {filteredSections.map((section) => {
                  const Icon = section.icon;
                  const active = section.id === activeSection;
                  return (
                    <li key={section.id} className="shrink-0 @[640px]/settings-shell:shrink">
                      <button
                        ref={active ? activeTabRef : undefined}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        onClick={() => chooseSection(section.id)}
                        className={cn(
                          "relative isolate flex w-full cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-left text-ui font-normal whitespace-nowrap motion-interactive",
                          active
                            ? "font-medium text-primary"
                            : "border-transparent text-secondary hover:bg-hover/40 hover:text-primary",
                        )}
                      >
                        {active && <MotionMenuHighlight layoutId="settings-section" className="-z-10 bg-active ring-1 ring-inset ring-primary/10" />}
                        <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted")} aria-hidden="true" />
                        <span className="truncate">{t(section.labelKey)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </nav>

      <div ref={content} role={activeSection === "keybindings" ? "region" : "group"} aria-label={t(currentSectionMeta.labelKey)} tabIndex={activeSection === "keybindings" ? 0 : -1} className="min-h-0 min-w-0 flex-1 overflow-y-auto scroll-pt-14 pb-6 @[640px]/settings-shell:scroll-pt-16 @[640px]/settings-shell:[scrollbar-gutter:stable_both-edges]">
        <header className="sticky top-0 z-10 flex h-14 bg-canvas shrink-0 items-center justify-between gap-2 px-4 @[640px]/settings-shell:h-16 @[640px]/settings-shell:px-8">
          <h1 className="mx-auto w-full max-w-[640px] truncate pr-8 font-semibold text-display tracking-tight text-primary">
            {t(currentSectionMeta.labelKey)}
          </h1>

          <div className="absolute right-4 flex items-center">
              <DialogClose
                render={
                  <Button size="iconSm" variant="ghost" aria-label={t("close")}>
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
          </div>
        </header>

        <div className="isolate px-4 @[640px]/settings-shell:px-8">
          <fieldset disabled={pending} className="mx-auto w-full min-w-0 max-w-[640px] space-y-7">
            {refreshIssue && <Banner tone="amber" role="alert">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p>{t(refreshIssue.kind === "offline" ? "settingsHostDisconnected" : "settingsShowingLastRead")}</p>
                <Button variant="outline" size="xs" onClick={refreshIssue.retry}>{t("diagnosticReload")}</Button>
              </div>
            </Banner>}
            {feedback && <p role="alert">{feedback}</p>}
            {diagnostic?.corrupt ? (
              <SettingsDiagnosticBanner
                title={t("diagnosticCorruptTitle")}
                description={t("diagnosticCorruptDesc")}
                filePath={diagnostic.filePath}
                reloadLabel={t("diagnosticReload")}
                resetLabel={t("diagnosticResetOverwrite")}
                confirmResetLabel={t("diagnosticConfirmReset")}
                cancelLabel={t("workbench:cancelArchive")}
                pending={diagnostic.pending}
                onReload={callbacks.onReloadDiagnostic}
                onResetOverwrite={callbacks.onResetDiagnosticOverwrite}
              />
            ) : null}

            {activeSection === "general" ? (
              <SettingsGeneralSection
                pending={pending}
                values={general}
                defaults={generalDefaults}
                envLocks={generalEnvLocks}
                onChange={callbacks.onChangeGeneral}
                onResetField={callbacks.onResetGeneralField}
              />
            ) : null}

            {activeSection === "general" && (
            <Button
              size="xs"
              variant="outline"
              disabled={pending || !hasGeneralChanges}
              aria-label={t("restoreGeneralDefaults")}
              onClick={callbacks.onRestoreGeneralDefaults}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {t("restoreGeneralDefaults")}
            </Button>

            )}
            {activeSection === "providers" ? (
              <SettingsProvidersSection selected={selectedProvider} select={selectProvider}
                state={providers}
                onChangeDefaultRuntimeMode={callbacks.onChangeDefaultRuntimeMode}
                onResetDefaultRuntimeMode={callbacks.onResetDefaultRuntimeMode}
                onToggleProviderEnabled={callbacks.onToggleProviderEnabled}
                onCommitProviderField={callbacks.onCommitProviderField}
                onAddCustomModel={callbacks.onAddCustomModel}
                onRemoveCustomModel={callbacks.onRemoveCustomModel}
              />
            ) : null}

            {activeSection === "workspace" ? (
              <SettingsWorkspaceSection
                projectScope={projectScope}
                setProjectScope={setProjectScope}
                globalMode={providers.defaultRuntimeMode}
                policy={workspacePolicy}
                projects={projects}
                projectRead={projectRead}
                selectedProjectId={selectedProjectId}
                onChangePolicy={callbacks.onChangeWorkspacePolicy}
                onResetPolicyField={callbacks.onResetWorkspaceField}
                onSelectProject={callbacks.onSelectProject}
                onRenameProject={callbacks.onRenameProject}
                onPinProject={callbacks.onPinProject}
                onArchiveProject={callbacks.onArchiveProject}
                onRestoreProject={callbacks.onRestoreProject}
                onCleanWorktree={callbacks.onCleanWorktree}
                onCopyPath={callbacks.onCopyPath}
              />
            ) : null}

            {activeSection === "keybindings" ? <SettingsKeybindingsSection /> : null}

            {activeSection === "system" ? (
              <SettingsSystemSection
                onReload={callbacks.onReloadDiagnostic}
                state={system}
                diagnostic={diagnostic}
                onCopyPath={callbacks.onCopyPath}
              />
            ) : null}
          </fieldset>
        </div>
      </div>
      </div>
    </div></ModelPreferences>
  );
}
