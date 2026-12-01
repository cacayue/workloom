import { homedir } from "node:os";
import { lstat, mkdir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { RuntimeMode, ServerSettings } from "@workloom/contracts";
import { ProviderCredentialError, type ProviderHost } from "@workloom/provider-core";
import { Effect, Stream } from "effect";

import { RuntimeError } from "../runtime/runtime-errors.ts";
import { verifyNonGitDirectory } from "../runtime/workspace.ts";

export async function resolveScratchDirectory(stateDir: string, mode: RuntimeMode, expected?: string) {
  try {
    const state = await realpath(stateDir);
    const scratch = join(state, "scratch");
    if (expected !== undefined && expected !== scratch) throw new RuntimeError("Runtime:WorktreeUnavailable");
    if (expected === undefined) {
      await verifyNonGitDirectory(state, mode);
      await mkdir(scratch, { mode: 0o700 }).catch((error: unknown) => {
        if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
      });
    }
    if (!(await lstat(scratch)).isDirectory()) throw new RuntimeError("Runtime:WorktreeUnavailable");
    return await verifyNonGitDirectory(scratch, mode);
  } catch {
    throw new RuntimeError("Runtime:WorktreeUnavailable");
  }
}

export function createProviderHost(initialSettings: ServerSettings): ProviderHost {
  const baseDir = process.env.WORKLOOM_HOME ?? join(homedir(), ".workloom");
  const stateDir = resolve(process.env.WORKLOOM_STATE_DIR ?? join(baseDir, "state"));

  return {
    paths: {
      cwd: process.cwd(),
      baseDir,
      stateDir,
      providerStatusCacheDir: join(stateDir, "provider-status"),
      attachmentsDir: join(stateDir, "attachments"),
    },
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