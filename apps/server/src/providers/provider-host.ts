import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { ServerSettings } from "@workloom/contracts";
import { ProviderCredentialError, type ProviderHost } from "@workloom/provider-core";
import { Effect, Stream } from "effect";

export function providerPaths() {
  const baseDir = process.env.WORKLOOM_HOME ?? join(homedir(), ".workloom");
  const stateDir = resolve(process.env.WORKLOOM_STATE_DIR ?? join(baseDir, "state"));

  return {
      cwd: process.cwd(),
      baseDir,
      stateDir,
      providerStatusCacheDir: join(stateDir, "provider-status"),
      attachmentsDir: join(stateDir, "attachments"),
  };
}

export function createProviderHost(initialSettings: ServerSettings): ProviderHost {
  return {
    paths: providerPaths(),
    settings: {
      get: Effect.succeed(initialSettings),
      withSnapshot: (use) => Effect.suspend(() => use(initialSettings)),
      // shortcut: Settings are fixed at startup; replace when reload is introduced.
      changes: Stream.never,
      subscribe: Effect.succeed(Stream.never),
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