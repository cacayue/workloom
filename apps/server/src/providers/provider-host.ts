import { runtimePaths } from "../shared/runtime-paths.ts";
import type { ServerSettings } from "@workloom/contracts";
import { ProviderCredentialError, type ProviderHost } from "@workloom/provider-core";
import { Effect, Stream } from "effect";

export function createProviderHost(source: ServerSettings | (() => ServerSettings), changes: Stream.Stream<ServerSettings> = Stream.never, paths = runtimePaths()): ProviderHost {
  const current = typeof source === "function" ? source : () => source;
  return {
    paths,
    settings: {
      get: Effect.sync(current),
      withSnapshot: (use) => Effect.suspend(() => use(current())),
      changes,
      subscribe: Effect.succeed(changes),
    },
    shouldRunBackgroundWork: () => Effect.succeed(false),
    credentials: (_namespace, bindingId) => Effect.succeed({
      binding: { owner: "workloom", key: bindingId },
      get: Effect.fail(new ProviderCredentialError({ operation: "get" })),
      set: () => Effect.fail(new ProviderCredentialError({ operation: "set" })),
      remove: Effect.fail(new ProviderCredentialError({ operation: "remove" })),
    }),
  };
}