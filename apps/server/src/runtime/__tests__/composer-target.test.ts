import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Queue } from "effect";
import { post, readFrames, withHost } from "./host-harness.testkit.ts";

it.live("scopes snapshots to registered checkouts and rejects unsupported commands without launching", () =>
  Effect.promise(() => withHost(async ({ repo, url, provider }) => {
    const target = { instanceId: "codex", cwd: repo };
    const workspace = "/api/providers/workspace";
    await expect(post(url, workspace, target)).rejects.toThrow("Workspace:InvalidPath");
    await post(url, "/api/projects", { workspaceRoot: repo, name: "Demo" });
    writeFileSync(join(repo, "ok"), "ok");
    expect(await post(url, workspace, { ...target, cwd: "" })).toMatchObject({ cwd: "", skills: [] });
    expect(await post(url, workspace, { ...target, files: ["ok", "gone", "../escape"], references: ["missing"] }))
      .toMatchObject({ ...target, skills: [], slashCommands: [{ name: "/status" }], invalidFiles: ["gone", "../escape"], invalidReferences: ["missing"] });
    await expect(post(url, workspace, { ...target, instanceId: "missing" })).rejects.toThrow("ModelUnavailable");
    const path = "/api/providers/command";
    expect(await post(url, path, { ...target, name: "/status" })).toMatchObject({ ...target, result: "apiKey", name: "/status" });
    await expect(post(url, path, { ...target, name: "/compact" })).rejects.toThrow("Unsupported provider command");
    expect(await Effect.runPromise(Queue.size(provider.started))).toBe(0);
  })));

it.live("persists native adoption separately from unconfirmed mentions", () => Effect.promise(() =>
  withHost(async ({ url, provider }) => {
    await post(url, "/api/threads/launch", { threadId: "t", commandId: "a", binding: { projectId: null, worktreeId: null },
      selection: { instanceId: "codex", model: "test" }, prompt: "$one $two $100" });
    const turn = await Effect.runPromise(Queue.take(provider.started));
    const read = () => fetch(url + "/api/threads/t").then(response => response.json());
    const abort = new AbortController();
    try {
      const next = await readFrames(url + "/api/threads/t/stream?afterSeq=" + (await read()).throughSeq, abort.signal);
      await Effect.runPromise(Deferred.succeed(provider.gate, undefined));
      await Effect.runPromise(Queue.offer(provider.events, { ...turn, type: "turn.terminal", providerTurnId: "turn-" + turn.runId,
        providerSessionId: "session", at: new Date().toISOString(), status: "completed", adoptedSkills: ["two"] }));
      while ((await next()).type !== "live.terminal") { /* wait for commit */ }
      expect((await read()).runs[0].result.skills).toEqual([{ name: "one", status: "unknown" }, { name: "two", status: "adopted" }]);
    } finally { abort.abort(); }
  })));
