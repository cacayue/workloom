import { mkdirSync, mkdtempDisposableSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { tmpdir } from "node:os";
import { NodeServices } from "@effect/platform-node";
import { makeCodexAppServerClient } from "../app-server-client.ts";
import { initializeCodexClient } from "../_internal/launch.ts";
import { codexSkills, executeCodexCommand } from "../_internal/composer.ts";
import { defaultCodexSettings } from "../codex-driver.ts";

it("discovers user and checkout skills without following links", async () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "composer-skills-"));
  const repo = temp.path;
  const home = join(repo, "home");
  const add = (dir: string, name: string) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "---\nname: " + name + "\ndescription: Example\n---\n");
  };
  add(join(home, "skills/user"), "user");
  add(join(repo, ".agents/skills/team/one"), "one");
  add(join(repo, "outside"), "hidden");
  symlinkSync(join(repo, "outside"), join(repo, ".agents/skills/link"));
  const skills = await codexSkills({ ...defaultCodexSettings(), homePath: home }, { HOME: home }, repo);
  expect(skills.map(skill => [skill.name, skill.scope])).toEqual([["one", "project"], ["user", "user"]]);
});

it.live("waits for Codex account/read over the initialized stdio connection", () =>
  Effect.gen(function* () {
    const client = yield* makeCodexAppServerClient({
      binaryPath: process.execPath, useDefaultAppServerArgs: false,
      args: [join(import.meta.dirname, "../_internal/mock-app-server-peer.ts"), "handshake"],
    });
    const initialize = yield* initializeCodexClient(client);
    const result = yield* Effect.promise(() => executeCodexCommand(
      () => Effect.succeed({ client, initialize, alive: () => true }), process.cwd(), "/status", new AbortController().signal));
    expect(result).toBe("apiKey");
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)));
