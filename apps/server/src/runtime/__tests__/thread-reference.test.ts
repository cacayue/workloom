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

it.live("round-trips structured promptFragments across queued send, edit, reopen, multiline Unicode, duplicate same-name IDs, and rejects mismatches", () =>
  Effect.promise(() => withHost(async ({ url, repo, provider }) => {
    const { thread } = await projectThread(url, repo);
    await Effect.runPromise(Queue.take(provider.started));

    const putPreset = async (body: unknown) => {
      const response = await fetch(url + "/api/presets", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error("/api/presets: " + await response.text());
      return response.json();
    };
    const presetA = await putPreset({
      name: "Amber",
      description: "First Amber preset",
      selection: { instanceId: "codex", model: "test" },
      projectId: thread.projectId,
    });
    const presetB = await putPreset({
      name: "Amber",
      description: "Second Amber preset",
      selection: { instanceId: "codex", model: "test" },
      projectId: thread.projectId,
    });

    const fragments = [
      { kind: "text" as const, text: "第一行 😀\n普通文本 @Amber；真正点名 " },
      { kind: "preset" as const, presetId: presetA.id, label: "Amber" },
      { kind: "text" as const, text: " 与同名 " },
      { kind: "preset" as const, presetId: presetB.id, label: "Amber" },
      { kind: "text" as const, text: " 结束" },
    ];
    const prompt = "第一行 😀\n普通文本 @Amber；真正点名 @Amber 与同名 @Amber 结束";
    const sendCmd = {
      commandId: "cmd-queued-fragments",
      prompt,
      promptFragments: fragments,
      deliveryMode: "queue",
      selection,
      executionMentions: [
        { kind: "preset" as const, presetId: presetA.id },
        { kind: "preset" as const, presetId: presetB.id },
      ],
    };

    // Mismatched fragments must be rejected with 400 and different fragments on same commandId must conflict.
    const badRes = await fetch(url + "/api/threads/t/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...sendCmd, commandId: "cmd-bad", prompt: "changed prompt" }),
    });
    expect(badRes.status).toBe(400);

    const accepted = await post(url, "/api/threads/t/send", sendCmd);
    const inputId = accepted.receipt.inputId as string;

    const altFragments = [
      { kind: "text" as const, text: "第一行 😀\n普通文本 " },
      { kind: "preset" as const, presetId: presetA.id, label: "Amber" },
      { kind: "text" as const, text: "；真正点名 @Amber 与同名 " },
      { kind: "preset" as const, presetId: presetB.id, label: "Amber" },
      { kind: "text" as const, text: " 结束" },
    ];
    expect((await post(url, "/api/threads/t/send", { ...sendCmd, promptFragments: altFragments })).kind).toBe("commandConflict");

    const snapBeforeEdit = await fetch(url + "/api/threads/t").then(r => r.json());
    const queuedBeforeEdit = snapBeforeEdit.inputs.find((i: { id: string }) => i.id === inputId);
    expect(queuedBeforeEdit.promptFragments).toEqual(fragments);

    // Edit queued message: remove plain-text `@Amber` prefix, keeping both real chips intact.
    const editedFragments = [
      { kind: "text" as const, text: "真正点名 " },
      { kind: "preset" as const, presetId: presetA.id, label: "Amber" },
      { kind: "text" as const, text: " 与同名 " },
      { kind: "preset" as const, presetId: presetB.id, label: "Amber" },
      { kind: "text" as const, text: " 结束" },
    ];
    await post(url, `/api/threads/t/inputs/${inputId}`, {
      kind: "edit",
      prompt: "真正点名 @Amber 与同名 @Amber 结束",
      promptFragments: editedFragments,
      executionMentions: [
        { kind: "preset", presetId: presetA.id },
        { kind: "preset", presetId: presetB.id },
      ],
      references: [],
    });

    const snapAfterEdit = await fetch(url + "/api/threads/t").then(r => r.json());
    const queuedAfterEdit = snapAfterEdit.inputs.find((i: { id: string }) => i.id === inputId);
    expect(queuedAfterEdit.prompt).toBe("真正点名 @Amber 与同名 @Amber 结束");
    expect(queuedAfterEdit.promptFragments).toEqual(editedFragments);
    const expandAfterEdit = await post(url, "/api/threads/t/segment", { threadId: "t", view: "input", inputId });
    expect(expandAfterEdit.first.promptFragments).toEqual(editedFragments);
    expect(expandAfterEdit.first.executionMentions).toEqual([
      { kind: "preset", presetId: presetA.id },
      { kind: "preset", presetId: presetB.id },
    ]);
  })));
