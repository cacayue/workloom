import { constants } from "node:fs";
import { open, opendir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { Effect } from "effect";
import type { CodexSettings, ServerProvider } from "@workloom/contracts";
import { scanSkills, type SkillSource } from "@workloom/provider-core";
import type { AcquireClient } from "./client-lease.ts";
import { resolveRuntimePaths } from "./settings.ts";

function disk(root: string): SkillSource {
  async function checked(relative: string) {
    const path = resolve(root, relative);
    if (path !== root && !path.startsWith(root + sep)) return;
    return await realpath(path).catch(() => null) === path ? path : undefined;
  }
  return {
    async *children(directory) {
      const path = await checked(directory);
      if (!path) return;
      const dir = await opendir(path).catch(() => null);
      if (!dir) return;
      for await (const item of dir) {
        if (item.isFile() || item.isDirectory()) yield { name: item.name, directory: item.isDirectory() };
      }
    },
    async *chunks(file, limit) {
      const path = await checked(file);
      if (!path) return;
      const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => null);
      if (!handle) return;
      try {
        if (!(await handle.stat()).isFile()) return;
        const buffer = Buffer.alloc(512);
        while (limit > 0) {
          const { bytesRead } = await handle.read(buffer, 0, Math.min(limit, buffer.length));
          if (!bytesRead) break;
          limit -= bytesRead;
          yield buffer.subarray(0, bytesRead);
        }
      } finally { await handle.close(); }
    },
  };
}

export async function codexSkills(settings: CodexSettings, env: Readonly<Record<string, string>>, cwd: string) {
  const roots = [
    ...(cwd ? [{ root: resolve(cwd, ".agents/skills"), scope: "project" }] : []),
    { root: resolve(env.HOME || homedir(), ".agents/skills"), scope: "user" },
    { root: resolve(resolveRuntimePaths(settings, env).homePath, "skills"), scope: "user" },
  ];
  const result = new Map<string, ServerProvider["skills"][number]>();
  const budget = { entries: 4096, fileBytes: 16384, totalBytes: 1048576 };
  for (const { root, scope } of roots) {
    const scan = await scanSkills(disk(root), "recursive", budget);
    budget.entries -= scan.entries;
    budget.totalBytes -= scan.bytes;
    for (const skill of scan.skills) {
      if (!result.has(skill.name)) result.set(skill.name, { ...skill, path: join(root, skill.path), scope, enabled: true });
    }
  }
  return [...result.values()];
}

export function workspaceCodexSkills(acquire: AcquireClient, cwd: string) {
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const { client } = yield* acquire(cwd);
    const { data } = yield* client.request("skills/list", { cwds: [cwd], forceReload: true });
    const listing = data.find(item => resolve(item.cwd) === resolve(cwd));
    if (!listing || listing.errors.length) throw new Error("Codex could not read the complete workspace skill catalog.");
    return listing.skills.map(skill => ({
      ...skill, scope: skill.scope === "repo" ? "project" : "user",
    }));
  })).pipe(Effect.timeout("15 seconds")));
}

export async function executeCodexCommand(acquire: AcquireClient, cwd: string, name: string, signal: AbortSignal) {
  if (name !== "/status") throw new Error("Unsupported Codex command");
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const { client } = yield* acquire(cwd);
    const { account } = yield* client.request("account/read", {});
    return account?.type ?? "unauthenticated";
  })).pipe(Effect.timeout("15 seconds")), { signal });
}
