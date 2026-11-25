import type { ModelSelection } from "../provider/model-selection.ts";
import type { ProviderInstanceId } from "../provider/provider-instance.ts";
import type { RuntimeMode } from "../provider/provider-policy.ts";
import type { ThreadEnvMode, WorktreeSubmodules } from "./environment.ts";
import type { PullRequestMergeMethod } from "./pull-request.ts";

export type WorktreeKeepWhen = "any-local-files" | "uncommitted-changes" | "tracked-changes";

export interface WorktreeCleanupRules {
  readonly worktreeKeepWhen: WorktreeKeepWhen;
  /** Days before cleanup. Null disables this age limit. */
  readonly worktreeAfterDays: number | null;
  /** Days after settlement. Null disables this age limit. */
  readonly worktreeSettledAfterDays: number | null;
  readonly worktreeOnMerge: boolean;
  readonly worktreeOnDelete: boolean;
  readonly worktreeUnchanged: boolean;
}

/** Null inherits the default cleanup policy. */
export type WorktreeCleanup =
  | null
  | { readonly mode: "off" }
  | { readonly mode: "custom"; readonly rules: WorktreeCleanupRules };

export interface ProjectScript {
  readonly id: string;
  readonly name: string;
  readonly command: string;
  readonly runOnWorktreeCreate: boolean;
  readonly runOnSettle?: boolean;
  readonly stopOnSettle?: boolean;
  readonly async?: boolean;
  readonly previewUrl?: string;
  readonly autoOpenPreview?: boolean;
}

export type SourceControlWritingStyleMode = "repo_conventions" | "conventional_commits" | "custom";

export interface SourceControlWritingStyleSettings {
  readonly mode: SourceControlWritingStyleMode;
  readonly customInstructions: string;
  readonly followChangeRequestTemplates: boolean;
}

export type BranchNamingMode = "static" | "semantic" | "custom";

export interface BranchNamingOptions {
  readonly mode: BranchNamingMode;
  readonly prefix: string;
  readonly instructions: string;
}

export interface ProjectProviderInstanceOverride {
  readonly enabled?: boolean;
}

export const PROJECT_SCOPED_SERVER_SETTING_KEYS = [
  "defaultModelSelection",
  "defaultRuntimeMode",
  "defaultThreadEnvMode",
  "newWorktreesStartFromOrigin",
  "defaultProjectScripts",
] as const;

export type ProjectScopedServerSettingKey = (typeof PROJECT_SCOPED_SERVER_SETTING_KEYS)[number];

/** Omitted fields inherit the corresponding defaults. */
export interface ProjectSettingsOverrides {
  readonly defaultModelSelection?: ModelSelection | null;
  readonly defaultRuntimeMode?: RuntimeMode;
  readonly defaultThreadEnvMode?: ThreadEnvMode;
  readonly newWorktreesStartFromOrigin?: boolean;
  readonly defaultProjectScripts?: readonly ProjectScript[];
  readonly worktreeCleanup?: WorktreeCleanup;
  readonly worktreeSubmodules?: WorktreeSubmodules;
  readonly sourceControlWritingStyle?: SourceControlWritingStyleSettings;
  readonly branchNamingMode?: BranchNamingMode;
  readonly branchNamePrefix?: string;
  readonly branchNameInstructions?: string;
  readonly pullRequestMergeMethod?: PullRequestMergeMethod | null;
  readonly providerInstances?: Readonly<Record<ProviderInstanceId, ProjectProviderInstanceOverride>>;
}
