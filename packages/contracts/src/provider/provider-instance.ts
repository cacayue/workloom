import type { SecretReference } from "../settings/secret-reference.ts";

export type ProviderDriverKind = string;
export type ProviderInstanceId = string;
type ProviderInstanceEnvironmentVariableName = string;

interface ProviderInstanceEnvironmentVariable {
  readonly name: ProviderInstanceEnvironmentVariableName;
  readonly value: string | SecretReference;
  readonly sensitive: boolean;
  readonly valueRedacted?: boolean;
}

type ProviderInstanceEnvironment = ReadonlyArray<ProviderInstanceEnvironmentVariable>;

/** Drivers decode their own config; unknown-driver envelopes round-trip verbatim across versions. */
export interface ProviderInstanceConfig {
  readonly driver: ProviderDriverKind;
  readonly displayName?: string;
  readonly accentColor?: string;
  readonly environment?: ProviderInstanceEnvironment;
  readonly enabled?: boolean;
  readonly config?: unknown;
}
