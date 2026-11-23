import type { AcpRegistryUrlAuthAction } from "./acp-registry.ts";
import type { ModelCapabilities, ProviderOptionDescriptor } from "./model.ts";
import type { ProviderDriverKind, ProviderInstanceId } from "./provider-instance.ts";
import type { RuntimeMode } from "./provider-policy.ts";
import type { ServerProviderUsageLimits } from "./provider-usage-limits.ts";
import type { IsoDateTime } from "../shared/primitives.ts";

export interface ServerProviderContinuation {
  readonly groupKey: string;
}

export interface ServerProviderSlashCommandInput {
  readonly hint: string;
}

export interface ServerProviderSlashCommand {
  readonly name: string;
  readonly description?: string;
  readonly input?: ServerProviderSlashCommandInput;
}

export interface ServerProviderSkill {
  readonly name: string;
  readonly description?: string;
  readonly path: string;
  readonly scope?: string;
  readonly enabled: boolean;
  readonly displayName?: string;
  readonly shortDescription?: string;
  /** Claude disable-model-invocation: only users can invoke; composers must offer a slash command. */
  readonly userInvocationOnly?: boolean;
  /** Claude user-invocable:false: only agents can invoke; composers must hide the slash command. */
  readonly userInvocable?: boolean;
}

export interface ServerProviderModel {
  readonly slug: string;
  readonly name: string;
  readonly shortName?: string;
  readonly subProvider?: string;
  readonly aliases?: ReadonlyArray<string>;
  readonly badge?: "new";
  readonly isCustom: boolean;
  readonly isDefault?: boolean;
  readonly isLegacy?: boolean;
  // False when the provider can run this model in sessions but not for
  // application text generation. Absent means supported.
  readonly supportsTextGeneration?: boolean;
  readonly capabilities: ModelCapabilities | null;
}

export interface ServerProviderWorkspaceSnapshot {
  readonly cwd: string;
  readonly checkedAt: IsoDateTime;
  readonly slashCommands: ReadonlyArray<ServerProviderSlashCommand>;
  readonly slashCommandsPending?: boolean;
  readonly skills: ReadonlyArray<ServerProviderSkill>;
  readonly optionDescriptors?: ReadonlyArray<ProviderOptionDescriptor>;
  // Absent means the provider's machine `models`, which keeps most snapshots small.
  readonly models?: ReadonlyArray<ServerProviderModel>;
  readonly modelsPending?: boolean;
}

export type ServerProviderState = "ready" | "warning" | "error" | "disabled";

export type ServerProviderAuthStatus = "authenticated" | "unauthenticated" | "unknown";

export interface ServerProviderAuth {
  readonly status: ServerProviderAuthStatus;
  readonly type?: string;
  readonly label?: string;
  readonly email?: string;
  readonly action?: AcpRegistryUrlAuthAction;
  readonly canLogout?: boolean;
  readonly subscriptionSharing?: boolean;
  readonly profileId?: string;
  readonly workspaceId?: string;
  /** Origin of the custom endpoint the instance sends its requests to. */
  readonly endpoint?: string;
}

/** Unavailable snapshots must set installed and enabled false. */
export type ServerProviderAvailability = "available" | "unavailable";

export interface ServerProviderUpdateRequiredModel {
  readonly slug: string;
  readonly name: string;
  readonly badge?: "new";
  readonly minVersion: string;
}

export type ServerProviderVersionAdvisoryStatus = "unknown" | "current" | "behind_latest";

export interface ServerProviderVersionAdvisory {
  readonly status: ServerProviderVersionAdvisoryStatus;
  readonly currentVersion: string | null;
  readonly latestVersion: string | null;
  readonly updateCommand: string | null;
  readonly canUpdate: boolean;
  readonly canInstallVersion?: boolean;
  readonly checkedAt: IsoDateTime | null;
  readonly message: string | null;
}

export type ServerProviderUpdateStatus =
  | "idle"
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "unchanged";

export interface ServerProviderUpdateState {
  readonly status: ServerProviderUpdateStatus;
  readonly startedAt: IsoDateTime | null;
  readonly finishedAt: IsoDateTime | null;
  readonly message: string | null;
  readonly output: string | null;
}

export type ServerProviderCompatibilityStatus =
  | "unknown"
  | "supported"
  | "graceful"
  | "unsupported"
  | "broken";

export interface ServerProviderCompatibilityAdvisory {
  readonly status: ServerProviderCompatibilityStatus;
  readonly latestVersionStatus?: ServerProviderCompatibilityStatus;
  readonly message: string | null;
  readonly recommendedVersion: string | null;
  readonly recommendedRange: string | null;
}

export interface ServerProvider {
  // Only instanceId is stable enough for provider routing.
  readonly instanceId: ProviderInstanceId;
  readonly driver: ProviderDriverKind;
  readonly displayName?: string;
  readonly accentColor?: string;
  // Validate driver-supplied remote icons against the driver's trusted origin.
  readonly iconUrl?: string;
  readonly badgeLabel?: string;
  readonly continuation?: ServerProviderContinuation;
  readonly showInteractionModeToggle?: boolean;
  readonly reportsContextWindow?: boolean;
  readonly supportedRuntimeModes?: ReadonlyArray<RuntimeMode>;
  readonly supportsConversationRollback?: boolean;
  readonly supportsTextGeneration?: boolean;
  readonly setup?: {
    readonly canAuthenticate: boolean;
    readonly canInstall: boolean;
    readonly documentationUrl?: string;
  };
  readonly nativeSessions?: {
    readonly canList: boolean;
    readonly canLoad: boolean;
    readonly canResume: boolean;
    readonly canDelete?: boolean;
  };
  readonly configurableProviders?: boolean;
  readonly runtimePaths?: {
    readonly homePath: string;
    readonly shadowHomePath: string | null;
  };
  readonly enabled: boolean;
  readonly installed: boolean;
  readonly version: string | null;
  // Version reported by the installed CLI for a local provider with a separate
  // server. Null means unknown; absence keeps legacy snapshots on `version`.
  readonly installedVersion?: string | null;
  readonly status: ServerProviderState;
  readonly auth: ServerProviderAuth;
  readonly checkedAt: IsoDateTime;
  readonly message?: string;
  readonly availability?: ServerProviderAvailability;
  readonly unavailableReason?: string;
  readonly models: ReadonlyArray<ServerProviderModel>;
  // Kept apart from `models` so clients that predate it never offer them.
  readonly updateRequiredModels?: ReadonlyArray<ServerProviderUpdateRequiredModel>;
  readonly slashCommands: ReadonlyArray<ServerProviderSlashCommand>;
  readonly skills: ReadonlyArray<ServerProviderSkill>;
  readonly workspaceSnapshots?: ReadonlyArray<ServerProviderWorkspaceSnapshot>;
  /**
   * Set when the server rescanned a workspace after a session start and its skills or commands
   * changed. Clients holding fetched workspace snapshots for this provider fetch them again.
   */
  readonly workspaceRescannedAt?: IsoDateTime;
  readonly usageLimits?: ServerProviderUsageLimits;
  readonly versionAdvisory?: ServerProviderVersionAdvisory;
  readonly compatibilityAdvisory?: ServerProviderCompatibilityAdvisory;
  readonly updateState?: ServerProviderUpdateState;
  /**
   * Stands for the machine slash commands and skills, which are then left out. Sent to clients
   * that ask for catalog digests; they load both lists with their next cwd snapshot.
   */
  readonly catalogDigest?: string;
  /** Set by the client, never sent: the `catalogDigest` its slash commands and skills belong to. */
  readonly loadedCatalogDigest?: string;
}
