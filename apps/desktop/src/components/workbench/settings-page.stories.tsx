import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import {
  projectsContract,
  providersContract,
  type CleanWorktreeRequest,
  type Project,
  type RuntimeMode,
  type WorktreeSlotView,
} from "@workloom/contracts";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { i18n } from "@/i18n/start";
import { useUiStore } from "@/stores/ui-store";
import { project as sampleProject, provider as sampleProvider, slot as sampleSlot } from "@/stories/workbench/story-data";
import { SettingsModal } from "./settings-shell";
import {
  DEFAULT_GENERAL_SETTINGS,
  type GeneralSettingsEnvLocks,
  type GeneralSettingsState,
  type ProviderInstanceFormItem,
  type ProvidersSettingsState,
  type SettingsDiagnosticState,
  type SettingsPageCallbacks,
  type SettingsSectionId,
  type SystemSettingsState,
  type WorkspacePolicyState,
  type WorkspaceProjectAsset,
} from "./settings-types";

const projectsSchema = projectsContract.list["~orpc"].outputSchema!;
const slotsSchema = projectsContract.listWorktreeSlots["~orpc"].outputSchema!;
const providersSchema = providersContract.list["~orpc"].outputSchema!;

const validatedProjects: readonly Project[] = projectsSchema.parse([
  {
    ...sampleProject,
    id: "myagent",
    name: "MyAgent",
    workspaceRoot: "/home/dev/Workspaces/MyAgent",
    repositoryIdentity: "/home/dev/Workspaces/MyAgent/.git",
  },
  {
    ...sampleProject,
    id: "cafe",
    name: "66Cafe",
    status: "active",
    workspaceRoot: "/home/dev/Workspaces/66Cafe",
    repositoryIdentity: "/home/dev/Workspaces/66Cafe/.git",
  },
  {
    id: "legacy-notes",
    name: "LegacyNotes",
    status: "archived",
    workspaceRoot: "/home/dev/Workspaces/LegacyNotes",
    repositoryIdentity: null,
  },
]);

const validatedSlots: readonly WorktreeSlotView[] = slotsSchema.parse([
  { ...sampleSlot, id: "wt-missing", projectId: "myagent", checkoutPath: "/workspace/archive/old-task", git: null },
  {
    ...sampleSlot,
    id: "wt-255",
    projectId: "myagent",
    checkoutPath: "/home/dev/Workspaces/MyAgent/.worktrees/settings-page-refactor",
    readonly: false,
    git: { branch: "feat/issue-255-settings-page-refactor", head: "c8f2e109", locked: false, prunable: false },
  },
  {
    ...sampleSlot,
    id: "wt-251",
    projectId: "myagent",
    checkoutPath: "/home/dev/.workloom/worktrees/MyAgent/feat-stream-nav",
    readonly: false,
    git: { branch: "feat/issue-251-thread-stream-nav", head: "a71b9d42", locked: false, prunable: false },
  },
  {
    ...sampleSlot,
    id: "wt-cafe-1",
    projectId: "cafe",
    checkoutPath: "/home/dev/.workloom/worktrees/66Cafe/fix-partial-refund",
    readonly: false,
    git: { branch: "fix/partial-refund", head: "e91a04bc", locked: false, prunable: false },
  },
]);

const validatedProviders = providersSchema.parse({
  drivers: [
    { driverKind: "codex", displayName: "Codex", supportsMultipleInstances: true, hasDefaultInstance: true,
      editableFields: ["binaryPath", "homePath", "launchArgs", "customModels"],
      authGuidance: { cliCommand: "codex login", documentationUrl: "https://developers.openai.com/codex/auth/" } },
    { driverKind: "pi", displayName: "Pi", supportsMultipleInstances: false, hasDefaultInstance: false,
      editableFields: ["binaryPath"], authGuidance: { cliCommand: "pi" } },
  ],
  providers: [
    {
      ...sampleProvider,
      instanceId: "codex",
      displayName: "Codex",
      driver: "codex",
      enabled: true,
      installed: true,
      version: "0.177.3",
      status: "ready",
      auth: { status: "authenticated", label: "ChatGPT Pro" },
      runtimePaths: {
        homePath: "/home/dev/.codex",
        shadowHomePath: "/home/dev/.workloom/providers/codex",
      },
      models: [
        { slug: "gpt-5.4", name: "GPT-5.4", isCustom: false, isDefault: true, capabilities: sampleProvider.models[0]!.capabilities },
        { slug: "gpt-5.4-mini", name: "GPT-5.4 Mini", isCustom: true, isDefault: false, capabilities: null },
      ],
    },
    { ...sampleProvider, instanceId: "pi", driver: "pi", displayName: "Pi Coding Agent", auth: { status: "unauthenticated" }, status: "warning", models: [] },
  ],
});

export const initialProviderInstances: readonly ProviderInstanceFormItem[] = [
  {
    instanceId: validatedProviders.providers[0]!.instanceId,
    driver: validatedProviders.providers[0]!.driver,
    displayName: validatedProviders.providers[0]!.displayName ?? "Codex",
    status: validatedProviders.providers[0]!.status,
    executablePath: "/usr/local/bin/codex",
    auth: validatedProviders.providers[0]!.auth,
    version: validatedProviders.providers[0]!.version,
    enabled: true,
    binaryPath: "/usr/local/bin/codex",
    homePath: validatedProviders.providers[0]!.runtimePaths?.homePath ?? "",
    launchArgs: "--model gpt-5.4",
    customModels: [{ slug: "gpt-5.4-mini", name: "GPT-5.4 Mini" }],
  },
  {
    ...validatedProviders.providers[1]!,
    displayName: validatedProviders.providers[1]!.displayName!,
    binaryPath: "",
    homePath: "",
    launchArgs: "--mode rpc",
    customModels: [],
  },
];

const initialSystemState: SystemSettingsState = {
  envLocks: { baseDir: "WORKLOOM_HOME" },
  transferMode: "import",
  transfer: { projects: validatedProjects, rows: [] },
  hostStatus: "online",
  hostEndpoint: "http://127.0.0.1:3773",
  hostVersion: "v1.5.0-dev",
  providerCounts: {
    total: 2,
    ready: 1,
    warning: 1,
    error: 0,
    disabled: 0,
  },
  storageEntries: [
    {
      id: "settings",
      title: "settings.json",
      descriptionKey: "storageSettingsDesc",
      path: "/home/dev/.workloom/settings.json",
      sizeLabel: "2.4 KB",
    },
    {
      id: "stateDb",
      title: "host-state.db",
      descriptionKey: "storageStateDbDesc",
      path: "/home/dev/.workloom/host-state.db",
      sizeLabel: "18.6 MB",
    },
    {
      id: "attachments",
      title: "attachments/",
      descriptionKey: "storageAttachmentsDesc",
      path: "/home/dev/.workloom/attachments",
      sizeLabel: "42.1 MB",
    },
    {
      id: "scratch",
      title: "scratch/",
      descriptionKey: "storageScratchDesc",
      path: "/home/dev/.workloom/scratch",
      sizeLabel: "1.8 MB",
    },
    {
      id: "worktrees",
      title: "worktrees/",
      descriptionKey: "storageWorktreesDesc",
      path: "/home/dev/.workloom/worktrees",
      sizeLabel: "312 MB",
    },
  ],
};

export function buildInitialProjectAssets(): readonly WorkspaceProjectAsset[] {
  return [
    {
      project: validatedProjects[0]!,
      pinned: true,
      busy: false,
      slots: validatedSlots.filter((s) => s.projectId === "myagent"),
      busySlots: new Set<string>(),
      dirtySlots: new Set<string>(["wt-251"]),
      projectGit: { isGit: true, head: "c8f2e109", branch: "milestone/m1.5", dirty: false },
    },
    {
      project: validatedProjects[1]!,
      pinned: false,
      busy: true,
      slots: validatedSlots.filter((s) => s.projectId === "cafe"),
      busySlots: new Set<string>(["wt-cafe-1"]),
      dirtySlots: new Set<string>(),
      projectGit: { isGit: true, head: "e91a04bc", branch: "main", dirty: true },
    },
    {
      project: validatedProjects[2]!,
      pinned: false,
      busy: false,
      slots: [],
      busySlots: new Set<string>(),
      dirtySlots: new Set<string>(),
      projectGit: { isGit: false, head: null, branch: null, dirty: false },
    },
  ];
}

interface StorySceneProps {
  readonly workspaceScene?: "empty" | "long";
  readonly providerScene?: "pending" | "failed" | "empty" | "long";
  readonly initialSection?: SettingsSectionId;
  readonly corrupt?: boolean;
  readonly envLocked?: boolean;
  readonly initialProjectId?: string;
  readonly recoveryScene?: "worktrees" | "first-worktree-read" | "offline" | "stale";
}

export function SettingsPageStoryScene({
  providerScene,
  workspaceScene,
  recoveryScene,
  initialSection = "general",
  corrupt = false,
  envLocked = false,
  initialProjectId = "myagent",
}: StorySceneProps) {
  const [open, setOpen] = useState(true);
  const [recovery, setRecovery] = useState(recoveryScene);
  const [client] = useState(() => new QueryClient());
  const [section, setSection] = useState<SettingsSectionId>(initialSection);
  const storeTheme = useUiStore((s) => s.theme);
  const storeLocale = useUiStore((s) => s.localePreference);

  const [general, setGeneral] = useState<GeneralSettingsState>(() => ({
    ...DEFAULT_GENERAL_SETTINGS,
    localePreference: storeLocale,
    theme: storeTheme,
    collapseLongResponses: envLocked,
  }));

  const [diagnostic, setDiagnostic] = useState<SettingsDiagnosticState>(() => ({
    corrupt,
    filePath: "/home/dev/.workloom/settings.json",
    errorDetail: corrupt ? "SyntaxError: Unexpected token '}' at line 14, column 3" : undefined,
    schemaVersion: 1,
    pending: false,
  }));

  const [providers, setProviders] = useState<ProvidersSettingsState>(() => ({
    defaultModel: providerScene === "empty" ? null : {instanceId:"codex", model:"gpt-5.4", options:[{id:"reasoningEffort",value:"high"}]},
    availableModels: providerScene === "empty" ? [] : [
      { key: "codex:gpt-5.4", instanceId: "codex", model: "gpt-5.4", label: "GPT-5.4", descriptors:[{type:"select",id:"reasoningEffort",label:"推理强度",currentValue:"high",options:[{id:"low",label:"低"},{id:"medium",label:"中"},{id:"high",label:"高"}]},{type:"boolean",id:"fastMode",label:"Fast mode",currentValue:false}] },
    ],
    defaultRuntimeMode: "auto",
    supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
    instances: providerScene === "empty" ? [] : providerScene === "long"
      ? [{ ...initialProviderInstances[0]!, displayName: "Studio · " + "research-workspace-".repeat(8) }] : initialProviderInstances,
    ...(envLocked
      ? {
          envLocks: {
            defaultRuntimeMode: { varName: "WORKLOOM_RUNTIME_MODE", label: i18n.t("settings:envLockedLabel") },
          },
        }
      : {}),
  }));

  const [feedback, setFeedback] = useState<Record<string, "pending" | "failed" | "success">>(
    providerScene === "pending" || providerScene === "failed" ? { codex: providerScene } : {});
  const [workspacePolicy, setWorkspacePolicy] = useState<WorkspacePolicyState>(() => ({
    defaultThreadEnvMode: "worktree",
    worktreesDirectory: envLocked ? "/srv/shared-worktrees" : "",
    newWorktreesStartFromOrigin: true,
    ...(envLocked
      ? {
          envLocks: {
            worktreesDirectory: { varName: "WORKLOOM_WORKTREES_DIR", label: i18n.t("settings:envLockedLabel") },
          },
        }
      : {}),
  }));

  const [projects, setProjects] = useState<readonly WorkspaceProjectAsset[]>(() => {
    if (workspaceScene === "empty") return [];
    return buildInitialProjectAssets().map(asset => workspaceScene === "long"
      ? { ...asset, project: { ...asset.project, name: asset.project.name + "-long-workspace-name".repeat(4) } }
      : asset);
  });
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialProjectId);

  const generalEnvLocks: GeneralSettingsEnvLocks | undefined = envLocked
    ? {
        theme: { varName: "WORKLOOM_THEME", label: i18n.t("settings:envLockedLabel") },
      }
    : undefined;

  const callbacks: SettingsPageCallbacks = {
    onChangeSection: setSection,
    onRestoreGeneralDefaults: () => {
      setGeneral({
        ...DEFAULT_GENERAL_SETTINGS,
        ...(envLocked ? { theme: general.theme } : {}),
      });
    },
    onReloadDiagnostic: () => {
      setDiagnostic((prev) => ({ ...prev, corrupt: false, errorDetail: undefined }));
    },
    onResetDiagnosticOverwrite: () => {
      setDiagnostic((prev) => ({ ...prev, corrupt: false, errorDetail: undefined }));
    },
    onChangeGeneral: (key, value) => {
      setGeneral((prev) => ({ ...prev, [key]: value }));
      if (key === "theme") {
        useUiStore.getState().setTheme(value as "dark" | "light");
      }
      if (key === "localePreference") {
        useUiStore.setState({ localePreference: value as GeneralSettingsState["localePreference"] });
      }
    },
    onResetGeneralField: (key) => {
      setGeneral((prev) => ({ ...prev, [key]: DEFAULT_GENERAL_SETTINGS[key] }));
    },
    onChangeDefaultRuntimeMode: (mode: RuntimeMode) => {
      setProviders((prev) => ({ ...prev, defaultRuntimeMode: mode }));
    },
    onResetDefaultRuntimeMode: () => {
      setProviders((prev) => ({ ...prev, defaultRuntimeMode: "auto" }));
    },
    onToggleProviderEnabled: (instanceId, enabled) => {
      setProviders((prev) => ({
        ...prev,
        instances: prev.instances.map((item) =>
          item.instanceId === instanceId
            ? { ...item, enabled, status: enabled ? "ready" : "disabled" }
            : item,
        ),
      }));
    },
    onCommitProviderField: (instanceId, field, value) => {
      const pathError =
        field === "binaryPath" && value !== "" && !value.startsWith("/") && !value.startsWith("~")
          ? "请输入绝对路径或以 ~ 开头的路径"
          : undefined;
      setProviders((prev) => ({
        ...prev,
        instances: prev.instances.map((item) =>
          item.instanceId === instanceId
            ? {
                ...item,
                [field]: value,
                ...(field === "binaryPath" ? { binaryPathError: pathError } : {}),
              }
            : item,
        ),
      }));
    },
    onAddCustomModel: (instanceId, slug) => {
      setProviders((prev) => ({
        ...prev,
        instances: prev.instances.map((item) =>
          item.instanceId === instanceId &&
          !item.customModels.some((m) => (typeof m === "string" ? m : m.slug) === slug)
            ? { ...item, customModels: [...item.customModels, { slug }] }
            : item,
        ),
      }));
    },
    onRemoveCustomModel: (instanceId, slug) => {
      setProviders((prev) => ({
        ...prev,
        instances: prev.instances.map((item) =>
          item.instanceId === instanceId
            ? { ...item, customModels: item.customModels.filter((m) => (typeof m === "string" ? m : m.slug) !== slug) }
            : item,
        ),
      }));
    },
    onChangeWorkspacePolicy: (key, value) => {
      setWorkspacePolicy((prev) => ({
        ...prev,
        [key]: value,
        ...(key === "worktreesDirectory" ? { worktreesDirectoryError: undefined } : {}),
      }));
    },
    onResetWorkspaceField: (key) => {
      setWorkspacePolicy((prev) => ({
        ...prev,
        [key]: key === "defaultThreadEnvMode" ? null : key === "worktreesDirectory" ? "" : true,
      }));
    },
    onSelectProject: setSelectedProjectId,
    onRenameProject: (projectId, name) => {
      setProjects((prev) =>
        prev.map((item) => (item.project.id === projectId ? { ...item, project: { ...item.project, name } } : item)),
      );
    },
    onPinProject: (projectId, pinned) => {
      setProjects((prev) => prev.map((item) => (item.project.id === projectId ? { ...item, pinned } : item)));
    },
    onArchiveProject: (projectId) => {
      setProjects((prev) =>
        prev.map((item) =>
          item.project.id === projectId ? { ...item, project: { ...item.project, status: "archived" }, pinned: false } : item,
        ),
      );
    },
    onRestoreProject: (projectId) => {
      setProjects((prev) =>
        prev.map((item) =>
          item.project.id === projectId ? { ...item, project: { ...item.project, status: "active" } } : item,
        ),
      );
    },
    onCleanWorktree: (projectId, request: CleanWorktreeRequest) => {
      setProjects((prev) =>
        prev.map((item) =>
          item.project.id === projectId
            ? {
                ...item,
                slots: item.slots.filter((s) => "staleIds" in request ? !request.staleIds.includes(s.id) : s.id !== request.slotId),
                slotsStatus: "已清理工作树，本地分支与历史对话均保留。",
              }
            : item,
        ),
      );
    },
    onCopyPath: (path) => navigator.clipboard.writeText(path),
  };

  return (
    <QueryClientProvider client={client}><TooltipProvider>
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-4 text-primary">
        {!open ? (
          <Button variant="ink" onClick={() => setOpen(true)}>
            {i18n.t("settings:title")}
          </Button>
        ) : null}
        <SettingsModal
          open={open}
          onOpenChange={setOpen}
          activeSection={section}
          diagnostic={diagnostic}
          general={general}
          generalEnvLocks={generalEnvLocks}
          providers={{ ...providers, controls: {
            drivers: validatedProviders.drivers!, feedback,
            refresh: id => {
              const ids = [id];
              function mark(status: "pending" | "success") {
                setFeedback(prev => ({ ...prev, ...Object.fromEntries(ids.map(key => [key, status])) }));
              }
              mark("pending");
              setTimeout(() => { mark("success"); }, 600);
            },
          } }}
          workspacePolicy={workspacePolicy}
          projects={projects.map(asset => asset.project.id !== initialProjectId ? asset : {
            ...asset,
            ...(recoveryScene === "worktrees" && { slotsStatus: i18n.t("workbench:workspaceKeptBranch") }),
            ...(recovery === "first-worktree-read" && { slots: [] }),
            ...((recovery === "worktrees" || recovery === "first-worktree-read") && {
              slotsReadFailure: { hasPrevious: recovery === "worktrees", retry: () => setRecovery(undefined) },
            }),
          })}
          selectedProjectId={selectedProjectId}
          refreshIssue={recovery === "offline" || recovery === "stale" ? { kind: recovery, retry: () => setRecovery(undefined) } : undefined}
          system={recovery === "offline" ? { ...initialSystemState, hostStatus: "offline" } : initialSystemState}
          callbacks={callbacks}
        />
      </div>
    </TooltipProvider></QueryClientProvider>
  );
}

const meta = {
  title: "Workbench/Settings Page",
  excludeStories: ["SettingsPageStoryScene"],
  component: SettingsPageStoryScene,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SettingsPageStoryScene>;

export default meta;
type Story = StoryObj<typeof meta>;

export const General: Story = {
  args: { initialSection: "general" },
  play: async () => {
    const body = within(document.body);
    await body.findByRole("heading", { name: i18n.t("settings:sectionGeneral") });
  },
};

export const Providers: Story = {
  args: { initialSection: "providers" },
  play: async () => {
    const body = within(document.body);
    await body.findByText("Pi Coding Agent");
  },
};

export const WorkspaceReview: Story = {
  args: { initialSection: "workspace", initialProjectId: "myagent" },
};
export const WorkspaceLong: Story = { args: { ...WorkspaceReview.args, workspaceScene: "long" } };
export const WorkspaceEmpty: Story = { args: { ...WorkspaceReview.args, workspaceScene: "empty" } };

export const Workspace: Story = {
  args: { initialSection: "workspace", initialProjectId: "myagent" },
  play: async () => {
    const body = within(document.body);
    await body.findByText("feat/issue-255-settings-page-refactor");
  },
};

export const Keybindings: Story = {
  args: { initialSection: "keybindings" },
  play: async () => {
    const body = within(document.body);
    await body.findByText("⌘B");
  },
};

export const SystemAndStorage: Story = {
  args: { initialSection: "system" },
  play: async () => {
    const body = within(document.body);
    await body.findByText("host-state.db");
  },
};

export const CorruptAndEnvLocked: Story = {
  args: { initialSection: "general", corrupt: true, envLocked: true },
  play: async () => {
    const body = within(document.body);
    await body.findByRole("alert");
    await body.findByText("WORKLOOM_THEME");
  },
};

export const FilterAndSwitchSection: Story = {
  args: { initialSection: "general" },
  play: async () => {
    const body = within(document.body);
    const filter = await body.findByRole("textbox", { name: i18n.t("settings:filterAriaLabel") });
    await userEvent.type(filter, "worktree");
    const workspaceNav = await body.findByRole("button", { name: i18n.t("settings:sectionWorkspace") });
    await userEvent.click(workspaceNav);
    await body.findByRole("heading", { name: i18n.t("settings:sectionWorkspace") });
  },
};


export const ArchivedWorkspace: Story = {
  args: {initialSection:"workspace"},
  play: async () => {
    const body=within(document.body);
    await userEvent.click(await body.findByRole("combobox", { name: i18n.t("settings:workspaceSelectProject") }));
    await userEvent.click(await body.findByRole("option", { name: /LegacyNotes/ }));
    await body.findByText("/home/dev/Workspaces/LegacyNotes", {selector:"code"});
  }
};

export const ProvidersPending: Story = { args: { initialSection: "providers", providerScene: "pending" } };

export const ProvidersFailed: Story = { args: { initialSection: "providers", providerScene: "failed" } };

export const ProvidersEmpty: Story = { args: { initialSection: "providers", providerScene: "empty" } };

export const ProvidersLong: Story = { args: { initialSection: "providers", providerScene: "long" } };
