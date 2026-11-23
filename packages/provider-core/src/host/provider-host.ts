import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as Stream from "effect/Stream";
import type * as Scope from "effect/Scope";

import type { ProviderCredentialError } from "./errors.ts";
import type { ErrorInfo,ProviderInstanceId, ServerSettings } from "@workloom/contracts";

export interface ProviderCredentials {
  readonly binding: { readonly owner: "workloom"; readonly key: string };
  readonly get: Effect.Effect<Option.Option<Uint8Array>, ProviderCredentialError>;
  readonly set: (credentials: Uint8Array) => Effect.Effect<void, ProviderCredentialError>;
  readonly remove: Effect.Effect<void, ProviderCredentialError>;
}

export interface ProviderHostPaths {
  readonly cwd: string;
  readonly baseDir: string;
  readonly stateDir: string;
  readonly providerStatusCacheDir: string;
  readonly attachmentsDir: string;
}

export interface ProviderBackgroundScope {
  readonly type: "provider-status";
  readonly instanceId?: ProviderInstanceId;
}

export interface ProviderHost {
  readonly paths: ProviderHostPaths;
  readonly settings: {
    readonly get: Effect.Effect<ServerSettings, ErrorInfo>;
    readonly withSnapshot: <A, E, R>(
      use: (settings: ServerSettings) => Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E | ErrorInfo, R>;
    readonly changes: Stream.Stream<ServerSettings>;
    readonly subscribe: Effect.Effect<Stream.Stream<ServerSettings>, never, Scope.Scope>;
  };
  readonly shouldRunBackgroundWork: (
    scope: ProviderBackgroundScope,
  ) => Effect.Effect<boolean>;
  readonly awaitServerReady?: Effect.Effect<void>;
  readonly credentials: (
    namespace: string,
    bindingId: string,
  ) => Effect.Effect<ProviderCredentials>;
}