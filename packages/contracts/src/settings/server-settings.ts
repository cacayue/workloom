import type { ModelSelection } from "../provider/model-selection.ts";
import type { ProviderInstanceConfig, ProviderInstanceId } from "../provider/provider-instance.ts";
import type { RuntimeMode } from "../provider/provider-policy.ts";
import type { ThreadEnvMode } from "../workspace/environment.ts";
import type { ProjectScript } from "../workspace/project-settings.ts";
import type { SecretProviderId, SettingsSecretValue } from "./secret-reference.ts";

type TextGeneratorKind = "openaiCompatible" | "anthropic";

/** Keys share the provider instance ID namespace. */
interface TextGeneratorConfig {
  readonly kind: TextGeneratorKind;
  readonly label?: string;
  readonly baseUrl: string;
  readonly apiKey: SettingsSecretValue;
  readonly enabled: boolean;
}

interface SecretProviderConfig {
  readonly kind: string;
  readonly label: string;
  /** The selected secret provider interprets this configuration. */
  readonly config?: unknown;
}

export interface ServerSettings {
  readonly continueThreadsAfterRestart: boolean;
  readonly worktreesDirectory: string;
  readonly defaultModelSelection: ModelSelection | null;
  readonly defaultRuntimeMode: RuntimeMode;
  /** Null leaves environment selection to the project or Host. */
  readonly defaultThreadEnvMode: ThreadEnvMode | null;
  readonly newWorktreesStartFromOrigin: boolean;
  readonly defaultProjectScripts: readonly ProjectScript[];
  readonly providerInstances: Readonly<Record<ProviderInstanceId, ProviderInstanceConfig>>;
  readonly textGenerators: Readonly<Record<ProviderInstanceId, TextGeneratorConfig>>;
  readonly secretProviders: Readonly<Record<SecretProviderId, SecretProviderConfig>>;
}
