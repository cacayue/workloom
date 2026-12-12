import { renameSync, mkdirSync } from "node:fs";
import { expect, it } from "@effect/vitest";
import { Effect, Queue } from "effect";
import { finishTurn, post, projectThread, readFrames, withHost } from "./host-harness.testkit.ts";
import { authorizeReferences } from "../thread-reference.ts";

const selection = { instanceId: "codex", model: "test" };
const references = [{ kind: "thread", threadId: "t" }] as const;
const send = { commandId: "send", prompt: "second", selection, references };

it("denies a source in the current caller scope without disclosing the reason", async () => {
  const command = { ...send, scope: "limited", threadId: "other" };
  await expect(authorizeReferences(command, (scope, id) => {
    if (scope === "limited" && id === "t") throw new Error("private title");
  })).rejects.toThrow("Thread:NotFound");
});

it.live("replays launch and send, projects only accepted references and leaves archived sources untouched", () =>
  Effect.promise(() => withHost(async ({ url, repo, provider }) => {
    const { thread } = await projectThread(url, repo);
    const turn = await Effect.runPromise(Queue.take(provider.started));
    const snapshot = (id: string) => fetch(url + "/api/threads/" + id).then(r => r.json());
    const initial = await snapshot("t");
    expect(initial.inputs[0]).not.toHaveProperty("references");
    const abort = new AbortController();
    try {
      const next = await readFrames(url + "/api/threads/t/stream?afterSeq=" + initial.throughSeq, abort.signal);
      await finishTurn(provider, turn);
      while ((await next()).type !== "live.terminal") { /* wait for commit */ }
    } finally { abort.abort(); }
    const launch = { ...send, commandId: "ref", threadId: "t-replay", binding: { projectId: thread.projectId, worktreeId: null } };
    const accepted = await post(url, "/api/threads/launch", launch);
    const dispatched = await Effect.runPromise(Queue.take(provider.started));
    expect(dispatched.prompt).toBe(launch.prompt);
    expect(dispatched.hostInstructions).toContainEqual(expect.objectContaining({
      key: "thread_references", kind: "workspace_context", text: expect.stringContaining('"messages":[{"role":"user","text":"first"}]'),
    }));
    const path = "/api/threads/t-replay";
    const read = (suffix = "") => fetch(url + path + "/reference?sourceId=t" + suffix).then(r => r.json());
    expect(await read()).toEqual({ status: "active", threadId: "t", title: "first" });
    for (const [action, status] of [["settle", "settled"], ["archive", "archived"]]) {
      expect((await fetch(url + "/api/threads/t/" + action, { method: "POST" })).ok).toBe(true);
      expect(await read()).toMatchObject({ status });
    }
    const archived = await snapshot("t");
    expect((await post(url, "/api/threads/launch", launch)).receipt).toEqual(accepted.receipt);
    expect((await post(url, "/api/threads/launch", { ...launch, references: [] })).kind).toBe("commandConflict");
    const result = await post(url, path + "/send", send);
    expect((await post(url, path + "/send", send)).receipt).toEqual(result.receipt);
    expect((await post(url, path + "/send", { ...send, references: [{ kind: "thread", threadId: "missing" }] })).kind).toBe("commandConflict");
    expect(await read("&inputId=wrong")).toEqual({ status: "unavailable" });
    expect(await read("&inputId=" + accepted.receipt.inputId)).toEqual({
      status: "archived", threadId: "t", title: "first", messages: [{ role: "user", text: "first" }],
    });
    expect((await snapshot("t-replay")).inputs).toEqual([expect.objectContaining({ references }), expect.objectContaining({ references })]);
    expect(await snapshot("t")).toEqual(archived);
    renameSync(repo, repo + "-moved");
    expect(await read("&inputId=" + accepted.receipt.inputId)).toEqual({ status: "unavailable" });
    expect(await read()).toEqual({ status: "unavailable" });
    expect((await post(url, path + "/send", send)).receipt).toEqual(result.receipt);
  })));

it.live("rejects missing, foreign project and isolated checkout references without creating a target", () =>
  Effect.promise(() => withHost(async ({ url, repo, provider }) => {
    const { thread } = await projectThread(url, repo, true);
    const turn = await Effect.runPromise(Queue.take(provider.started));
    await finishTurn(provider, turn);
    const workspaceRoot = repo + "-foreign";
    mkdirSync(workspaceRoot);
    const foreign = await post(url, "/api/projects", { name: "Other", workspaceRoot });
    for (const projectId of [null, foreign.id, thread.projectId]) {
      for (const threadId of ["t", "missing"]) {
        await expect(post(url, "/api/threads/launch", { ...send, threadId: "target", binding: { projectId, worktreeId: null },
          references: [{ kind: "thread", threadId }] })).rejects.toThrow("Thread:NotFound");
      }
    }
    expect((await fetch(url + "/api/threads/target")).status).toBe(404);
    const binding = { projectId: foreign.id, worktreeId: null };
    await post(url, "/api/threads/launch", { commandId: "plain", threadId: "target", prompt: "plain", binding, selection });
    const path = "/api/threads/target";
    await expect(post(url, path + "/send", send)).rejects.toThrow("Thread:NotFound");
    for (const id of ["t", "missing"]) {
      const response = await fetch(url + path + "/reference?sourceId=" + id);
      expect(await response.json()).toEqual({ status: "unavailable" });
    }
  })));
