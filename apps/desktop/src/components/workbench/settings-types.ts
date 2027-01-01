import type { InstanceControls } from "./provider-instance-controls";
import type {
  ModelSelection,
  ProviderOptionDescriptor,
  CleanWorktreeRequest,
  CustomModelSetting,
  Project,
  ProjectGitState,
  RuntimeMode,
  ServerProvider,
  SettingsSnapshot,
  ThreadEnvMode,
  WorktreeSlotView,
} from "@workloom/contracts";
import type { SettingsEnvLock } from "@/components/ui/settings-primitives";
import type { LocalePreference } from "@/i18n/locale";
import type { TransferTargets } from "@/features/thread/draft-transfer";

type SettingsStorageDescKey =
  | "storageSettingsDesc"
  | "storageStateDbDesc"
  | "storageAttachmentsDesc"
  | "storageScratchDesc"
  | "storageWorktreesDesc";

export type SettingsSectionId = "general" | "providers" | "workspace" | "keybindings" | "system";
export type SettingsTheme = "dark" | "light";
export type SettingsFollowUpBehavior = "steer" | "queue";
export type SidebarProjectSort = "pinned-recent" | "name" | "recent";

export interface SettingsDiagnosticState {
  readonly corrupt: boolean;
  readonly filePath: string;
  readonly errorDetail?: string | undefined;
  readonly schemaVersion?: number | undefined;
  readonly pending?: boolean | undefined;
}

export interface GeneralSettingsState {
  readonly localePreference: LocalePreference;
  readonly theme: SettingsTheme;
  readonly crewRouting?: "free" | "prefer" | "only";
  readonly followUpBehavior: SettingsFollowUpBehavior;
  readonly continueThreadsAfterRestart: boolean;
  readonly collapseLongResponses: boolean;
  readonly sidebarProjectSort: SidebarProjectSort;
  readonly sidebarGroupRunning: boolean;
}

export const DEFAULT_GENERAL_SETTINGS: GeneralSettingsState = {
  localePreference: "system",
  theme: "dark",
  crewRouting: "prefer",
  followUpBehavior: "steer",
  continueThreadsAfterRestart: true,
  collapseLongResponses: false,
  sidebarProjectSort: "pinned-recent",
  sidebarGroupRunning: true,
};

export interface GeneralSettingsEnvLocks {
  readonly localePreference?: SettingsEnvLock | undefined;
  readonly theme?: SettingsEnvLock | undefined;
  readonly followUpBehavior?: SettingsEnvLock | undefined;
  readonly continueThreadsAfterRestart?: SettingsEnvLock | undefined;
  readonly collapseLongResponses?: SettingsEnvLock | undefined;
  readonly sidebarProjectSort?: SettingsEnvLock | undefined;
  readonly sidebarGroupRunning?: SettingsEnvLock | undefined;
}

export interface ProviderInstanceFormItem {
  readonly supportedRuntimeModes?: readonly RuntimeMode[];
  readonly executablePath?: string | undefined;
  readonly instanceId: string;
  readonly driver: string;
  readonly displayName: string;
  readonly status: ServerProvider["status"] | "pending";
  readonly auth?: ServerProvider["auth"];
  readonly providerMessage?: string;
  readonly version?: ServerProvider["version"];
  readonly enabled: boolean;
  readonly installed?: boolean;
  readonly runtimeHome?: string | undefined;
  readonly binaryPath: string;
  readonly homePath: string;
  readonly launchArgs: string;
  readonly customModels: readonly CustomModelSetting[];
  readonly binaryPathError?: string | undefined;
  readonly homePathError?: string | undefined;
  readonly launchArgsError?: string | undefined;
  readonly envLocks?: {
    readonly enabled?: SettingsEnvLock | undefined;
    readonly binaryPath?: SettingsEnvLock | undefined;
    readonly homePath?: SettingsEnvLock | undefined;
    readonly launchArgs?: SettingsEnvLock | undefined;
  } | undefined;
}

interface DefaultModelOption {
  readonly isDefault?: boolean | undefined;
  readonly descriptors: readonly ProviderOptionDescriptor[];
  readonly key: string;
  readonly instanceId: string;
  readonly model: string;
  readonly label: string;
}

export interface ProvidersSettingsState {
  readonly controls?: InstanceControls;
  readonly defaultModel: ModelSelection | null;
  readonly availableModels: readonly DefaultModelOption[];
  readonly defaultRuntimeMode: RuntimeMode;
  readonly supportedRuntimeModes: readonly RuntimeMode[];
  readonly instances: readonly ProviderInstanceFormItem[];
  readonly envLocks?: {
    readonly defaultModelKey?: SettingsEnvLock | undefined;
    readonly defaultRuntimeMode?: SettingsEnvLock | undefined;
  } | undefined;
}

export interface WorkspacePolicyState {
  readonly defaultThreadEnvMode: ThreadEnvMode | null;
  readonly worktreesDirectory: string;
  readonly worktreesDirectoryError?: { value: string; message: string } | undefined;
  readonly newWorktreesStartFromOrigin: boolean;
  readonly envLocks?: {
    readonly defaultThreadEnvMode?: SettingsEnvLock | undefined;
    readonly worktreesDirectory?: SettingsEnvLock | undefined;
    readonly newWorktreesStartFromOrigin?: SettingsEnvLock | undefined;
  } | undefined;
}

export interface WorkspaceProjectAsset {
  readonly project: Project;
  readonly pinned: boolean;
  readonly busy: boolean;
  readonly slots: readonly WorktreeSlotView[];
  readonly busySlots: ReadonlySet<string>;
  readonly dirtySlots?: ReadonlySet<string> | undefined;
  readonly projectGit?: ProjectGitState | undefined;
  readonly checkCleanup?: (() => void) | undefined;
  readonly slotsStatus?: string | undefined;
  readonly slotsPending?: boolean | undefined;
  readonly slotsReadFailure?: { hasPrevious: boolean; retry: () => void } | undefined;
  readonly actionError?: string | undefined;
}

interface StorageDirectoryEntry {
  readonly id: "settings" | "stateDb" | "attachments" | "scratch" | "worktrees";
  readonly title: string;
  readonly descriptionKey: SettingsStorageDescKey;
  readonly path: string;
  readonly sizeLabel: string | null;
  readonly status?: SettingsSnapshot["storage"][number]["status"];
}

export interface SystemSettingsState {
  readonly transfer?: TransferTargets;
  readonly transferMode?: "import" | "export";
  readonly envLocks?: Record<string,string>;
  readonly hostStatus: "online" | "offline" | "checking";
  readonly hostEndpoint: string;
  readonly hostVersion: string;
  readonly providerCounts: {
    readonly total: number;
    readonly ready: number;
    readonly warning: number;
    readonly error: number;
    readonly disabled: number;
  };
  readonly storageEntries: readonly StorageDirectoryEntry[];
}

export interface SettingsPageCallbacks {
  readonly onChangeSection: (section: SettingsSectionId) => void;
  readonly onRestoreGeneralDefaults: () => void;
  readonly onReloadDiagnostic: () => void;
  readonly onResetDiagnosticOverwrite: () => void;
  readonly onChangeGeneral: <K extends keyof GeneralSettingsState>(key: K, value: GeneralSettingsState[K]) => void;
  readonly onResetGeneralField: (key: keyof GeneralSettingsState) => void;
  readonly onChangeDefaultRuntimeMode: (mode: RuntimeMode) => void;
  readonly onResetDefaultRuntimeMode: () => void;
  readonly onToggleProviderEnabled: (instanceId: string, enabled: boolean) => void;
  readonly onCommitProviderField: (
    instanceId: string,
    field: "binaryPath" | "homePath" | "launchArgs",
    value: string,
  ) => void;
  readonly onAddCustomModel: (instanceId: string, slug: string) => void;
  readonly onRemoveCustomModel: (instanceId: string, slug: string) => void;
  readonly onChangeWorkspacePolicy: <K extends "defaultThreadEnvMode" | "worktreesDirectory" | "newWorktreesStartFromOrigin">(
    key: K,
    value: WorkspacePolicyState[K],
  ) => void;
  readonly onResetWorkspaceField: (key: "defaultThreadEnvMode" | "worktreesDirectory" | "newWorktreesStartFromOrigin") => void;
  readonly onSelectProject: (projectId: string) => void;
  readonly onRenameProject: (projectId: string, name: string) => void;
  readonly onPinProject: (projectId: string, pinned: boolean) => void;
  readonly onArchiveProject: (projectId: string) => void;
  readonly onRestoreProject: (projectId: string) => void;
  readonly onCleanWorktree: (projectId: string, request: CleanWorktreeRequest) => void;
  readonly onCopyPath: (path: string) => void;
}
