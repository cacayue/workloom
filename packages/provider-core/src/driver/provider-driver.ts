import type { ProviderDriverKind, ProviderEditableField, ProviderInstanceId } from "@workloom/contracts";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import type { ProviderInstance } from "./provider-instance.ts";
import type { ProviderDriverError } from "../host/errors.ts";
import type { ProviderHost } from "../host/provider-host.ts";

export interface ProviderDriverMetadata {
  readonly displayName: string;
  /** Defaults to true; false rejects multiple instances of a global resource. */
  readonly supportsMultipleInstances?: boolean;
  readonly hasDefaultInstance?: boolean;
  readonly editableFields?: readonly ProviderEditableField[];
  readonly authGuidance?: {
    readonly cliCommand?: string;
    readonly documentationUrl?: string;
  };
}

export type ResolvedProviderInstanceEnvironment = ReadonlyArray<{
  readonly name: string;
  readonly value: string;
  readonly sensitive: boolean;
  readonly valueRedacted?: boolean;
}>;

export interface ProviderDriverCreateInput<Config> {
  readonly instanceId: ProviderInstanceId;
  readonly displayName: string | undefined;
  readonly accentColor?: string | undefined;
  readonly environment: ResolvedProviderInstanceEnvironment;
  readonly enabled: boolean;
  readonly config: Config;
}

export type EditableConfigParseResult<T = Record<string, unknown>> =
  | { readonly success: true; readonly data: T }
  | { readonly success: false; readonly message?: string };

export interface ProviderDriver<Config, R = never> {
  readonly driverKind: ProviderDriverKind;
  /** Project-scoped by default. Instance-wide readers can import after a worktree disappears. */
  readonly historyScope?: "instance" | "project";
  readonly metadata: ProviderDriverMetadata;
  readonly parseEditableConfig?: (raw: unknown) => EditableConfigParseResult;
  readonly parseConfig?: (raw: unknown) => Config;
  readonly defaultConfig: () => Config;
  readonly create: (
    input: ProviderDriverCreateInput<Config>,
    host: ProviderHost,
  ) => Effect.Effect<ProviderInstance, ProviderDriverError, R | Scope.Scope>;
}
