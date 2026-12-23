import { request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { Effect, Queue } from "effect";
import { expect, it } from "vitest";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { type HostContext, withDelegationHost, httpJson, mcpCall, waitFor } from "./delegation-host.testkit.ts";

it("recovers a lost spawn receipt by requestKey across MCP reconnect and Host restart", async () => {
  const selection = { instanceId: "codex", model: "test" };
  const threadId = "receipts";
  const first = { requestKey: "part-A" };
  const second = { requestKey: "part-B" };
  const task = { title: "Review", prompt: "Check", runtimeMode: "read-only" };
  let presetId: string;
  let original: { delegationId: string; handle: string; childThreadId: string; boundRunId: string };
  const connect = async (provider: HostContext["provider"]) => {
    const turn = await Effect.runPromise(Queue.take(provider.started));
    expect(turn.threadId).toBe(threadId);
    const mount = provider.mountFor(turn.threadId);
    const call = (name: string, args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    await waitFor(() => call("agent_targets"), r => !r.isError);
    return { mount, call };
  };
  const beforeRestart = async ({ url, repo, provider }: HostContext) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    const preset = await httpJson<{ id: string }>(url, "/api/presets", {
      method: "PUT", body: JSON.stringify({ projectId: project.id, name: "Reviewer", description: "", selection }),
    });
    presetId = preset.body.id;
    expect((await httpJson(url, "/api/threads/launch", {
      method: "POST", body: JSON.stringify({ threadId, commandId: "start", prompt: "Review", selection,
        collaborationEnabled: true, binding: { projectId: project.id, worktreeId: null } }),
    })).status).toBe(200);
    const { mount, call } = await connect(provider);
    expect((await call("agent_spawn", { ...task, ...first, presetId: "missing" })).data.code).toBe("preset_missing");
    expect((await call("agent_ps", first)).data).toEqual([]);

    // Close the dedicated socket at response headers, without delivering the JSON receipt.
    await new Promise<void>((resolve, reject) => {
      const req = request(mount.endpointUrl, { method: "POST", agent: false,
        headers: { authorization: "Bearer " + mount.bearerToken, "content-type": "application/json" },
      }, res => {
        res.destroy();
        resolve();
      });
      req.on("error", reject);
      req.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "agent_spawn", arguments: { ...task, ...first, presetId } } }));
    });
    const a = await Effect.runPromise(Queue.take(provider.started));
    const other = await call("agent_spawn", { ...task, ...second, presetId });
    expect(other.isError).toBe(false);
    const b = await Effect.runPromise(Queue.take(provider.started));
    expect(b.threadId).not.toBe(a.threadId);
    const found = (await call("agent_ps", first)).data;
    expect(found).toMatchObject([{ ...first, title: task.title, presetId, childThreadId: a.threadId, boundRunId: a.runId }]);
    const { delegationId, handle, childThreadId, boundRunId } = found[0];
    expect(delegationId).not.toBe(other.data.delegationId);
    expect(handle).not.toBe(other.data.handle);
    original = { delegationId, handle, childThreadId, boundRunId };
    expect((await call("agent_ps", second)).data).toMatchObject([{ ...second, title: task.title, presetId,
      delegationId: other.data.delegationId, childThreadId: b.threadId, boundRunId: b.runId }]);
    expect((await call("agent_ps", { ...first, boundRunId: b.runId })).data).toEqual([]);
    await provider.completeTurn(a, "First");
    await provider.completeTurn(b, "Second");
    await waitFor(() => call("agent_ps"), r => r.data.length === 2 && r.data.every((item: { resultReady: boolean }) => item.resultReady));
  };
  await withDelegationHost(async ({ url, provider, repo }) => {
    expect((await httpJson(url, "/api/threads/" + threadId + "/send", {
      method: "POST", body: JSON.stringify({ selection, commandId: "recover", prompt: "Recover" }),
    })).status).toBe(200);
    const { call } = await connect(provider);
    const paths = runtimePaths({ WORKLOOM_HOME: join(repo, "..") }, repo);
    const db = new DatabaseSync(paths.dbPath, { readOnly: true });
    try {
      const version = () => db.prepare("PRAGMA data_version").get();
      const before = version();
      expect((await call("agent_ps", first)).data).toMatchObject([{ ...original, ...first, status: "completed",
        resultReady: true, consumptionState: "awaiting_read" }]);
      expect((await call("agent_ps", { ...first, includeTerminal: false })).data).toEqual([]);
      expect((await call("agent_ps", { requestKey: "part" })).data).toEqual([]);
      expect(version()).toEqual(before);
      expect((await call("agent_spawn", { ...task, ...first, presetId })).data.delegationId).toBe(original.delegationId);
      expect((await call("agent_spawn", { ...task, ...first, presetId, prompt: "Changed" })).data.code).toBe("request_key_conflict");
      expect(db.prepare("SELECT count(*) AS n FROM attempts WHERE run_id = ?").get(original.boundRunId)).toEqual({ n: 1 });
      expect((await call("agent_ps")).data).toHaveLength(2);
    } finally {
      db.close();
    }
  }, beforeRestart);
});

it("fences MCP follow-ups by the active input across queue edits and continuation, preserving direct sends and replay", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const parent = "/api/threads/owner";
    const post = async <T = unknown>(path: string, body?: object) => {
      const response = await httpJson<T>(url, path, { method: "POST", body: JSON.stringify(body) });
      expect(response.status).toBe(200);
      return response.body;
    };
    const project = await post<{ id: string }>("/api/projects", { name: "Demo", workspaceRoot: repo });
    const selection = { instanceId: "codex", model: "test" };
    await post("/api/threads/launch", { threadId: "owner", commandId: "launch", prompt: "Start", selection,
      collaborationEnabled: true, binding: { projectId: project.id, worktreeId: null } });
    const call = (name: string, args = {}) => {
      const mount = provider.mountFor("owner");
      return mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    };
    const activeParent = async () => {
      const turn = await Effect.runPromise(Queue.take(provider.started));
      expect(turn.threadId).toBe("owner");
      await waitFor(() => call("agent_targets"), r => !r.isError);
      return turn;
    };
    const first = await activeParent();
    const spawn = async (requestKey: string) => {
      const result = await call("agent_spawn", { prompt: "Review", title: "Reviewer", runtimeMode: "read-only", requestKey });
      expect(result.isError).toBe(false);
      const child = await Effect.runPromise(Queue.take(provider.started));
      expect(child.threadId).toBe(result.data.childThreadId);
      return child.threadId;
    };
    const a = await spawn("a");
    const b = await spawn("b");
    const follow = (childThreadId: string, commandId: string) => call("agent_follow_up", { childThreadId, commandId, prompt: "Review again" });
    const named = (childThreadId: string) => ({ kind: "child_thread", childThreadId });
    const focus = (id: string) => ({
      prompt: "@Reviewer", promptFragments: [{ ...named(id), label: "Reviewer" }], executionMentions: [named(id)],
    });
    const queued = await post<{ receipt: { inputId: string } }>(parent + "/send", {
      commandId: "next", selection, ...focus(b), deliveryMode: "queue",
    });
    await post(parent + "/inputs/" + queued.receipt.inputId, { kind: "edit", ...focus(a) });
    const original = await follow(b, "original");
    expect(original.data.kind).toBe("accepted");
    await provider.completeTurn(first);
    const focused = await activeParent();
    const readB = async () => {
      const { body } = await httpJson<{ inputs: { id: string }[]; runs: unknown[]; throughSeq: number }>(url, "/api/threads/" + b);
      const tasks = (await call("agent_ps", { includeTerminal: true })).data;
      return { inputs: body.inputs, runs: body.runs, throughSeq: body.throughSeq, tasks: tasks.length };
    };
    const before = await readB();
    expect((await follow(b, "wrong")).data.code).toBe("scope_not_enforceable");
    expect((await call("agent_follow_up", { childThreadId: b, commandId: "steer", prompt: "Focus", deliveryMode: "steer" })).data.code)
      .toBe("scope_not_enforceable");
    const beforeReplay = await readB();
    expect(beforeReplay.tasks).toBe(before.tasks);
    expect((await follow(b, "original")).data).toEqual(original.data);
    expect((await readB()).inputs.map(i => i.id)).toEqual(beforeReplay.inputs.map(i => i.id));
    expect((await follow(a, "original")).data.kind).toBe("commandConflict");
    expect(await readB()).toEqual(before);
    expect((await follow(a, "selected")).data.kind).toBe("accepted");
    expect((await call("agent_spawn", { prompt: "Replace" })).data.code).toBe("scope_not_enforceable");
    await provider.completeTurn(focused, undefined, "interrupted");
    await waitFor(() => httpJson<{ runs: { id: string; status: string }[] }>(url, parent),
      r => r.body.runs.some(run => run.id === focused.runId && run.status === "cancelled"));
    expect(await post(parent + "/resume", { commandId: "resume" })).toMatchObject({ kind: "manual_resume" });
    const resumed = await activeParent();
    expect(resumed.hostInstructions?.find(block => block.key === "execution_mentions")?.text).toContain(a);
    expect((await follow(b, "wrong")).data.code).toBe("scope_not_enforceable");
    expect((await follow(a, "resumed")).data.kind).toBe("accepted");
    expect(await post(parent + "/follow-up", { childThreadId: b, commandId: "human", prompt: "Correction" }))
      .toMatchObject({ kind: "accepted" });
    await post(parent + "/send", { commandId: "mix", selection, prompt: "Mix",
      executionMentions: [named(a), { kind: "target", target: selection }] });
    await provider.completeTurn(resumed);
    const mixed = await activeParent();
    expect((await follow(b, "wrong")).data.code).toBe("scope_not_enforceable");
    expect((await follow(a, "mixed")).data.kind).toBe("accepted");
    await post(parent + "/send", { commandId: "both", prompt: "Both", selection, executionMentions: [named(a), named(b)] });
    await provider.completeTurn(mixed);
    const both = await activeParent();
    expect((await follow(a, "both-a")).data.kind).toBe("accepted");
    expect((await follow(b, "both-b")).data.kind).toBe("accepted");
    await post(parent + "/send", { commandId: "free", prompt: "Choose", selection });
    await provider.completeTurn(both);
    await activeParent();
    expect((await follow(b, "wrong")).data.kind).toBe("accepted");
  });
});
