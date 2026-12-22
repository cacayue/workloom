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
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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
import { SettingsWorkspaceSection } from "./settings-workspace-section";

const SETTINGS_NAV_SECTIONS = [
  {
    id: "general",
    labelKey: "sectionGeneral",
    icon: Settings2,
    keywords: [
      "general", "通用", "language", "语言", "theme", "主题", "外观", "重启", "对话", "运行", "发送", "回复", "light", "dark",
      "steer", "queue", "插话", "排队", "restart", "续跑", "collapse", "折叠", "sidebar", "侧栏", "排序",
    ],
  },
  {
    id: "providers",
    labelKey: "sectionProviders",
    icon: Bot,
    keywords: [
      "高级", "收藏", "推理", "目录", "参数", "provider", "提供方", "codex", "pi", "driver", "驱动", "model", "模型", "binary", "路径",
      "launch", "启动参数", "custom", "自定义", "permission", "权限",
    ],
  },
  {
    id: "workspace",
    labelKey: "sectionWorkspace",
    icon: FolderGit2,
    keywords: [
      "工作树", "目录", "模型", "推理", "workspace", "工作区", "worktree", "local", "origin", "project", "项目", "archive", "归档", "清理", "pin", "置顶",
    ],
  },
  {
    id: "keybindings",
    labelKey: "sectionKeybindings",
    icon: Keyboard,
    keywords: [
      "发送", "换行", "查找", "推理", "面板", "对话", "enter", "shift", "keybinding", "shortcut", "快捷键", "esc", "cmd", "ctrl", "sidebar", "surface", "search",
    ],
  },
  {
    id: "system",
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
  readonly saved?: SavedPreferences;
  readonly general: GeneralSettingsState;
  readonly generalDefaults?: GeneralSettingsState | undefined;
  readonly generalEnvLocks?: GeneralSettingsEnvLocks | undefined;
  readonly providers: ProvidersSettingsState;
  readonly workspacePolicy: WorkspacePolicyState;
  readonly projects: readonly WorkspaceProjectAsset[];
  readonly selectedProjectId: string | null;
  readonly system: SystemSettingsState;
  readonly callbacks: SettingsPageCallbacks;
}

export function SettingsFocus({
  activeSection, saved, pending, feedback,
  diagnostic,
  general,
  generalDefaults = DEFAULT_GENERAL_SETTINGS,
  generalEnvLocks,
  providers,
  workspacePolicy,
  projects,
  selectedProjectId,
  system,
  callbacks,
}: SettingsViewProps) {
  const { t } = useTranslation(["settings", "workbench"]);
  const [filterQuery, setFilterQuery] = useState("");
  const navListRef = useRef<HTMLUListElement | null>(null);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);
  const [navFade, setNavFade] = useState({ left: false, right: false });
  const normalizedQuery = filterQuery.trim().toLowerCase();

  const [selectedProvider, selectProvider] = useState("");
  const [target, setTarget] = useState("");
  const content = useRef<HTMLDivElement>(null);
  const matches = (value: string) => value.toLowerCase().includes(normalizedQuery);
  const shortcuts = useShortcutLabels();
  const filteredSections = normalizedQuery
    ? SETTINGS_NAV_SECTIONS.filter((section) => {
        const label = t(section.labelKey).toLowerCase();
        if (section.id === "keybindings" && shortcuts.some(matches)) return true;
        if (section.id === "providers" && providers.instances.some(i => matches(i.displayName))) return true;
        if (section.id === "workspace" && projects.some(i => matches(i.project.name))) return true;
        return label.includes(normalizedQuery) || section.keywords.some((kw) => kw.includes(normalizedQuery));
      })
    : SETTINGS_NAV_SECTIONS;

  const updateNavFade = useCallback(() => {
    const list = navListRef.current;
    if (!list) {
      setNavFade((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
      return;
    }
    const nextLeft = list.scrollLeft > 1;
    const nextRight = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
    setNavFade((prev) =>
      prev.left === nextLeft && prev.right === nextRight
        ? prev
        : { left: nextLeft, right: nextRight },
    );
  }, []);

  useEffect(() => {
    const list = navListRef.current;
    if (!list) return;
    updateNavFade();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateNavFade) : null;
    observer?.observe(list);
    return () => observer?.disconnect();
  }, [filteredSections.length, updateNavFade]);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    updateNavFade();
  }, [activeSection, updateNavFade]);

  useEffect(() => {
    if (!target) return;
    if (activeSection === "keybindings") {
      const row = [...(content.current?.querySelectorAll('[id^="settings-kb-row-"]') ?? [])]
        .find(item => item.textContent?.toLowerCase().includes(target));
      row?.scrollIntoView({ block: "nearest" });
    }
    for (const fold of content.current?.querySelectorAll("details") ?? []) {
      if (fold.textContent?.toLowerCase().includes(target)) fold.open = true;
    }
  }, [target, activeSection]);

  const hasGeneralChanges = (Object.keys(generalDefaults) as (keyof GeneralSettingsState)[]).some(
    (key) => general[key] !== generalDefaults[key],
  );

  const currentSectionMeta =
    SETTINGS_NAV_SECTIONS.find((section) => section.id === activeSection) ?? SETTINGS_NAV_SECTIONS[0]!;

  return (
    <ModelPreferences state={providers} saved={saved}><div className="@container/settings-shell flex min-h-0 flex-1 flex-col bg-canvas text-primary">
      <div className="flex min-h-0 flex-1 flex-col @[640px]/settings-shell:flex-row">
        <nav
          aria-label={t("navAriaLabel")}
          className="flex shrink-0 flex-col border-b border-hairline bg-surface @[640px]/settings-shell:w-[220px] @[640px]/settings-shell:border-b-0 @[640px]/settings-shell:border-r"
        >
        <div className="p-2.5">
          <div className="flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-canvas px-2 material-recessed focus-within:border-strong">
            <Search className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            <Input
              type="text"
              value={filterQuery}
              onValueChange={setFilterQuery}
              placeholder={t("filterPlaceholder")}
              aria-label={t("filterAriaLabel")}
              className="min-w-0 flex-1 rounded-sm bg-transparent text-xs text-primary placeholder:text-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-strong"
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
              {navFade.left ? (
                <span
                  aria-hidden="true"
                  style={{
                    backgroundImage: "linear-gradient(to right, var(--bg-surface) 18%, transparent)",
                  }}
                  className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 @[640px]/settings-shell:hidden"
                />
              ) : null}
              {navFade.right ? (
                <span
                  aria-hidden="true"
                  style={{
                    backgroundImage: "linear-gradient(to left, var(--bg-surface) 18%, transparent)",
                  }}
                  className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 @[640px]/settings-shell:hidden"
                />
              ) : null}
              <ul
                ref={navListRef}
                onScroll={updateNavFade}
                className="flex gap-1 overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden @[640px]/settings-shell:flex-col @[640px]/settings-shell:overflow-x-visible @[640px]/settings-shell:px-0"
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
                        onClick={() => {
                          if (normalizedQuery && section.id === "workspace") {
                            const match = projects.find(i => matches(i.project.name));
                            if (match) callbacks.onSelectProject(match.project.id);
                          }
                          if (normalizedQuery && section.id === "providers") {
                            const match = providers.instances.find(i => matches(i.displayName));
                            if (match) selectProvider(match.instanceId);
                          }
                          setTarget(normalizedQuery);
                          setFilterQuery("");
                          callbacks.onChangeSection(section.id);
                          content.current?.scrollTo(0, 0);
                          content.current?.focus();
                        }}
                        className={cn(
                          "relative isolate flex w-full cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium whitespace-nowrap motion-interactive",
                          active
                            ? "border-hairline text-primary"
                            : "border-transparent text-secondary hover:bg-hover hover:text-primary",
                        )}
                      >
                        {active && <MotionMenuHighlight layoutId="settings-section" className="-z-10 bg-active" />}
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

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-hairline bg-surface/60 px-4">
          <h1 className="truncate text-sm font-semibold text-primary">{t(currentSectionMeta.labelKey)}</h1>

          <div className="flex shrink-0 items-center gap-1.5">
              <DialogClose
                render={
                  <Button size="iconSm" variant="ghost" aria-label={t("close")}>
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
          </div>
        </header>

        <div ref={content} role={activeSection === "keybindings" ? "region" : undefined} aria-label={t(currentSectionMeta.labelKey)} tabIndex={activeSection === "keybindings" ? 0 : -1} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 @[640px]/settings-shell:px-6">
          <fieldset disabled={pending} className="mx-auto w-full min-w-0 max-w-2xl space-y-5">
            {feedback && <p role="alert">{feedback}</p>}
            {diagnostic?.corrupt ? (
              <SettingsDiagnosticBanner
                title={t("diagnosticCorruptTitle")}
                description={t("diagnosticCorruptDesc")}
                filePath={diagnostic.filePath}
                errorDetail={diagnostic.errorDetail}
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
              <SettingsWorkspaceSection globalMode={providers.defaultRuntimeMode}
                policy={workspacePolicy}
                projects={projects}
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
