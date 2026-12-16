import { renameSync, mkdirSync } from "node:fs";
import { expect, it } from "@effect/vitest";
import { Effect, Queue } from "effect";
import { threadMarkdown } from "@workloom/contracts";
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

it.live("keeps partial edit fragments consistent across same-name preset swap, SSE, mixed file+thread refs, conflicts, and dispatch", () =>
  Effect.promise(() => withHost(async ({ url, repo, provider }) => {
    const project = await post(url, "/api/projects", { name: "Demo", workspaceRoot: repo });
    // Launch, finish, and settle source thread first so its session closes and does not contend on provider.events.
    await post(url, "/api/threads/launch", {
      commandId: "src-launch",
      threadId: "t-src",
      prompt: "source thread",
      binding: { projectId: project.id, worktreeId: null },
      selection,
    });
    const srcTurn = await Effect.runPromise(Queue.take(provider.started));
    await finishTurn(provider, srcTurn);
    expect((await fetch(url + "/api/threads/t-src/settle", { method: "POST" })).ok).toBe(true);

    await post(url, "/api/threads/launch", {
      threadId: "t",
      commandId: "launch",
      prompt: "first",
      selection,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    const turn1 = await Effect.runPromise(Queue.take(provider.started));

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
      description: "First Amber",
      selection,
      projectId: project.id,
    });
    const presetB = await putPreset({
      name: "Amber",
      description: "Second Amber",
      selection,
      projectId: project.id,
    });
    const presetBob = await putPreset({
      name: "Bob",
      description: "Different name",
      selection,
      projectId: project.id,
    });

    const initialSnap = await fetch(url + "/api/threads/t").then(r => r.json());
    const abort = new AbortController();
    try {
      const nextFrame = await readFrames(url + "/api/threads/t/stream?afterSeq=" + initialSnap.throughSeq, abort.signal);

      // 1. Enqueue `普通 @Amber；真正 @Amber` where only the 2nd @Amber is bound to presetA.
      const queuedA = await post(url, "/api/threads/t/send", {
        commandId: "cmd-swap-ab",
        prompt: "普通 @Amber；真正 @Amber",
        promptFragments: [
          { kind: "text", text: "普通 @Amber；真正 " },
          { kind: "preset", presetId: presetA.id, label: "Amber" },
        ],
        deliveryMode: "queue",
        selection,
        executionMentions: [{ kind: "preset", presetId: presetA.id }],
      });
      const inputId = queuedA.receipt.inputId as string;

      // Partial edit swapping executionMentions A -> B (same name) without prompt or promptFragments.
      await post(url, `/api/threads/t/inputs/${inputId}`, {
        kind: "edit",
        executionMentions: [{ kind: "preset", presetId: presetB.id }],
      });

      const expectedSwapped = [
        { kind: "text", text: "普通 @Amber；真正 " },
        { kind: "preset", presetId: presetB.id, label: "Amber" },
      ];
      // Verify SSE stream delivers consistent hydrated inputUpdated + prompt_fragments_recorded for the swap.
      let sawHydratedSwap = false;
      let sawSwappedMarker = false;
      for (let i = 0; i < 20; i++) {
        const frame = await nextFrame();
        if (frame.type === "sync.event" && frame.entry.change.kind === "inputUpdated" && frame.entry.change.input.id === inputId) {
          if (JSON.stringify(frame.entry.change.input.promptFragments) === JSON.stringify(expectedSwapped)) {
            sawHydratedSwap = true;
          }
        }
        if (frame.type === "sync.event" && frame.entry.change.kind === "systemMarkerRecorded" &&
          frame.entry.change.marker.markerKind === "prompt_fragments_recorded" && frame.entry.change.marker.inputId === inputId &&
          JSON.stringify(frame.entry.change.marker.fragments) === JSON.stringify(expectedSwapped)) {
          sawSwappedMarker = true;
        }
        if (sawHydratedSwap && sawSwappedMarker) break;
      }
      expect(sawHydratedSwap).toBe(true);
      expect(sawSwappedMarker).toBe(true);

      const snapAfterSwap = await fetch(url + "/api/threads/t").then(r => r.json());
      expect(snapAfterSwap.inputs.find((i: { id: string }) => i.id === inputId)?.promptFragments).toEqual(expectedSwapped);
      const expandAfterSwap = await post(url, "/api/threads/t/segment", { threadId: "t", view: "input", inputId });
      expect(expandAfterSwap.first.promptFragments).toEqual(expectedSwapped);
      expect(expandAfterSwap.first.executionMentions).toEqual([{ kind: "preset", presetId: presetB.id }]);

      // Unsafe partial edits must reject 409 without mutating prompt or fragments.
      const wrongNameRes = await fetch(url + `/api/threads/t/inputs/${inputId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "edit", executionMentions: [{ kind: "preset", presetId: presetBob.id }] }),
      });
      expect(wrongNameRes.status).toBe(409);

      const ambiguousPromptRes = await fetch(url + `/api/threads/t/inputs/${inputId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "edit", prompt: "普通 @Amber；真正 @Amber!" }),
      });
      expect(ambiguousPromptRes.status).toBe(409);

      // Metadata-only edit preserves swapped fragments.
      await post(url, `/api/threads/t/inputs/${inputId}`, { kind: "edit", policy: { runtimeMode: "read-only" } });
      expect((await fetch(url + "/api/threads/t").then(r => r.json())).inputs.find((i: { id: string }) => i.id === inputId)?.promptFragments).toEqual(expectedSwapped);

      // Reopen-style second edit appending `!` keeps presetB cleanly in place and dispatches ONLY presetB.
      const appendedFragments = [...expectedSwapped, { kind: "text", text: "!" }];
      await post(url, `/api/threads/t/inputs/${inputId}`, {
        kind: "edit",
        prompt: "普通 @Amber；真正 @Amber!",
        promptFragments: appendedFragments,
        executionMentions: [{ kind: "preset", presetId: presetB.id }],
        references: [],
      });

      // 2. Mixed file + thread references: partial clearing of references preserves file chip, second save keeps both.
      const srcMd = threadMarkdown({ threadId: "t-src", title: "source thread" });
      const mixedFragments = [
        { kind: "text" as const, text: "看 " },
        { kind: "file" as const, path: "src/demo.ts", label: "demo.ts" },
        { kind: "text" as const, text: " 和 " },
        { kind: "thread" as const, threadId: "t-src", label: "source thread" },
      ];
      const mixedAccepted = await post(url, "/api/threads/t/send", {
        commandId: "cmd-mixed-ft",
        prompt: `看 @src/demo.ts 和 ${srcMd}`,
        promptFragments: mixedFragments,
        deliveryMode: "queue",
        selection,
        references: [{ kind: "thread", threadId: "t-src" }],
      });
      const mixedId = mixedAccepted.receipt.inputId as string;

      // Clear thread references without promptFragments: file chip must remain, thread link demotes to plain text.
      await post(url, `/api/threads/t/inputs/${mixedId}`, { kind: "edit", references: [] });
      const snapAfterClearRef = await fetch(url + "/api/threads/t").then(r => r.json());
      const clearedMixed = snapAfterClearRef.inputs.find((i: { id: string }) => i.id === mixedId);
      expect(clearedMixed.references).toEqual([]);
      expect(clearedMixed.prompt).toBe(`看 @src/demo.ts 和 ${srcMd}`);
      expect(clearedMixed.promptFragments).toEqual([
        { kind: "text", text: "看 " },
        { kind: "file", path: "src/demo.ts", label: "demo.ts" },
        { kind: "text", text: ` 和 ${srcMd}` },
      ]);

      // Restore mixed file + thread and save twice (`!` then `?`) as full reopen saves.
      await post(url, `/api/threads/t/inputs/${mixedId}`, {
        kind: "edit",
        prompt: `看 @src/demo.ts 和 ${srcMd}!`,
        promptFragments: [...mixedFragments, { kind: "text", text: "!" }],
        references: [{ kind: "thread", threadId: "t-src" }],
        executionMentions: [],
      });
      await post(url, `/api/threads/t/inputs/${mixedId}`, {
        kind: "edit",
        prompt: `看 @src/demo.ts 和 ${srcMd}!?`,
        promptFragments: [...mixedFragments, { kind: "text", text: "!?" }],
        references: [{ kind: "thread", threadId: "t-src" }],
        executionMentions: [],
      });
      const expandMixed = await post(url, "/api/threads/t/segment", { threadId: "t", view: "input", inputId: mixedId });
      expect(expandMixed.first.promptFragments).toEqual([...mixedFragments, { kind: "text", text: "!?" }]);
      expect(expandMixed.first.references).toEqual([{ kind: "thread", threadId: "t-src" }]);

      // Finish turn 1 and confirm turn 2 dispatches `普通 @Amber；真正 @Amber!` with ONLY presetB.
      await finishTurn(provider, turn1);
      const turn2 = await Effect.runPromise(Queue.take(provider.started));
      expect(turn2.prompt).toBe("普通 @Amber；真正 @Amber!");
      const mentionBlock = turn2.hostInstructions?.find(b => b.key === "execution_mentions");
      expect(mentionBlock?.text).toContain(presetB.id);
      expect(mentionBlock?.text).not.toContain(presetA.id);
      await finishTurn(provider, turn2);
      const turn3 = await Effect.runPromise(Queue.take(provider.started));
      expect(turn3.prompt).toBe(`看 @src/demo.ts 和 ${srcMd}!?`);
      await finishTurn(provider, turn3);
    } finally {
      abort.abort();
    }
  }, false, true)));
