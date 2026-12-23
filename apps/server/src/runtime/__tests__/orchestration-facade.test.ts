import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Queue, Stream } from "effect";
import { describe, expect, it, vi } from "vitest";
import { defaultServerSettings, type RunDetailsPage, type ServerProvider } from "@workloom/contracts";
import type {
  ProviderAdapter,
  ProviderDriver,
  ProviderSessionEvent,
  ProviderTurnInput,
} from "@workloom/provider-core";
import { scanSkills } from "@workloom/provider-core";
import * as transport from "../../transport/http/http-server.ts";
import * as execution from "../../persistence/runtime/execution-store.ts";
import { MCP_PATH } from "../../mcp/mcp-session-registry.ts";
import { createHostProgram } from "../../host-program.ts";
import { createOrchestrationFacade } from "../orchestration-facade.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";

import { ProviderDriverRegistry } from "../../providers/driver-registry.ts";
import { createProviderHost } from "../../providers/provider-host.ts";
import { makeProviderRegistryLayer, ProviderRegistry } from "../../providers/provider-registry.ts";
import { expectedMcpTools, trackMcpTurns } from "./host-harness.testkit.ts";

async function workspaceSkills(cwd: string) {
  const root = join(cwd, ".agents/skills");
  const { skills } = await scanSkills({
    async *children(directory) {
      for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
        yield { name: entry.name, directory: entry.isDirectory() };
      }
    },
    async *chunks(file) {
      try {
        yield await readFile(join(root, file));
      } catch (error) {
        // A single-layer scan also probes the optional skills.json manifest.
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      }
    },
  }, "single-layer");
  return skills.map(skill => ({ ...skill, path: join(root, skill.path), enabled: true, scope: "project" }));
}

function makeDelegationProvider(firstProbe?: Promise<void>, tools = true, trace?: string[], kind: "codex" | "pi" = "codex") {
  const closed = Effect.runSync(Queue.unbounded<string>());
  const { started, startTurn, sessionByThread, mountFor } = trackMcpTurns();
  const eventsByThread = new Map<string, Queue.Queue<ProviderSessionEvent>>();
  const reportsByThread = new Map<string, { turnId: string; text: string }>();
  const historyHooks = new Map<string, () => Promise<void>>();
  let sessionCounter = 0;

  function queueFor(threadId: string) {
    let q = eventsByThread.get(threadId);
    if (!q) {
      q = Effect.runSync(Queue.unbounded<ProviderSessionEvent>());
      eventsByThread.set(threadId, q);
    }
    return q;
  }

  const adapter: ProviderAdapter = {
    instanceId: kind,
    driverKind: kind,
    getCapabilities: () => Effect.succeed({
      supportsResume: true,
      supportsInterrupt: true,
      supportsSteer: false,
      supportsRollback: false,
      supportsFork: false,
      supportsModelSelection: true,
      supportsUnload: false,
      supportsEventSubscription: true,
      supportedRuntimeModes: ["read-only", "auto"],
      supportedInteractionModes: ["default", "plan"],
      supportsMcpConfig: tools,
      mcpToolsReachable: tools,
      canEnforceReadOnly: true,
    }),
    openSession: input => Effect.gen(function* () {
      trace?.push("open:" + (input.orchestrationMcp?.endpointUrl ?? "none"));
      let owner = "";
      yield* Effect.addFinalizer(() => Effect.sync(() => {
        reportsByThread.delete(owner);
        Queue.offerUnsafe(closed, owner);
      }));
      const sessionId = `session-${++sessionCounter}`;
      const q = queueFor(input.policy.cwd + ":" + sessionId);
      return {
        instanceId: kind,
        driverKind: kind,
        providerSessionId: sessionId,
        subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(q) }),
        ensureThread: req => Effect.sync(() => {
          owner = req.threadId;
          eventsByThread.set(req.threadId, q);
          return "native-" + req.threadId;
        }),
        resumeThread: req => Effect.sync(() => {
          owner = req.threadId;
          eventsByThread.set(req.threadId, q);
        }),
        startTurn: req => startTurn(sessionId, input, req),
        interruptTurn: req => Queue.offer(queueFor(req.threadId), {
          ...req,
          providerSessionId: sessionId,
          at: new Date().toISOString(),
          type: "turn.terminal",
          status: "interrupted",
        }).pipe(Effect.asVoid),
        respondToRuntimeRequest: () => Effect.sync(() => { trace?.push("answer"); }),
        readThreadSnapshot: req => Effect.promise(async () => {
          const hook = historyHooks.get(req.threadId);
          historyHooks.delete(req.threadId);
          await hook?.();
          const report = reportsByThread.get(req.threadId);
          return {
            threadId: req.threadId,
            providerThreadId: req.providerThreadId,
            capturedAt: new Date().toISOString(),
            title: "Thread",
            latestTurn: report ? { providerTurnId: report.turnId, status: "completed" as const } : null,
            messages: report
              ? [
                { messageId: "progress", providerTurnId: report.turnId, role: "assistant" as const, text: "checking" },
                { messageId: "msg-1", providerTurnId: report.turnId, role: "assistant" as const, text: report.text },
                { messageId: "other", providerTurnId: "other", role: "assistant" as const, text: "another turn" },
              ]
              : [],
            toolCalls: [],
            pendingRequests: [],
          };
        }),
      };
    }),
  };

  const hiddenModels = new Set<string>();
  const snapshot = Effect.sync<ServerProvider>(() => ({
    instanceId: kind,
    driver: kind,
    installed: true,
    enabled: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: new Date().toISOString(),
    supportedRuntimeModes: ["auto", "read-only"],
    models: [
      { slug: "test", name: "Test", isCustom: false, capabilities: null },
      { slug: "other", name: "Other", isCustom: false, capabilities: null },
      {
        slug: "reasoned",
        name: "Reasoned",
        isCustom: false,
        capabilities: {
          optionDescriptors: [{
            id: "reasoningEffort",
            label: "Effort",
            type: "select" as const,
            role: "reasoning" as const,
            options: [
              { id: "medium", label: "Medium", isDefault: true },
              { id: "high", label: "High" },
            ],
          }],
        },
      },
    ].filter(model => !hiddenModels.has(model.slug)),
    skills: [],
    slashCommands: [],
  }));

  let ready = !firstProbe;
  const getSnapshot = snapshot.pipe(Effect.map(value => ready ? value : { ...value, models: [] }));
  const ensureFirstCheck = Effect.promise(async () => {
    await firstProbe;
    ready = true;
  }).pipe(Effect.andThen(snapshot));

  const driver: ProviderDriver<unknown> = {
    driverKind: kind,
    metadata: { displayName: "Codex Test", hasDefaultInstance: true },
    defaultConfig: () => ({}),
    create: input => Effect.succeed({
      instanceId: input.instanceId,
      driverKind: kind,
      enabled: true,
      displayName: "Codex Test",
      adapter,
      workspaceSkills,
      continuationIdentity: { driverKind: kind, continuationKey: "test" },
      snapshot: { getSnapshot, ensureFirstCheck, refresh: snapshot, streamChanges: Stream.empty, applyUsageLimits: () => Effect.void },
    }),
  };

  async function completeTurn(turn: ProviderTurnInput, reportText?: string, status: "completed" | "interrupted" = "completed") {
    const turnId = "turn-" + turn.runId;
    if (reportText !== undefined) {
      reportsByThread.set(turn.threadId, { turnId, text: reportText });
    }
    await Effect.runPromise(Queue.offer(queueFor(turn.threadId), {
      ...turn,
      type: "turn.terminal",
      providerTurnId: turnId,
      providerSessionId: sessionByThread.get(turn.threadId)!.id,
      at: new Date().toISOString(),
      status,
    }));
  }

  return { driver, historyHooks, started, queueFor, sessionByThread, mountFor, closed, completeTurn, hiddenModels };
}

type HostContext = { plain: ReturnType<typeof makeDelegationProvider> | undefined; url: string; repo: string; provider: ReturnType<typeof makeDelegationProvider> };

async function withDelegationHost<T>(
  use: (ctx: HostContext) => Promise<T>,
  beforeRestart?: (ctx: HostContext) => Promise<void>,
  session?: string,
  restart?: { mixed?: boolean; provider: HostContext["provider"]; prepare: (paths: ReturnType<typeof runtimePaths>, plain: HostContext["plain"]) => void },
  authorizeObject?: Parameters<typeof createHostProgram>[5],
) {
  const root = mkdtempSync(join(tmpdir(), "workloom-f3a-"));
  const repo = join(root, "repo");
  const boot = <R>(run: (ctx: HostContext) => Promise<R>, setup?: typeof restart) => Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const provider = setup?.provider ?? makeDelegationProvider();
    const paths = runtimePaths({ WORKLOOM_HOME: root }, repo);
    const plain = restart?.mixed ? makeDelegationProvider(undefined, false, undefined, "pi") : undefined;
    setup?.prepare(paths, plain);
    const drivers = plain ? [provider.driver, plain.driver] : provider.driver;
    const { url } = yield* createHostProgram(paths, 0, drivers, session, undefined, authorizeObject);
    return yield* Effect.promise(() => run({ url, repo, provider, plain }));
  })));
  try {
    mkdirSync(repo);
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    execFileSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "--allow-empty", "-m", "base"]);
    if (beforeRestart) await boot(beforeRestart);
    return await boot(use, restart);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

async function httpJson<T>(url: string, path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(url + path, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  return { status: res.status, body: await res.json() as T };
}

async function mcpCall(endpointUrl: string, token: string, name: string, args: Record<string, unknown>) {
  const res = await fetch(endpointUrl, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  expect(res.status).toBe(200);
  const payload = await res.json() as { result: { isError?: boolean; content: { text: string }[] } };
  return { isError: !!payload.result.isError, content: payload.result.content, data: JSON.parse(payload.result.content[0]!.text) };
}

async function waitFor<T>(fn: () => Promise<T>, predicate: (value: T) => boolean): Promise<T> {
  return vi.waitFor(async () => {
    const value = await fn();
    if (!predicate(value)) throw new Error("condition not met yet");
    return value;
  }, { timeout: 4000, interval: 15 });
}

it("waits for cold-start discovery before resolving a persisted model and never substitutes another", async () => {
  let release!: () => void;
  const probe = new Promise<void>(resolve => { release = resolve; });
  const drivers = new ProviderDriverRegistry(createProviderHost(defaultServerSettings));
  drivers.register(makeDelegationProvider(probe).driver);
  const layer = makeProviderRegistryLayer({
    providerDrivers: drivers, instanceEntries: [["codex", { driver: "codex", enabled: true }]],
    cwd: tmpdir(), defaultModelSelection: null,
  });
  await Effect.runPromise(Effect.gen(function* () {
    const registry = yield* ProviderRegistry;
    yield* Effect.promise(async () => {
      const saved = { instanceId: "codex", model: "test" };
      let selected!: () => void;
      const selecting = new Promise<void>(resolve => { selected = resolve; });
      const request = { ...saved, get instanceId() { selected(); return saved.instanceId; } };
      const pending = expect(registry.resolveModel(request)).resolves.toMatchObject({ selection: saved });
      await selecting;
      release();
      await pending;
      await expect(registry.resolveModel({ ...saved, model: "removed" })).rejects.toThrow("Runtime:ModelUnavailable");
    });
  }).pipe(Effect.provide(layer)));
});

it("keeps local and MCP run-detail credentials separate on the same active run", async () => {
  const session = randomBytes(32).toString("hex");
  await withDelegationHost(async ({ url, repo, provider }) => {
    const headers = { authorization: "Bearer " + session };
    const project = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", headers, body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    expect(project.status).toBe(200);
    const launch = await httpJson(url, "/api/threads/launch", {
      method: "POST", headers, body: JSON.stringify({
        threadId: "auth", commandId: "start", prompt: "Review", collaborationEnabled: true,
        selection: { instanceId: "codex", model: "test" }, policy: { runtimeMode: "auto" },
        binding: { projectId: project.body.id, worktreeId: null },
      }),
    });
    expect(launch.status).toBe(200);
    const turn = await Effect.runPromise(Queue.take(provider.started));
    const mount = provider.mountFor(turn.threadId);
    const query = { by: "run", id: turn.runId };
    const local = (token: string) => httpJson(url, "/api/run-details/query", {
      method: "POST", headers: { authorization: "Bearer " + token }, body: JSON.stringify(query),
    });
    const mcp = (token: string) => fetch(mount.endpointUrl, {
      method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "agent_query_run_details", arguments: query } }),
    });
    const page = {
      entries: expect.arrayContaining([
        { key: "run:" + turn.runId, fact: expect.objectContaining({ id: turn.runId }) },
      ]),
    };
    async function checkAccess() {
      const desktop = await local(session);
      expect(desktop.status).toBe(200);
      expect(desktop.body).toMatchObject(page);
      const agent = await mcp(mount.bearerToken);
      expect(agent.status).toBe(200);
      expect(await agent.json()).toMatchObject({ result: { structuredContent: page } });
    }

    await checkAccess();
    const paths = runtimePaths({ WORKLOOM_HOME: join(repo, "..") }, repo);
    const db = new DatabaseSync(paths.dbPath, { readOnly: true });
    try {
      const version = db.prepare("PRAGMA data_version");
      const before = version.get();
      const denied = await local(mount.bearerToken);
      expect(denied.status).toBe(401);
      expect(denied.body).toEqual({ error: { code: "Http:UNAUTHORIZED", message: expect.any(String) } });
      const wrongSession = await mcp(session);
      expect(wrongSession.status).toBe(401);
      expect(await wrongSession.text()).toBe("");
      await checkAccess();
      expect(version.get()).toEqual(before);
    } finally {
      db.close();
    }
    await provider.completeTurn(turn);
  }, undefined, session);
});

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

it("restores opt-in after Host restart and dispatches without a named target", async () => {
  const threadId = "autonomous";
  const path = "/api/threads/" + threadId;
  const defaults = { selection: { instanceId: "codex", model: "test" }, policy: { runtimeMode: "auto" } };
  const launch = async ({ url, repo, provider }: HostContext) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    expect((await httpJson(url, "/api/threads/launch", {
      method: "POST", body: JSON.stringify({ ...defaults, threadId, commandId: "enable", collaborationEnabled: true,
        prompt: "Start", binding: { projectId: project.id, worktreeId: null } }),
    })).status).toBe(200);
    const turn = await Effect.runPromise(Queue.take(provider.started));
    expect(provider.mountFor(turn.threadId).staticInstructions).toContain("agent_targets");
    await provider.completeTurn(turn);
    await waitFor(() => httpJson<{ runs: { status: string }[] }>(url, path), r => r.body.runs[0]?.status === "succeeded");
  };
  await withDelegationHost(async ({ url, provider }) => {
    const send = (commandId: string, collaborationEnabled?: boolean) => httpJson(url, path + "/send", {
      method: "POST", body: JSON.stringify({ ...defaults, prompt: commandId, commandId, collaborationEnabled }),
    });
    expect((await send("Continue")).status).toBe(200);
    const turn = await Effect.runPromise(Queue.take(provider.started));
    expect(turn.prompt).toBe("Continue");
    const mount = provider.mountFor(turn.threadId);
    const call = (name: string, args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    const targets = await waitFor(() => call("agent_targets"), r => !r.isError);
    expect(targets.data).toContainEqual(expect.objectContaining({ instanceId: "codex", available: true, supportedRuntimeModes: ["read-only", "auto"] }));
    const task = { prompt: "Implement", role: "builder", title: "Fix", requestKey: "build",
      runtimeMode: "auto", interactionMode: "plan" };
    const child = await call("agent_spawn", task);
    expect(child.data).toMatchObject({ requestedTarget: defaults.selection });
    expect((await call("agent_spawn", { ...task, role: "another" })).data.code).toBe("request_key_conflict");
    const list = await httpJson<{ items: unknown[] }>(url, path + "/delegations");
    expect(list.body.items).toMatchObject([{ role: "builder", title: "Fix", runtimeMode: "auto" }]);
    expect((await send("Solo", false)).status).toBe(200);
    expect((await call("agent_targets")).data.code).toBe("caller_not_authorized");
    expect((await call("agent_ps", { requestKey: task.requestKey })).data.code).toBe("caller_not_authorized");
    expect((await httpJson(url, path)).body).toMatchObject({ thread: { collaborationEnabled: false } });
    await provider.completeTurn(turn);
    const childTurn = await Effect.runPromise(Queue.take(provider.started));
    const opened = provider.sessionByThread.get(childTurn.threadId)!.input;
    expect(opened.policy).toMatchObject({ runtimeMode: "auto", interactionMode: "plan" });
    expect(opened.orchestrationMcp?.tools).toEqual(expectedMcpTools.board);
    await provider.completeTurn(childTurn);
    const solo = await Effect.runPromise(Queue.take(provider.started));
    expect(solo.prompt).toBe("Solo");
    expect(provider.mountFor(solo.threadId).tools).toEqual(expectedMcpTools.root);
    await provider.completeTurn(solo);
  }, launch);
});

describe("M1.7 F3-A OrchestrationFacade & cross-end contracts", () => {
  it("keeps plain-text @Agent free of delegation tools and marks explicit @Agent without spawn or with rejection as not_dispatched", async () => {
    await withDelegationHost(async ({ url, repo, provider }) => {
      const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
        method: "POST",
        body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
      });

      // 1) Explicit collaborationEnabled:false with plain-text @Agent must stay on root scope (no delegation tools) and record no delegation_requested.
      const launched = await httpJson<{ kind: string }>(url, "/api/threads/launch", {
        method: "POST",
        body: JSON.stringify({
          threadId: "parent-plain",
          commandId: "cmd-plain-1",
          binding: { projectId: project.id, worktreeId: null },
          collaborationEnabled: false,
          prompt: "Please mention @Agent in plain text only",
          selection: { instanceId: "codex", model: "test" },
          policy: { runtimeMode: "auto" },
        }),
      });
      expect(launched.status).toBe(200);
      const plainTurn = await Effect.runPromise(Queue.take(provider.started));
      expect(provider.mountFor(plainTurn.threadId).tools).toEqual(expectedMcpTools.root);
      await provider.completeTurn(plainTurn);

      const plainList = await waitFor(
        () => httpJson<{ items: unknown[]; notDispatched: unknown[] }>(url, "/api/threads/parent-plain/delegations"),
        res => res.status === 200,
      );
      expect(plainList.body).toEqual({ items: [], notDispatched: [] });

      // 2) Explicit target chip via single-truth promptFragments: no prompt suffix pollution, and finishing without spawn -> not_dispatched (agent_did_not_spawn).
      const explicitLaunch = await httpJson<{ kind: string }>(url, "/api/threads/launch", {
        method: "POST",
        body: JSON.stringify({
          threadId: "parent-explicit",
          commandId: "cmd-exp-1",
          binding: { projectId: project.id, worktreeId: null },
          prompt: "Review this module @Codex / test",
          promptFragments: [
            { kind: "text", text: "Review this module " },
            { kind: "target", target: { instanceId: "codex", model: "test" }, label: "Codex / test" },
          ],
          selection: { instanceId: "codex", model: "test" },
          policy: { runtimeMode: "auto" },
        }),
      });
      expect(explicitLaunch.status).toBe(200);
      const turn1 = await Effect.runPromise(Queue.take(provider.started));
      expect(provider.sessionByThread.get(turn1.threadId)?.input.orchestrationMcp).toBeDefined();
      expect(turn1.prompt).toBe("Review this module @Codex / test");
      expect(turn1.prompt).not.toContain("\n\n@Agent ");
      expect(turn1.hostInstructions?.find(block => block.key === "execution_mentions")?.text).toContain('"kind":"target"');
      await provider.completeTurn(turn1);

      const afterNoSpawn = await waitFor(
        () => httpJson<{ items: unknown[]; notDispatched: { reasonCode: string; status: string }[] }>(url, "/api/threads/parent-explicit/delegations"),
        res => res.body.notDispatched.length === 1,
      );
      expect(afterNoSpawn.body.notDispatched[0]).toMatchObject({
        status: "not_dispatched",
        reasonCode: "agent_did_not_spawn",
        requestedTarget: { instanceId: "codex", model: "test" },
      });

      // 3a) Submitting an unregistered target chip upfront is rejected before dispatch.
      const invalidTargetSend = await httpJson<{ error: { code: string } }>(url, "/api/threads/parent-explicit/send", {
        method: "POST",
        body: JSON.stringify({
          commandId: "cmd-exp-invalid-target",
          prompt: "Delegate to @missing-driver / unknown",
          promptFragments: [
            { kind: "text", text: "Delegate to " },
            { kind: "target", target: { instanceId: "missing-driver", model: "unknown" }, label: "missing-driver / unknown" },
          ],
          selection: { instanceId: "codex", model: "test" },
          policy: { runtimeMode: "auto" },
        }),
      });
      expect(invalidTargetSend.status).toBeGreaterThanOrEqual(400);

      // 3b) Collaboration turn + rejected spawn -> not_dispatched records exact rejection code.
      const sendRejected = await httpJson<{ kind: string }>(url, "/api/threads/parent-explicit/send", {
        method: "POST",
        body: JSON.stringify({
          commandId: "cmd-exp-2",
          prompt: "Delegate to unknown driver",
          selection: { instanceId: "codex", model: "test" },
          policy: { runtimeMode: "auto" },
        }),
      });
      expect(sendRejected.status).toBe(200);
      const turn2 = await Effect.runPromise(Queue.take(provider.started));
      const mcpMount = provider.mountFor(turn2.threadId);
      const rejCall = await waitFor(
        () => mcpCall(mcpMount.endpointUrl, mcpMount.bearerToken, "agent_spawn", {
          target: { instanceId: "missing-driver", model: "unknown" },
          prompt: "Review",
        }),
        res => res.data.code !== "caller_not_authorized",
      );
      expect(rejCall.isError).toBe(true);
      expect(rejCall.data).toEqual({ code: "driver_not_registered" });
      expect(rejCall.content).toHaveLength(2);
      const repairAction = "Select an active registered provider instance instead of 'missing-driver'";
      expect(JSON.parse(rejCall.content[1]!.text)).toMatchObject({
        code: "driver_not_registered",
        hint: expect.stringContaining(`[item=missing-driver, cwd=${repo}; repair: ${repairAction}]`),
        diagnostics: {
          canAgentReselect: true,
          cwd: repo,
          issues: [{ code: "driver_not_registered", sourceCode: "driver_not_registered", item: "missing-driver", cwd: repo, repairAction }],
        },
      });
      await provider.completeTurn(turn2);

      const afterRejected = await waitFor(
        () => httpJson<{ items: unknown[]; notDispatched: { reasonCode: string }[] }>(url, "/api/threads/parent-explicit/delegations"),
        res => res.body.notDispatched.length === 2,
      );
      expect(afterRejected.body.notDispatched.map(item => item.reasonCode)).toEqual([
        "agent_did_not_spawn",
        "driver_not_registered",
      ]);
    });
  });

  it("shares OrchestrationFacade across desktop and MCP: readonly view does not mark consumed, manual and tool cancel share CAS verdict", async () => {
    await withDelegationHost(async ({ url, repo, provider }) => {
      const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
        method: "POST",
        body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
      });

      await httpJson(url, "/api/threads/launch", {
        method: "POST",
        body: JSON.stringify({
          threadId: "parent-shared",
          commandId: "cmd-shared-1",
          binding: { projectId: project.id, worktreeId: null },
          prompt: "Delegate two reviews",
          selection: { instanceId: "codex", model: "test" },
          executionMentions: [{ kind: "target", target: { instanceId: "codex", model: "test" } }],
          policy: { runtimeMode: "auto" },
        }),
      });
      const parentTurn = await Effect.runPromise(Queue.take(provider.started));
      const mcpMount = provider.mountFor(parentTurn.threadId);

      // Spawn d1 (will complete) and d2 (will be cancelled via desktop).
      const s1 = await waitFor(
        () => mcpCall(mcpMount.endpointUrl, mcpMount.bearerToken, "agent_spawn", {
          target: { instanceId: "codex", model: "test" },
          prompt: "Review part 1", runtimeMode: "read-only",
          requestKey: "rk-1",
        }),
        res => !res.isError || res.data.code !== "caller_not_authorized",
      );
      expect(s1.isError).toBe(false);
      const childTurn1 = await Effect.runPromise(Queue.take(provider.started));
      const report = "Review report #1: LGTM".repeat(1024);
      await provider.completeTurn(childTurn1, report);

      expect(await Effect.runPromise(Queue.take(provider.closed))).toBe(childTurn1.threadId);
      // The live session and its history are gone before either consumer reads.
      const settledList = await waitFor(
        () => httpJson<{ items: { id: string; handle: string; status: string; readAt: string | null; consumptionState: string | null }[] }>(
          url,
          "/api/threads/parent-shared/delegations",
        ),
        res => res.body.items.some(item => item.id === s1.data.delegationId && item.status === "completed"),
      );
      const d1 = settledList.body.items.find(item => item.id === s1.data.delegationId)!;
      expect(d1.readAt).toBeNull();
      expect(d1.consumptionState).toBe("awaiting_read");

      // Desktop readonly_view returns body WITHOUT marking readAt or advancing consumptionState.
      const desktopView = await httpJson<{
        delegationId: string;
        handle: string;
        readOnly: boolean;
        resultReady: boolean;
        body: string;
      }>(url, `/api/threads/parent-shared/delegations/${d1.id}/result`);
      expect(desktopView.status).toBe(200);
      expect(desktopView.body).toMatchObject({
        delegationId: d1.id,
        handle: d1.handle,
        readOnly: true,
        resultReady: true,
        body: report,
        refs: [{ boundRunId: childTurn1.runId, boundAttemptId: childTurn1.attemptId }],
      });

      const afterDesktopView = await httpJson<{ items: { id: string; readAt: string | null; consumptionState: string | null }[] }>(
        url,
        "/api/threads/parent-shared/delegations",
      );
      const d1AfterDesktop = afterDesktopView.body.items.find(item => item.id === d1.id)!;
      expect(d1AfterDesktop.readAt).toBeNull();
      expect(d1AfterDesktop.consumptionState).toBe("awaiting_read");

      // MCP agent_read_result DOES mark readAt (mcp_consume mode).
      const mcpRead = await mcpCall(mcpMount.endpointUrl, mcpMount.bearerToken, "agent_read_result", { handle: d1.handle });
      expect(mcpRead.isError).toBe(false);
      expect(mcpRead.data.body).toBe(report);

      const afterMcpRead = await httpJson<{ items: { id: string; readAt: string | null; consumptionState: string | null }[] }>(
        url,
        "/api/threads/parent-shared/delegations",
      );
      const d1AfterMcp = afterMcpRead.body.items.find(item => item.id === d1.id)!;
      expect(d1AfterMcp.readAt).not.toBeNull();
      expect(d1AfterMcp.consumptionState).toBe("processing");

      // Manual desktop cancel vs MCP agent_kill return the exact same verdict shape & CAS semantics.
      const s2 = await mcpCall(mcpMount.endpointUrl, mcpMount.bearerToken, "agent_spawn", {
        target: { instanceId: "codex", model: "test" },
        prompt: "Review part 2", runtimeMode: "read-only",
        requestKey: "rk-2",
      });
      const childTurn2 = await Effect.runPromise(Queue.take(provider.started));
      expect(childTurn2.threadId).not.toBe("parent-shared");

      const desktopCancel = await httpJson<{
        delegationId: string;
        handle: string;
        status: string;
        alreadyTerminal: boolean;
      }>(url, `/api/threads/parent-shared/delegations/${s2.data.delegationId}/cancel`, { method: "POST" });
      expect(desktopCancel.status).toBe(200);
      expect(desktopCancel.body).toMatchObject({
        delegationId: s2.data.delegationId,
        handle: s2.data.handle,
        status: "cancelled",
        alreadyTerminal: false,
      });

      // Repeating cancel via MCP returns the same terminal verdict with alreadyTerminal: true.
      const mcpCancelAgain = await mcpCall(mcpMount.endpointUrl, mcpMount.bearerToken, "agent_kill", { handle: s2.data.handle });
      expect(mcpCancelAgain.isError).toBe(false);
      expect(mcpCancelAgain.data).toMatchObject({
        delegationId: s2.data.delegationId,
        handle: s2.data.handle,
        status: "cancelled",
        alreadyTerminal: true,
      });

      // Cancelling an already-completed delegation via desktop preserves completed status.
      const cancelCompleted = await httpJson<{ status: string; alreadyTerminal: boolean }>(
        url,
        `/api/threads/parent-shared/delegations/${d1.id}/cancel`,
        { method: "POST" },
      );
      expect(cancelCompleted.status).toBe(200);
      expect(cancelCompleted.body).toMatchObject({ status: "completed", alreadyTerminal: true });

      await provider.completeTurn(parentTurn);
    });
  });
});

it.each(["between queries", "during member query", "during caller query"])("enforces revocation %s", async scenario => {
  let target: string | undefined;
  let owner: string | undefined;
  let passed = false;
  let ownerChecks = 0;
  let notifyChecking!: () => void;
  const checking = new Promise<void>(resolve => { notifyChecking = resolve; });
  let resume!: () => void;
  const resumed = new Promise<void>(resolve => { resume = resolve; });
  let revoked: string | undefined;
  const authorize: NonNullable<Parameters<typeof createHostProgram>[5]> = async (_, id) => {
    if (id === revoked) throw new Error("revoked");
    if (id === target) passed = true;
    if (id === owner && ++ownerChecks === 2 && passed) {
      notifyChecking();
      await resumed;
    }
  };
  async function revokeWhileChecking<T>(request: Promise<T>) {
    await checking;
    revoked = target;
    resume();
    return request;
  }
  if (scenario === "during caller query") authorize.isCurrent = (_, id) => id !== revoked;
  await withDelegationHost(async ({ url, repo, provider }) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    const threadId = "parent";
    const res = await httpJson(url, "/api/threads/launch", { method: "POST", body: JSON.stringify({
      threadId, commandId: threadId, collaborationEnabled: true, prompt: "Review", policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null }, selection: { instanceId: "codex", model: "test" },
    }) });
    expect(res.status).toBe(200);
    const parent = await Effect.runPromise(Queue.take(provider.started));
    const mount = provider.mountFor(parent.threadId);
    async function spawn(requestKey: string) {
      const result = await waitFor(() => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_spawn",
        { prompt: requestKey, requestKey, runtimeMode: "read-only" }), res => !res.isError);
      const turn = await Effect.runPromise(Queue.take(provider.started));
      expect(turn.threadId).toBe(result.data.childThreadId);
      await provider.completeTurn(turn, "reviewed");
      await waitFor(() => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_read_result",
        { handle: result.data.handle }), read => !read.isError);
      return { turn, delegationId: String(result.data.delegationId) };
    }
    const first = await spawn("one");
    const sibling = await spawn("two");
    const local = (id: string, cursor?: string) => httpJson<RunDetailsPage>(url, "/api/run-details/query", {
      method: "POST", body: JSON.stringify({ by: "run", id, cursor }),
    });
    const agent = (id: string, cursor?: string) => mcpCall(mount.endpointUrl, mount.bearerToken,
      "agent_query_run_details", { by: "run", id, cursor });
    const before = await local(parent.runId);
    const initial = await agent(parent.runId);
    const keys = (page: RunDetailsPage) => page.entries.map(entry => entry.key);
    const both = [first, sibling].map(child => "delegation:" + child.delegationId);
    for (const page of [before.body, initial.data]) {
      expect(keys(page)).toEqual(expect.arrayContaining(both));
      expect(keys(page).filter(key => key.startsWith("history:")).length).toBeGreaterThanOrEqual(2);
    }
    if (scenario === "during caller query") {
      expect((await agent(first.turn.runId)).isError).toBe(false);
      const missing = await agent("missing");
      target = parent.threadId;
      owner = first.turn.threadId;
      const result = await revokeWhileChecking(agent(first.turn.runId));
      expect(revoked).toBe(target);
      expect(result).toEqual(missing);
      return;
    }
    if (scenario === "during member query") {
      target = first.turn.threadId;
      owner = parent.threadId;
    } else revoked = first.turn.threadId;
    const request = local(parent.runId, before.body.cursor);
    const narrowed = await (target ? revokeWhileChecking(request) : request);
    expect(revoked).toBe(first.turn.threadId);
    target = undefined;
    expect(narrowed.status).toBe(200);
    const limited = await agent(parent.runId, initial.data.cursor);
    expect(limited.isError).toBe(false);
    for (const page of [narrowed.body, limited.data]) {
      expect(page).toMatchObject({ mode: "replace", gaps: expect.arrayContaining(["cursor_reset"]) });
      expect(keys(page)).toContain("delegation:" + sibling.delegationId);
      for (const value of [first.delegationId, first.turn.threadId, first.turn.runId, first.turn.attemptId])
        expect(JSON.stringify(page)).not.toContain(value);
    }
    const denied = await local(first.turn.runId);
    expect(denied.status).toBe(404);
    expect(denied).toEqual(await local("missing"));
    expect(await agent(first.turn.runId)).toEqual(await agent("missing"));
    revoked = undefined;
    expect((await local(first.turn.runId)).status).toBe(200);
    expect((await agent(first.turn.runId)).isError).toBe(false);
    expect(keys((await local(parent.runId, narrowed.body.cursor)).body)).toEqual(expect.arrayContaining(both));
  }, undefined, undefined, undefined, authorize);
});

it("reclaims active children on DELETE and archive without terminating a sibling", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    const root = "/api/threads/";
    const remove = (id: string) => httpJson(url, root + id, { method: "DELETE" });
    async function launch(threadId: string) {
      const res = await httpJson(url, root + "launch", { method: "POST", body: JSON.stringify({
        threadId, commandId: threadId, collaborationEnabled: true, prompt: "Review", policy: { runtimeMode: "auto" },
        binding: { projectId: project.id, worktreeId: null }, selection: { instanceId: "codex", model: "test" },
      }) });
      expect(res.status).toBe(200);
      const parent = await Effect.runPromise(Queue.take(provider.started));
      const mount = provider.mountFor(parent.threadId);
      async function spawn(requestKey: string) {
        const result = await waitFor(() => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_spawn",
          { prompt: requestKey, requestKey, runtimeMode: "read-only" }), res => !res.isError);
        const turn = await Effect.runPromise(Queue.take(provider.started));
        expect(turn.threadId).toBe(result.data.childThreadId);
        return turn.threadId;
      }
      return { parent, spawn };
    }
    const { spawn } = await launch("remove");
    const first = await spawn("one");
    const sibling = await spawn("two");
    expect(await remove(first)).toEqual({ status: 200, body: { threadId: first } });
    expect(await Effect.runPromise(Queue.take(provider.closed))).toBe(first);
    expect((await httpJson(url, root + first)).status).toBe(404);
    expect((await httpJson(url, root + sibling)).status).toBe(200);
    expect((await remove("remove")).status).toBe(200);
    expect(await Effect.runPromise(Queue.take(provider.closed))).toBe(sibling);
    expect(await Effect.runPromise(Queue.take(provider.closed))).toBe("remove");
    expect((await httpJson(url, root + sibling)).status).toBe(404);
    expect((await httpJson(url, root + "remove")).status).toBe(404);

    const archive = await launch("archive");
    const child = await archive.spawn("three");
    await provider.completeTurn(archive.parent);
    await waitFor(() => httpJson<{ runs: { status: string }[] }>(url, root + "archive"),
      res => res.body.runs[0]?.status === "succeeded");
    expect((await httpJson(url, root + "archive/archive", { method: "POST" })).status).toBe(200);
    expect(await Effect.runPromise(Queue.take(provider.closed))).toBe(child);
    expect(await Effect.runPromise(Queue.take(provider.closed))).toBe("archive");
    expect((await httpJson(url, root + "archive/delegations")).body).toMatchObject({ items: [{ status: "cancelled" }] });
  });
});

it("binds spawn to the current input, freezes Crew membership and records autonomous reselection", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const write = async (path: string, body: unknown, method = "POST") => {
      const response = await httpJson<{ id: string }>(url, "/api/" + path, { method, body: JSON.stringify(body) });
      expect(response.status).toBe(200);
      return response.body.id;
    };
    const projectId = await write("projects", { name: "Demo", workspaceRoot: repo });
    const selection = { instanceId: "codex", model: "test" };
    const create = (name: string, model: string) => write("presets", {
      projectId, name, description: "", selection: { ...selection, model },
    }, "PUT");
    const a = await create("Reviewer", "removed");
    const b = await create("Builder", "test");
    const crew = { projectId, name: "Team", description: "", presetIds: [a] };
    const crewId = await write("crews", crew, "PUT");
    const threadId = "named";
    const send = async (commandId: string, executionMentions: unknown[]) => {
      const launch = commandId === "one";
      await write(launch ? "threads/launch" : "threads/named/send", {
        ...(launch && { threadId, binding: { projectId, worktreeId: null } }),
        commandId, selection, prompt: "@Reviewer", executionMentions, collaborationEnabled: true,
      });
      const turn = await Effect.runPromise(Queue.take(provider.started));
      const mount = provider.mountFor(turn.threadId);
      const spawn = (args: Record<string, unknown>) => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_spawn",
        { prompt: "Review", runtimeMode: "read-only", requestKey: "same", ...args });
      await waitFor(() => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_targets", {}), res => !res.isError);
      return { turn, spawn };
    };
    const subset = await send("one", [{ kind: "preset", presetId: a }]);
    for (const input of [{ presetId: a }, { presetId: b }, {}, { presetId: a, target: selection }]) {
      const failure = await subset.spawn(input);
      expect(failure.isError).toBe(true);
      expect(JSON.parse(failure.content[1]!.text).diagnostics.canAgentReselect).toBe(false);
    }
    await provider.completeTurn(subset.turn);
    const full = await send("two", [{ kind: "crew", crewId }]);
    await write("crews", { ...crew, id: crewId, presetIds: [a, b] }, "PUT");
    expect((await full.spawn({ presetId: b })).data.code).toBe("scope_not_enforceable");
    expect((await full.spawn({ presetId: a })).data.code).toBe("model_unavailable");
    await provider.completeTurn(full.turn);
    const auto = await send("three", []);
    const failed = await auto.spawn({ presetId: a });
    expect(JSON.parse(failed.content[1]!.text).diagnostics.canAgentReselect).toBe(true);
    const accepted = await auto.spawn({ presetId: b });
    expect(accepted.data.presetSource.presetId).toBe(b);
    expect(JSON.parse(accepted.data.adoption.reselectionReason)).toMatchObject({
      presetId: a, code: "model_unavailable", rejected: { model: "removed" },
    });
    expect((await auto.spawn({ presetId: a })).data.code).toBe("request_key_conflict");
    expect((await auto.spawn({ presetId: b })).data.delegationId).toBe(accepted.data.delegationId);
  });
});

it("admits a named preset and a separate target independently, never as a cross-override", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    const selection = { instanceId: "codex", model: "test" };
    const target = { ...selection, model: "other" };
    const { body: { id: presetId } } = await httpJson<{ id: string }>(url, "/api/presets", {
      method: "PUT", body: JSON.stringify({ projectId: project.id, name: "Reviewer", description: "", selection }),
    });
    const launch = await httpJson(url, "/api/threads/launch", {
      method: "POST", body: JSON.stringify({ threadId: "mixed", commandId: "launch", prompt: "Review", selection,
        binding: { projectId: project.id, worktreeId: null },
        executionMentions: [{ kind: "preset", presetId }, { kind: "target", target }] }),
    });
    expect(launch.status).toBe(200);
    const turn = await Effect.runPromise(Queue.take(provider.started));
    const context = turn.hostInstructions?.find(block => block.key === "execution_mentions")?.text;
    expect(context).toContain(presetId);
    expect(context).toContain(target.model);
    const mount = provider.mountFor(turn.threadId);
    const call = (name: string, args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    await waitFor(() => call("agent_targets"), r => !r.isError);
    const spawn = (args: object) => call("agent_spawn", { prompt: "Review", runtimeMode: "read-only", ...args });
    const worktrees = () => execFileSync("git", ["-C", repo, "worktree", "list", "--porcelain"], { encoding: "utf8" });
    const before = worktrees();
    for (const args of [{ presetId, target }, {}, { target: selection }, { presetId: "outside", target }]) {
      const rejected = await spawn({ ...args, isolation: "worktree" });
      expect(rejected.data.code).toBe("scope_not_enforceable");
      expect(JSON.parse(rejected.content[1]!.text).diagnostics.canAgentReselect).toBe(false);
    }
    expect(worktrees()).toBe(before);
    expect((await call("agent_ps", { includeTerminal: true })).data).toEqual([]);
    const first = await spawn({ presetId, requestKey: "preset" });
    expect(first.data).toMatchObject({ presetSource: { presetId }, requestedTarget: selection });
    const second = await spawn({ target, requestKey: "direct" });
    expect(second.data.requestedTarget).toEqual(target);
    expect(second.data.presetSource).toBeUndefined();
    expect(second.data.childThreadId).not.toBe(first.data.childThreadId);
    expect((await call("agent_ps", { includeTerminal: true })).data).toHaveLength(2);
  });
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
      const { body } = await httpJson<{ inputs: unknown[]; runs: unknown[]; throughSeq: number }>(url, "/api/threads/" + b);
      const tasks = (await call("agent_ps", { includeTerminal: true })).data;
      return { inputs: body.inputs, runs: body.runs, throughSeq: body.throughSeq, tasks: tasks.length };
    };
    const before = await readB();
    expect((await follow(b, "wrong")).data.code).toBe("scope_not_enforceable");
    expect((await call("agent_follow_up", { childThreadId: b, commandId: "steer", prompt: "Focus", deliveryMode: "steer" })).data.code)
      .toBe("scope_not_enforceable");
    expect((await follow(b, "original")).data).toEqual(original.data);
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

it("requires the exact project Skill in the actual worktree, including legacy editor paths", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    const selection = { instanceId: "codex", model: "test" };
    const path = ".agents/skills/method/SKILL.md";
    const commit = (directory: string) => {
      mkdirSync(join(repo, ".agents/skills", directory), { recursive: true });
      writeFileSync(join(repo, ".agents/skills", directory, "SKILL.md"), "---\nname: method\ndescription: example\n---\n");
      execFileSync("git", ["-C", repo, "add", ".agents"]);
      execFileSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", directory]);
    };
    commit("other");
    const save = async (skillPath: string) => {
      const { body } = await httpJson<{ id: string }>(url, "/api/presets", {
        method: "PUT", body: JSON.stringify({ name: skillPath, description: "", projectId: project.id, selection,
          skills: [{ name: "method", scope: "project", path: skillPath }] }),
      });
      return body.id;
    };
    const ids = [await save(path), await save(join(repo, path))];
    const launched = await httpJson(url, "/api/threads/launch", {
      method: "POST", body: JSON.stringify({ threadId: "project", commandId: "one", prompt: "Review", selection,
        binding: { projectId: project.id, worktreeId: null }, policy: { runtimeMode: "auto" },
        executionMentions: ids.map(presetId => ({ kind: "preset", presetId })) }),
    });
    expect(launched.status).toBe(200);
    const parentTurn = await Effect.runPromise(Queue.take(provider.started));
    const mount = provider.mountFor(parentTurn.threadId);
    const spawn = (presetId: string) => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_spawn",
      { presetId, prompt: "Review", isolation: "worktree", requestKey: presetId });
    await waitFor(() => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_targets", {}), res => !res.isError);
    for (const id of ids) {
      const rejected = await spawn(id);
      expect(rejected.data.code).toBe("skill_missing");
      expect(JSON.parse(rejected.content[1]!.text).diagnostics.canAgentReselect).toBe(false);
    }
    execFileSync("git", ["-C", repo, "mv", ".agents/skills/other", ".agents/skills/method"]);
    commit("method");
    for (const id of ids) {
      const child = await spawn(id);
      expect(child.data).toMatchObject({ presetSource: { presetId: id }, adoption: {
        skills: [{ name: "method", selected: true, status: "unknown" }],
      } });
      expect(child.data.checkout.root).not.toBe(repo);
      const turn = await Effect.runPromise(Queue.take(provider.started));
      expect(turn.threadId).toBe(child.data.childThreadId);
      await provider.completeTurn(turn);
    }
  });
});

it("rechecks named recipients on a new input but replays an accepted retry after a Crew change", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const create = async (path: string, data: object, method = "PUT") => {
      const result = await httpJson<{ id: string }>(url, "/api/" + path, { method, body: JSON.stringify(data) });
      expect(result.status).toBe(200);
      return result.body.id;
    };
    const projectId = await create("projects", { name: "Retry", workspaceRoot: repo }, "POST");
    const selection = { instanceId: "codex", model: "test" };
    const preset = { projectId, name: "Reviewer", description: "", selection };
    const a = await create("presets", preset);
    const b = await create("presets", { ...preset, name: "Builder" });
    const crew = { projectId, name: "Team", description: "", presetIds: [a] };
    const crewId = await create("crews", crew);
    const threadId = "retry";
    const path = "/api/threads/" + threadId;
    await create("threads/launch", { commandId: "launch", threadId, selection, prompt: "Start",
      binding: { projectId, worktreeId: null }, collaborationEnabled: true }, "POST");
    const parentTurn = await Effect.runPromise(Queue.take(provider.started));
    const mount = provider.mountFor(parentTurn.threadId);
    const call = (name: string, args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    await waitFor(() => call("agent_targets"), res => !res.isError);
    const spawned = await call("agent_spawn", { prompt: "Review", title: "Reviewer", runtimeMode: "read-only" });
    expect(spawned.isError).toBe(false);
    const child = await Effect.runPromise(Queue.take(provider.started));
    const member = { kind: "child_thread", childThreadId: child.threadId };
    const named = { kind: "preset", presetId: a };
    const team = { kind: "crew", crewId };
    const promptFragments = [
      { kind: "text", text: "普通 @Reviewer\n" }, { ...member, label: "Reviewer" },
      { kind: "text", text: " → " }, { ...named, label: "Reviewer" }, { ...team, label: "Team" },
    ];
    const send = (commandId: string, expectedPresetIds?: string[], retry = true) => httpJson<{ receipt: { inputId: string } }>(url, path + (retry ? "/send?intent=retry" : "/send"), {
      method: "POST", body: JSON.stringify({ commandId, selection, deliveryMode: "queue",
        prompt: "普通 @Reviewer\n@Reviewer → @Reviewer@Team", promptFragments,
        executionMentions: [member, named, { ...team, expectedPresetIds }] }),
    });
    const original = await send("original", undefined, false);
    const retry = await send("retry", [a]);
    expect(original.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(retry.body.receipt.inputId).not.toBe(original.body.receipt.inputId);
    await create("crews", { ...crew, id: crewId, presetIds: [b] });
    // A frozen legacy retry has the same body as a normal Crew send. Only a receipt makes it safe.
    expect(await send("original")).toEqual(original);
    expect(await send("legacy")).toMatchObject({ status: 409, body: { error: { code: "Crew:InvalidMembers" } } });
    expect(await send("empty", [])).toMatchObject({ status: 409, body: { error: { code: "Crew:InvalidMembers" } } });
    expect(await send("retry", [a])).toEqual(retry);
    expect((await send("retry", [b])).body).toEqual({ kind: "commandConflict" });
    expect(await send("changed", [a])).toMatchObject({ status: 409, body: { error: { code: "Crew:InvalidMembers" } } });
    await httpJson(url, "/api/presets/" + a, { method: "DELETE" });
    expect(await create("presets", preset)).not.toBe(a);
    expect(await send("replaced", [b])).toMatchObject({ status: 404, body: { error: { code: "Preset:NotFound" } } });
    const { body } = await httpJson<{ inputs: unknown[]; systemMarkers: { marker: { markerKind: string } }[] }>(url, path);
    expect(body.inputs).toHaveLength(3);
    expect(body.inputs).toContainEqual(expect.objectContaining({
      id: retry.body.receipt.inputId,
      promptFragments,
      executionMentions: [{ ...member, label: expect.any(String) }, { ...named, label: "Reviewer" }, { ...team, label: "Team", presetIds: [a] }],
    }));
    expect(body.systemMarkers.some(entry => entry.marker.markerKind === "execution_mentions_attached")).toBe(false);
  });
});

it("preserves bare target chips on models with default optionDescriptors across spawn, partial not_dispatched, and retry", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "DefaultOpts", workspaceRoot: repo }),
    });
    const selection = { instanceId: "codex", model: "test" };
    const bareReasoned = { instanceId: "codex", model: "reasoned" };
    const bareOther = { instanceId: "codex", model: "other" };
    const fragments = [
      { kind: "text" as const, text: "Compare " },
      { kind: "target" as const, target: bareReasoned, label: "Codex Test / reasoned" },
      { kind: "text" as const, text: " and " },
      { kind: "target" as const, target: bareOther, label: "Codex Test / other" },
    ];
    const prompt = "Compare @Codex Test / reasoned and @Codex Test / other";

    const launched = await httpJson<{ kind: string; receipt: { inputId: string } }>(url, "/api/threads/launch", {
      method: "POST",
      body: JSON.stringify({
        threadId: "multi-target",
        commandId: "cmd-multi-1",
        binding: { projectId: project.id, worktreeId: null },
        prompt,
        promptFragments: fragments,
        selection,
        policy: { runtimeMode: "auto" },
      }),
    });
    expect(launched.status).toBe(200);
    const parentTurn = await Effect.runPromise(Queue.take(provider.started));

    const snap = await httpJson<{ inputs: Array<{ id: string; executionMentions?: unknown[]; promptFragments?: unknown[] }> }>(
      url, "/api/threads/multi-target",
    );
    const inputRow = snap.body.inputs.find(i => i.id === launched.body.receipt.inputId)!;
    expect(inputRow.promptFragments).toEqual(fragments);
    expect(inputRow.executionMentions).toEqual([
      { kind: "target", target: bareReasoned, label: "codex / reasoned" },
      { kind: "target", target: bareOther, label: "codex / other" },
    ]);

    const mount = provider.mountFor(parentTurn.threadId);
    const spawned = await waitFor(
      () => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_spawn", {
        target: bareReasoned,
        prompt: "Review with reasoned",
        runtimeMode: "read-only",
        requestKey: "rk-reasoned",
      }),
      res => !res.isError || res.data.code !== "caller_not_authorized",
    );
    expect(spawned.isError).toBe(false);
    const childTurn = await Effect.runPromise(Queue.take(provider.started));
    await provider.completeTurn(childTurn, "Done");
    await provider.completeTurn(parentTurn);

    const afterFinish = await waitFor(
      () => httpJson<{ items: unknown[]; notDispatched: Array<{ reasonCode: string; requestedTarget: unknown }> }>(
        url, "/api/threads/multi-target/delegations",
      ),
      res => res.body.notDispatched.length === 1,
    );
    expect(afterFinish.body.notDispatched).toEqual([
      expect.objectContaining({
        reasonCode: "agent_did_not_spawn",
        requestedTarget: bareOther,
      }),
    ]);

    const retryRes = await httpJson<{ kind: string }>(url, "/api/threads/multi-target/send?intent=retry", {
      method: "POST",
      body: JSON.stringify({
        commandId: "cmd-multi-retry",
        prompt,
        promptFragments: inputRow.promptFragments,
        executionMentions: [
          { kind: "target", target: bareReasoned },
          { kind: "target", target: bareOther },
        ],
        selection,
        policy: { runtimeMode: "auto" },
      }),
    });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.kind).toBe("accepted");
  });
});

it("allows @child_thread mention when target_unavailable for in-place model switch while keeping cancelled members blocked", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const post = async <T>(path: string, body: object) => {
      const res = await httpJson<T>(url, path, { method: "POST", body: JSON.stringify(body) });
      return res;
    };
    const { body: project } = await post<{ id: string }>("/api/projects", { name: "SwitchTarget", workspaceRoot: repo });
    const parentSel = { instanceId: "codex", model: "test" };
    const childOldSel = { instanceId: "codex", model: "other" };
    const parentPath = "/api/threads/switch-parent";

    expect((await post("/api/threads/launch", {
      threadId: "switch-parent", commandId: "launch", prompt: "Start", selection: parentSel,
      collaborationEnabled: true, binding: { projectId: project.id, worktreeId: null },
    })).status).toBe(200);
    const parentTurn1 = await Effect.runPromise(Queue.take(provider.started));
    const mount = provider.mountFor(parentTurn1.threadId);
    const call = (name: string, args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    await waitFor(() => call("agent_targets"), r => !r.isError);

    const spawnedA = await call("agent_spawn", { prompt: "Inspect A", title: "MemberA", runtimeMode: "read-only", target: childOldSel, requestKey: "rk-a" });
    expect(spawnedA.isError).toBe(false);
    const turnA = await Effect.runPromise(Queue.take(provider.started));
    await provider.completeTurn(turnA, "Initial report");

    const spawnedCancelled = await call("agent_spawn", { prompt: "Cancel me", title: "CancelledMember", runtimeMode: "read-only", target: parentSel, requestKey: "rk-cancel" });
    expect(spawnedCancelled.isError).toBe(false);
    const turnCancel = await Effect.runPromise(Queue.take(provider.started));
    expect((await httpJson(url, `${parentPath}/delegations/${spawnedCancelled.data.delegationId}/cancel`, { method: "POST" })).status).toBe(200);
    await provider.completeTurn(turnCancel, "Stopped", "interrupted");

    // Make MemberA's previous model ("other") unavailable -> reuse becomes target_unavailable.
    provider.hiddenModels.add("other");
    const directory = await httpJson<{ members: Array<{ childThreadId: string; reuse: { canFollowUp: boolean; reasonCode?: string } }> }>(
      url, `${parentPath}/members?includeTerminal=true`,
    );
    const memberA = directory.body.members.find(m => m.childThreadId === turnA.threadId);
    expect(memberA?.reuse).toMatchObject({ canFollowUp: false, reasonCode: "target_unavailable" });

    // Mentioning a cancelled member must still fail.
    const cancelledMention = await post(`${parentPath}/send`, {
      commandId: "mention-cancelled", selection: parentSel, deliveryMode: "queue",
      prompt: "@CancelledMember continue",
      promptFragments: [{ kind: "child_thread", childThreadId: turnCancel.threadId, label: "CancelledMember" }, { kind: "text", text: " continue" }],
    });
    expect(cancelledMention.status).toBe(409);

    // Mentioning the target_unavailable member succeeds so the user/agent can switch its model in-place.
    const switchMention = await post(`${parentPath}/send`, {
      commandId: "mention-target-unavailable", selection: parentSel, deliveryMode: "queue",
      prompt: "@MemberA switch to test",
      promptFragments: [{ kind: "child_thread", childThreadId: turnA.threadId, label: "MemberA" }, { kind: "text", text: " switch to test" }],
    });
    expect(switchMention.status).toBe(200);

    await provider.completeTurn(parentTurn1);
    const parentTurn2 = await Effect.runPromise(Queue.take(provider.started));
    expect(parentTurn2.threadId).toBe("switch-parent");

    // Following up without a replacement selection fails with model_unavailable, while providing a valid replacement switches in-place.
    const noSwitch = await call("agent_follow_up", { childThreadId: turnA.threadId, commandId: "fu-no-sel", prompt: "Try old" });
    expect(noSwitch.data.code).toBe("model_unavailable");
    const withSwitch = await call("agent_follow_up", { childThreadId: turnA.threadId, commandId: "fu-switch", prompt: "Use test", selection: parentSel });
    expect(withSwitch.isError).toBe(false);
    expect(withSwitch.data.kind).toBe("accepted");
    const switchedTurn = await Effect.runPromise(Queue.take(provider.started));
    expect(switchedTurn.threadId).toBe(turnA.threadId);
    const childSnap = await httpJson<{ runs: Array<{ id: string; firstContext?: { selection?: unknown } }> }>(
      url, `/api/threads/${turnA.threadId}`,
    );
    expect(childSnap.body.runs.find(r => r.id === switchedTurn.runId)?.firstContext?.selection).toMatchObject(parentSel);
    await provider.completeTurn(switchedTurn, "Switched report");
    await provider.completeTurn(parentTurn2);
  });
});

it("deduplicates listSnapshots in listMembers and skips redundant old-target checks in sendFollowUp while preserving post-async auth", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "workloom-member-reuse-"));
  try {
    const sel = { instanceId: "codex", model: "test" };
    const makeMember = (id: string, canFollowUp = true) => ({
      childThreadId: id,
      parentThreadId: "parent",
      displayName: id,
      latestDelegationId: `del-${id}`,
      latestHandle: `h-${id}`,
      latestStatus: "completed" as const,
      taskCount: 1,
      latestTaskAt: "2026-12-18T00:00:00Z",
      runtimeMode: "read-only" as const,
      requestedTarget: sel,
      actualTarget: sel,
      reuse: canFollowUp ? { canFollowUp: true as const } : { canFollowUp: false as const, reasonCode: "cancelled" as const, reasonMessage: "cancelled" },
      tasks: [],
      corrections: [],
    });
    const makeFact = (id: string) => ({
      childThreadId: id,
      projectId: "proj-1",
      worktreeId: null,
      checkoutRoot: cwd,
      cwd,
      selection: sel,
      interactionMode: "default" as const,
      runtimeMode: "read-only" as const,
      parentRuntimeMode: "auto" as const,
    });

    const listSnapshotsSpy = vi.fn(() => [{
      instanceId: "codex",
      driver: "codex" as const,
      installed: true,
      enabled: true,
      version: null,
      status: "ready" as const,
      auth: { status: "authenticated" as const },
      checkedAt: "2026-12-18T00:00:00Z",
      supportedRuntimeModes: ["read-only" as const, "auto" as const],
      models: [{ slug: "test", name: "Test", isCustom: false, capabilities: null }],
      skills: [],
      slashCommands: [],
    }]);
    const getCapabilitiesSpy = vi.fn(() => ({
      supportsResume: true, supportsInterrupt: true, supportsSteer: false, supportsRollback: false, supportsFork: false,
      supportsModelSelection: true, supportsUnload: false, supportsEventSubscription: true,
      supportedRuntimeModes: ["read-only" as const, "auto" as const], supportedInteractionModes: ["default" as const],
      supportsMcpConfig: true, mcpToolsReachable: true, canEnforceReadOnly: true,
    }));
    const resolveModelSpy = vi.fn(async (selection: typeof sel) => ({ selection, supportedRuntimeModes: ["read-only" as const, "auto" as const] }));

    let revokeOnSecondChildCheck = false;
    let childAuthCalls = 0;
    const authorize = vi.fn(async (id: string) => {
      if (id === "c1") {
        childAuthCalls += 1;
        if (revokeOnSecondChildCheck && childAuthCalls >= 2) {
          throw new Error("revoked");
        }
      }
    });

    let activeMembers = [makeMember("c1"), makeMember("c2"), makeMember("c3")];
    const sendSpy = vi.fn(async (_body: unknown, _caller: unknown, checkAdmission: () => Promise<void>) => {
      await checkAdmission();
      return {
        kind: "accepted" as const,
        receipt: { scope: "local" as const, commandId: "fu-1", threadId: "c1", inputId: "inp-1", runId: null, acceptedAt: "2026-12-18T00:00:00Z" },
      };
    });

    const facade = createOrchestrationFacade({
      authorize,
      send: sendSpy,
      kernel: {
        ownsChild: (_p: string, childId: string) => activeMembers.some(m => m.childThreadId === childId),
        listByParent: () => activeMembers.map(m => ({ childThreadId: m.childThreadId })) as never,
      } as never,
      store: {
        projectMembers: (query: { childThreadId?: string }) => {
          const list = query.childThreadId ? activeMembers.filter(m => m.childThreadId === query.childThreadId) : activeMembers;
          return {
            directory: { parentThreadId: "parent", members: list },
            factsByChild: new Map(list.map(m => [m.childThreadId, makeFact(m.childThreadId)])),
          };
        },
      } as never,
      providers: {
        listSnapshots: Effect.sync(listSnapshotsSpy),
        resolveAdapter: () => Effect.succeed({ getCapabilities: () => Effect.sync(getCapabilitiesSpy) } as never),
        resolveModel: resolveModelSpy as never,
      },
      readBody: async () => undefined,
      now: () => "2026-12-18T00:00:00Z",
    });

    // 1. listMembers across 3 reusable members calls listSnapshots and getCapabilities only ONCE.
    const listed = await facade.listMembers("parent");
    expect(listed.members).toHaveLength(3);
    expect(listed.members.every(m => m.reuse.canFollowUp)).toBe(true);
    expect(listSnapshotsSpy).toHaveBeenCalledTimes(1);
    expect(getCapabilitiesSpy).toHaveBeenCalledTimes(1);

    // 2. listMembers when no member is reusable calls listSnapshots 0 times.
    listSnapshotsSpy.mockClear();
    getCapabilitiesSpy.mockClear();
    activeMembers = [makeMember("c1", false), makeMember("c2", false)];
    const cancelledOnly = await facade.listMembers("parent");
    expect(cancelledOnly.members).toHaveLength(2);
    expect(listSnapshotsSpy).toHaveBeenCalledTimes(0);
    expect(getCapabilitiesSpy).toHaveBeenCalledTimes(0);

    // 3. sendFollowUp with replacement selection skips old-target listSnapshots/resolveModel,
    //    still blocks cancelled members, and still enforces post-async auth revocation.
    activeMembers = [makeMember("c1", false)];
    await expect(facade.sendFollowUp("parent", {
      childThreadId: "c1", commandId: "fu-cancelled", prompt: "Try", selection: { instanceId: "codex", model: "other" },
    })).rejects.toThrow(/Thread:ReadOnly/);
    expect(listSnapshotsSpy).toHaveBeenCalledTimes(0);

    activeMembers = [makeMember("c1", true)];
    resolveModelSpy.mockClear();
    childAuthCalls = 0;
    const accepted = await facade.sendFollowUp("parent", {
      childThreadId: "c1", commandId: "fu-switch", prompt: "Switch", selection: { instanceId: "codex", model: "other" },
    });
    expect(accepted.kind).toBe("accepted");
    expect(listSnapshotsSpy).toHaveBeenCalledTimes(0);
    expect(resolveModelSpy).toHaveBeenCalledTimes(0);
    expect(childAuthCalls).toBe(2); // pre-async authorizeTarget + post-async authorizeTarget

    // Post-async authorization revocation must still reject.
    childAuthCalls = 0;
    revokeOnSecondChildCheck = true;
    await expect(facade.sendFollowUp("parent", {
      childThreadId: "c1", commandId: "fu-revoked", prompt: "Revoked", selection: { instanceId: "codex", model: "other" },
    })).rejects.toThrow(/Thread:ReadOnly/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("allows following up both a named child and a newly spawned child under mixed @child_thread + @target mentions while blocking unrelated children", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const post = <T>(path: string, body: object) =>
      httpJson<T>(url, path, { method: "POST", body: JSON.stringify(body) });
    const { body: project } = await post<{ id: string }>("/api/projects", { name: "MixedMention", workspaceRoot: repo });
    const selection = { instanceId: "codex", model: "test" };
    const parentPath = "/api/threads/mixed-parent";

    expect((await post("/api/threads/launch", {
      threadId: "mixed-parent", commandId: "launch", prompt: "Start", selection,
      collaborationEnabled: true, binding: { projectId: project.id, worktreeId: null },
    })).status).toBe(200);
    const parentTurn1 = await Effect.runPromise(Queue.take(provider.started));
    const mount = provider.mountFor(parentTurn1.threadId);
    const call = (name: string, args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    await waitFor(() => call("agent_targets"), r => !r.isError);

    const spawnDone = async (rk: string, title: string) => {
      const res = await call("agent_spawn", { prompt: "Initial", title, runtimeMode: "read-only", requestKey: rk });
      expect(res.isError).toBe(false);
      const turn = await Effect.runPromise(Queue.take(provider.started));
      await provider.completeTurn(turn, `${title} done`);
      return turn.threadId;
    };
    const childA = await spawnDone("rk-a", "ChildA");
    const childB = await spawnDone("rk-b", "ChildB");

    // Drain the delegation_result wakeup turn triggered by childA/childB finishing before sending mixed-turn.
    await provider.completeTurn(parentTurn1);
    const resultWakeTurn = await Effect.runPromise(Queue.take(provider.started));
    expect(resultWakeTurn.threadId).toBe("mixed-parent");
    await provider.completeTurn(resultWakeTurn);

    expect((await post(`${parentPath}/send`, {
      commandId: "mixed-turn", selection, prompt: "Mix",
      executionMentions: [{ kind: "child_thread", childThreadId: childA }, { kind: "target", target: selection }],
    })).status).toBe(200);
    const parentTurn2 = await Effect.runPromise(Queue.take(provider.started));
    expect(parentTurn2.threadId).toBe("mixed-parent");
    const mixedMount = provider.mountFor(parentTurn2.threadId);
    const callMixed = (name: string, args = {}) => mcpCall(mixedMount.endpointUrl, mixedMount.bearerToken, name, args);
    await waitFor(() => callMixed("agent_targets"), r => !r.isError);

    // In this mixed Run, spawning a new child C for the named @target and following up C AND A both succeed,
    // while unrelated existing child B remains blocked.
    const spawnC = await callMixed("agent_spawn", { prompt: "New C", title: "ChildC", runtimeMode: "read-only", target: selection, requestKey: "rk-c" });
    expect(spawnC.isError).toBe(false);
    const turnC = await Effect.runPromise(Queue.take(provider.started));
    expect((await callMixed("agent_follow_up", { childThreadId: turnC.threadId, commandId: "fu-c", prompt: "Clarify C" })).data.kind).toBe("accepted");
    expect((await callMixed("agent_follow_up", { childThreadId: childA, commandId: "fu-a", prompt: "Continue A" })).data.kind).toBe("accepted");
    expect((await callMixed("agent_follow_up", { childThreadId: childB, commandId: "fu-b", prompt: "Unauthorized B" })).data.code).toBe("scope_not_enforceable");

    await provider.completeTurn(turnC, "C done");
    await provider.completeTurn(parentTurn2);
  });
});

it("enables traceable parent delegation by default on natural root threads while preserving read-only and explicit-disable boundaries", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: "NaturalCollab", workspaceRoot: repo }),
    });
    const defaults = { selection: { instanceId: "codex", model: "test" }, binding: { projectId: project.id, worktreeId: null } };

    // 1) A natural root mounts parent scope and can spawn without a structured mention.
    const natural = await httpJson<{ thread: { collaborationEnabled: boolean } }>(url, "/api/threads/launch", {
      method: "POST",
      body: JSON.stringify({
        ...defaults,
        threadId: "natural-root",
        commandId: "nat-1",
        prompt: "请直接派发给两位成员分别做首屏布局和记录逻辑，plain @Agent",
        policy: { runtimeMode: "auto" },
      }),
    });
    expect(natural.status).toBe(200);
    expect(natural.body.thread.collaborationEnabled).toBe(true);
    const natTurn = await Effect.runPromise(Queue.take(provider.started));
    const natMount = provider.mountFor(natTurn.threadId);
    expect(natMount.tools).toEqual(expectedMcpTools.parent);
    expect(natMount.staticInstructions).toContain("never driver-native subagents");

    const callNat = (name: string, args: Record<string, unknown> = {}) => mcpCall(natMount.endpointUrl, natMount.bearerToken, name, args);
    const memberA = await waitFor(() => callNat("agent_spawn", { prompt: "首屏布局", title: "首屏布局", requestKey: "layout" }), r => !r.isError);
    const memberB = await callNat("agent_spawn", { prompt: "记录逻辑", title: "记录逻辑", requestKey: "logic" });
    expect(memberA.isError).toBe(false);
    expect(memberB.isError).toBe(false);
    expect(memberA.data).toMatchObject({ status: "queued", waitingForCheckout: "parent_turn" });
    expect(String(memberA.data.queueNotice)).toContain("isolation:'worktree'");
    expect(memberB.data).toMatchObject({ status: "queued", waitingForCheckout: "parent_turn" });
    const psDuringParent = await callNat("agent_ps", {});
    expect(psDuringParent.isError).toBe(false);
    expect(psDuringParent.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "首屏布局", status: "queued", waitingForCheckout: "parent_turn" }),
      expect.objectContaining({ title: "记录逻辑", status: "queued", waitingForCheckout: "parent_turn" }),
    ]));
    // Read-only child on the same checkout does not wait on parent's write turn.
    const roSibling = await callNat("agent_spawn", { prompt: "只读核查", title: "只读核查", runtimeMode: "read-only", requestKey: "ro-check" });
    expect(roSibling.isError).toBe(false);
    expect(roSibling.data.waitingForCheckout).toBeUndefined();
    const roSiblingTurn = await Effect.runPromise(Queue.take(provider.started));
    expect(roSiblingTurn.threadId).toBe(roSibling.data.childThreadId);
    await provider.completeTurn(roSiblingTurn);
    const listNat = await httpJson<{ items: { title: string }[]; notDispatched: unknown[] }>(url, "/api/threads/natural-root/delegations");
    expect(listNat.body.items.map(item => item.title)).toEqual(expect.arrayContaining(["首屏布局", "记录逻辑", "只读核查"]));
    expect(listNat.body.notDispatched).toEqual([]);
    await provider.completeTurn(natTurn);
    const childTurn1 = await Effect.runPromise(Queue.take(provider.started));
    const childMount = provider.mountFor(childTurn1.threadId);
    expect(childMount.tools).toEqual(expectedMcpTools.board);
    expect((await mcpCall(childMount.endpointUrl, childMount.bearerToken, "agent_spawn", { prompt: "nested" })).data.code).toBe("caller_not_authorized");
    await provider.completeTurn(childTurn1);
    const childTurn2 = await Effect.runPromise(Queue.take(provider.started));
    await provider.completeTurn(childTurn2);

    // 2) Read-only root thread: allows read-only research child, rejects writable escalation.
    const roLaunch = await httpJson(url, "/api/threads/launch", {
      method: "POST",
      body: JSON.stringify({
        ...defaults,
        threadId: "ro-root",
        commandId: "ro-1",
        prompt: "请安排只读成员分别研究间隔与误触",
        policy: { runtimeMode: "read-only" },
      }),
    });
    expect(roLaunch.status).toBe(200);
    const roTurn = await Effect.runPromise(Queue.take(provider.started));
    const roMount = provider.mountFor(roTurn.threadId);
    const roCall = (name: string, args: Record<string, unknown> = {}) => mcpCall(roMount.endpointUrl, roMount.bearerToken, name, args);
    const roDenied = await waitFor(() => roCall("agent_spawn", { prompt: "write", runtimeMode: "auto", requestKey: "escalate" }), r => r.data.code !== "caller_not_authorized");
    expect(roDenied.isError).toBe(true);
    expect(roDenied.data.code).toBe("scope_not_enforceable");
    const roOk = await roCall("agent_spawn", { prompt: "research interval", runtimeMode: "read-only", requestKey: "ro-research" });
    expect(roOk.isError).toBe(false);
    await provider.completeTurn(roTurn);
    const roChild = await Effect.runPromise(Queue.take(provider.started));
    await provider.completeTurn(roChild);

    // 3) Disabling collaboration keeps root scope and blocks agent_spawn.
    const disabled = await httpJson<{ thread: { collaborationEnabled: boolean } }>(url, "/api/threads/launch", {
      method: "POST",
      body: JSON.stringify({
        ...defaults,
        threadId: "disabled-root",
        commandId: "dis-1",
        collaborationEnabled: false,
        prompt: "Solo only",
        policy: { runtimeMode: "auto" },
      }),
    });
    expect(disabled.status).toBe(200);
    expect(disabled.body.thread.collaborationEnabled).toBe(false);
    let disTurn = await Effect.runPromise(Queue.take(provider.started));
    while (disTurn.threadId !== "disabled-root") {
      await provider.completeTurn(disTurn);
      disTurn = await Effect.runPromise(Queue.take(provider.started));
    }
    const disMount = provider.mountFor(disTurn.threadId);
    expect(disMount.tools).toEqual(expectedMcpTools.root);
    expect(disMount.staticInstructions).not.toContain("agent_spawn");
    expect((await mcpCall(disMount.endpointUrl, disMount.bearerToken, "agent_spawn", { prompt: "forbidden" })).data.code).toBe("caller_not_authorized");
    await provider.completeTurn(disTurn);
  });
});

describe("J5 first dispatch after Host restart", () => {
  const defaultSelection = { instanceId: "codex", model: "test" };
  const next = (provider: HostContext["provider"]) =>
    Effect.runPromise(Queue.take(provider.started).pipe(Effect.timeout("4 seconds")));
  async function seed(ctx: HostContext, count: number, requiresTools: boolean, approval = false) {
    const { url, repo } = ctx;
    const paths = runtimePaths({ WORKLOOM_HOME: join(repo, "..") }, repo);
    const project = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Restart", workspaceRoot: repo }),
    });
    for (let i = 0; i < count; i++) {
      const plain = i === 1 ? ctx.plain : undefined;
      const provider = plain ?? ctx.provider;
      const tools = !plain && requiresTools;
      const selection = plain ? { instanceId: "pi", model: "test" } : defaultSelection;
      const threadId = "restart-" + i;
      expect((await httpJson(url, "/api/threads/launch", { method: "POST", body: JSON.stringify({
        threadId, commandId: threadId, selection, prompt: "Initial", collaborationEnabled: tools,
        policy: { runtimeMode: "read-only" }, binding: { projectId: project.body.id, worktreeId: null },
      }) })).status).toBe(200);
      const turn = await next(provider);
      expect(turn.threadId).toBe(threadId);
      if (approval) {
        const providerSessionId = provider.sessionByThread.get(threadId)!.id;
        const providerTurnId = "turn-" + turn.runId;
        const envelope = { ...turn, providerSessionId, providerTurnId, at: new Date().toISOString() };
        const events = provider.queueFor(threadId);
        await Effect.runPromise(Queue.offer(events, { ...envelope, type: "turn.started" }));
        await Effect.runPromise(Queue.offer(events, { ...envelope, type: "runtime_request.updated", scope: "turn",
          request: { id: "approval", kind: "approval", status: "pending", providerSessionId, providerTurnId,
            prompt: "Approve?", allowedDecisions: ["accept", "decline"] } }));
        const db = new DatabaseSync(paths.dbPath, { readOnly: true });
        try {
          await waitFor(() => Promise.resolve(db.prepare("SELECT awaiting_request FROM runs WHERE id=?").get(turn.runId)),
            row => row?.awaiting_request === 1);
        } finally { db.close(); }
      } else {
        expect((await httpJson(url, "/api/threads/" + threadId + "/send", { method: "POST", body: JSON.stringify({
          commandId: "queue-" + i, selection, deliveryMode: "queue", policy: { runtimeMode: "auto" },
          prompt: tools ? "Call agent_targets" : "Hello", collaborationEnabled: tools,
        }) })).status).toBe(200);
        if (ctx.plain && !plain) {
          expect((await httpJson(url, "/api/threads/" + threadId + "/send", { method: "POST", body: JSON.stringify({
            commandId: "follow-up", selection, deliveryMode: "queue", policy: { runtimeMode: "auto" },
            prompt: "Follow up", collaborationEnabled: true,
          }) })).status).toBe(200);
        }
      }
    }
    // Capture committed state before the first Host's shutdown finalizers run.
    const db = new DatabaseSync(paths.dbPath);
    try { db.prepare("VACUUM INTO ?").run(paths.dbPath + ".snapshot"); } finally { db.close(); }
  }

  it.each(["normal", "unfinished"])("keeps approval manual with continuation off: %s", async mode => {
    const trace: string[] = [];
    const provider = makeDelegationProvider(undefined, true, trace);
    await withDelegationHost(async ({ url }) => {
      const path = "/api/threads/restart-0";
      expect((await httpJson(url, path)).body).toMatchObject({
        inputs: [{ prompt: "Initial" }], runs: [{ status: "cancelled" }],
      });
      expect(trace).toEqual([]);
      expect((await httpJson(url, path + "/resume", { method: "POST",
        body: JSON.stringify({ commandId: "manual" }) })).body).toMatchObject({ kind: "manual_resume" });
      expect((await next(provider)).threadId).toBe("restart-0");
      expect(trace).not.toContain("answer");
    }, ctx => seed(ctx, 1, false, true), undefined, { provider, prepare(paths) {
      writeFileSync(paths.settingsPath, JSON.stringify({ ...defaultServerSettings, continueThreadsAfterRestart: false }));
      if (mode === "unfinished") paths.dbPath += ".snapshot";
    } });
  });

  function initialRuns(path: string) {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      return db.prepare(`SELECT r.id, count(a.id) AS attempts FROM runs r
        JOIN thread_inputs i ON i.id=r.input_id LEFT JOIN attempts a ON a.run_id=r.id
        WHERE i.prompt='Initial' GROUP BY r.id ORDER BY r.id`).all();
    } finally { db.close(); }
  }

  it("skips a mount-blocked thread for an ordinary driver without reordering its inputs", async () => {
    const provider = makeDelegationProvider();
    const listen = transport.createHttpTransportServer;
    const create = execution.createRuntimeExecutionStore;
    const heads: string[] = [];
    const stores = vi.spyOn(execution, "createRuntimeExecutionStore");
    const listener = vi.spyOn(transport, "createHttpTransportServer");
    let old: ReturnType<typeof initialRuns> = [];
    let path = "";
    try {
      await withDelegationHost(async ({ url }) => {
        for (const prompt of ["Call agent_targets", "Follow up"]) {
          const turn = await next(provider);
          expect(turn).toMatchObject({ threadId: "restart-0", prompt });
          expect(provider.mountFor(turn.threadId).endpointUrl).toBe(url + MCP_PATH);
          await provider.completeTurn(turn);
        }
        expect(initialRuns(path)).toEqual(old);
      }, ctx => seed(ctx, 2, true), undefined, { mixed: true, provider, prepare(paths, plain) {
        paths.dbPath += ".snapshot";
        path = paths.dbPath;
        old = initialRuns(path);
        expect(old).toEqual(Array.from({ length: 2 }, () => ({ id: expect.any(String), attempts: 1 })));
        stores.mockImplementationOnce(db => {
          const store = create(db);
          return { ...store, nextInput(...args) {
            const head = store.nextInput(...args);
            if (head) heads.push(head.threadId);
            return head;
          } };
        });
        listener.mockImplementationOnce(options => Effect.promise(async () => {
          const turn = await next(plain!);
          expect(turn).toMatchObject({ threadId: "restart-1", prompt: "Hello" });
          expect(plain!.sessionByThread.get(turn.threadId)!.input.orchestrationMcp).toBeUndefined();
          expect(heads.slice(0, 2)).toEqual(["restart-0", "restart-1"]);
          const db = new DatabaseSync(path, { readOnly: true });
          try {
            expect(db.prepare(`SELECT i.status, r.id FROM thread_inputs i LEFT JOIN runs r ON r.input_id=i.id
              WHERE i.prompt IN ('Call agent_targets', 'Follow up')`).all()).toEqual([
              { status: "queued", id: null }, { status: "queued", id: null },
            ]);
          } finally { db.close(); }
          await plain!.completeTurn(turn);
        }).pipe(Effect.andThen(listen(options))));
      } });
    } finally {
      listener.mockRestore();
      stores.mockRestore();
    }
  });

  it("interrupts pending restart dispatch on listen failure and releases the state directory", async () => {
    await withDelegationHost(async ctx => {
      await seed(ctx, 1, true);
      const root = join(ctx.repo, "..");
      const paths = runtimePaths({ WORKLOOM_HOME: join(root, "restart") }, ctx.repo);
      mkdirSync(paths.stateDir, { recursive: true });
      copyFileSync(runtimePaths({ WORKLOOM_HOME: root }, ctx.repo).dbPath + ".snapshot", paths.dbPath);
      const trace: string[] = [];
      const provider = makeDelegationProvider(undefined, true, trace);
      const readInput = () => {
        const db = new DatabaseSync(paths.dbPath, { readOnly: true });
        try {
          return db.prepare(`SELECT i.id, i.status, count(DISTINCT r.id) AS runs, count(a.id) AS attempts
            FROM thread_inputs i LEFT JOIN runs r ON r.input_id=i.id LEFT JOIN attempts a ON a.run_id=r.id
            WHERE i.prompt=? GROUP BY i.id`).all("Call agent_targets");
        } finally { db.close(); }
      };
      const old = initialRuns(paths.dbPath);
      expect(old).toEqual([{ id: expect.any(String), attempts: 1 }]);
      const original = readInput();
      expect(original).toEqual([{ id: expect.any(String), status: "queued", runs: 0, attempts: 0 }]);
      const listen = transport.createHttpTransportServer;
      const create = execution.createRuntimeExecutionStore;
      let drained = false;
      const stores = vi.spyOn(execution, "createRuntimeExecutionStore").mockImplementationOnce(db => {
        const store = create(db);
        return { ...store, nextInput(...args) {
          const head = store.nextInput(...args);
          if (!head) drained = true;
          return head;
        } };
      });
      let beforeListen: ReturnType<typeof readInput> = [];
      const spy = vi.spyOn(transport, "createHttpTransportServer").mockImplementationOnce(options =>
        Effect.promise(async () => {
          await waitFor(() => Promise.resolve(drained), Boolean);
          beforeListen = readInput();
        }).pipe(Effect.andThen(listen(options))));
      try {
        const boot = createHostProgram(paths, Number(new URL(ctx.url).port), provider.driver);
        await expect(Effect.runPromise(Effect.scoped(boot))).rejects.toMatchObject({ cause: { code: "EADDRINUSE" } });
        expect(beforeListen).toEqual(original);
        expect(readInput()).toEqual(original);
        expect(trace).toEqual([]);
      } finally {
        spy.mockRestore();
        stores.mockRestore();
      }
      await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        const { url } = yield* createHostProgram(paths, 0, provider.driver);
        yield* Effect.promise(async () => {
          const turn = await next(provider);
          expect(turn.prompt).toBe("Call agent_targets");
          const mount = provider.mountFor(turn.threadId);
          expect(mount.endpointUrl).toBe(url + MCP_PATH);
          expect((await mcpCall(mount.endpointUrl, mount.bearerToken, "agent_targets", {})).isError).toBe(false);
          await provider.completeTurn(turn);
          await waitFor(() => httpJson<{ runs: { id: string; status: string }[] }>(url, "/api/threads/" + turn.threadId),
            r => r.body.runs.some(run => run.id === turn.runId && run.status === "succeeded"));
        });
      })));
      expect(initialRuns(paths.dbPath)).toEqual(old);
      expect(readInput()).toEqual([{ ...original[0], status: "dispatched", runs: 1, attempts: 1 }]);
    });
  });

  it.each(["ordinary", "required", "published first"])("checks restart dispatch: %s", async mode => {
    const tools = mode !== "ordinary";
    const trace: string[] = [];
    let releaseDiscovery!: () => void;
    const discovery = new Promise<void>(resolve => { releaseDiscovery = resolve; });
    const provider = makeDelegationProvider(mode === "published first" ? discovery : undefined, tools, trace);
    const listen = transport.createHttpTransportServer;
    const create = execution.createRuntimeExecutionStore;
    const storeSpy = vi.spyOn(execution, "createRuntimeExecutionStore");
    const listenSpy = vi.spyOn(transport, "createHttpTransportServer");
    let queuedId: string | undefined;
    let observed = 0;
    let endpoint = "";
    let dbPath = "";

    async function observe() {
      while (observed < (tools ? 2 : 1)) {
        // Release the listener if the implementation itself waits for publication.
        // A timeout never counts as a dispatch: consume the same turn after ready.
        const pending = await Effect.runPromise(Queue.take(provider.started).pipe(
          Effect.timeoutOption(endpoint ? "4 seconds" : "1 second")));
        if (pending._tag === "None") return;
        const turn = pending.value;
        const mount = provider.sessionByThread.get(turn.threadId)!.input.orchestrationMcp;
        if (!observed) {
          expect(trace).toContain("preflight:" + turn.runId);
          if (tools) {
            const db = new DatabaseSync(dbPath, { readOnly: true });
            try {
              const queued = await waitFor(() => Promise.resolve(db.prepare("SELECT id FROM runs WHERE status='queued'").get()), Boolean);
              queuedId = String(queued!.id);
              trace.push("queued:" + queuedId);
            } finally { db.close(); }
          }
        } else {
          expect(turn.runId).toBe(queuedId);
          expect(trace).toContain("claim:" + turn.runId);
        }
        observed++;
        if (tools) {
          expect(turn.prompt).toBe("Call agent_targets");
          if (mount) {
            expect(mount.endpointUrl).toBe(endpoint);
            expect(mount.tools).toEqual(expectedMcpTools.parent);
            const first = await mcpCall(mount.endpointUrl, mount.bearerToken, "agent_targets", {});
            expect(first.isError).toBe(false);
            expect(first.data).toContainEqual(expect.objectContaining({ instanceId: "codex", available: true }));
          }
        } else {
          expect(mount).toBeUndefined();
          expect(turn.prompt).toBe("Hello");
        }
        await provider.completeTurn(turn);
      }
    }

    try {
      await withDelegationHost(async ({ url }) => {
        endpoint = url + MCP_PATH;
        trace.push("published:" + endpoint);
        releaseDiscovery();
        if (!tools) expect(observed, trace.join(" → ")).toBe(1);
        await observe();
        expect(observed, trace.join(" → ")).toBe(tools ? 2 : 1);
        if (tools) expect(trace.filter(event => event.startsWith("open:")), trace.join(" → "))
          .toEqual(["open:" + endpoint, "open:" + endpoint]);
      }, ctx => seed(ctx, tools ? 2 : 1, tools), undefined, { provider, prepare(paths) {
        paths.dbPath += ".snapshot";
        dbPath = paths.dbPath;
        storeSpy.mockImplementation(db => {
          const store = create(db);
          return { ...store, finishPreflight(...args) {
            const claim = store.finishPreflight(...args);
            trace.push("preflight:" + (claim?.runId ?? "not dispatched"));
            return claim;
          }, claimNext(...args) {
            const claim = store.claimNext(...args);
            if (claim) trace.push("claim:" + claim.runId);
            return claim;
          } };
        });
        if (mode !== "published first") listenSpy.mockImplementation(options => Effect.promise(async () => {
          trace.push("listen held");
          await observe();
        }).pipe(Effect.andThen(listen(options))));
      } });
    } finally {
      releaseDiscovery();
      listenSpy.mockRestore();
      storeSpy.mockRestore();
    }
  });
});

it("pins a peer segment to its original reference and rejects a shrinking cutoff", async () => {
  let afterRead: (() => Promise<void>) | undefined;
  let onCaller: (() => Promise<void>) | undefined;
  let callerRevoked = false;
  let checks = 0;
  let revoked = false;
  const authorize = async (_: string, id: string) => {
    if (id === "reader" && callerRevoked) throw new Error("reader revoked");
    if (id === "reader" && onCaller) {
      const run = onCaller;
      onCaller = undefined;
      await run();
    }
    if (id === "source" && afterRead && ++checks === 2) {
      const run = afterRead;
      afterRead = undefined;
      await run();
    }
    if (id === "source" && revoked) throw new Error("revoked");
  };
  await withDelegationHost(async ({ url, repo, provider }) => {
    async function post(path: string, body: object) {
      const response = await httpJson<{ id: string; receipt: { inputId: string } }>(url, "/api/" + path,
        { method: "POST", body: JSON.stringify(body) });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return response.body;
    }
    const project = await post("projects", { name: "Demo", workspaceRoot: repo });
    const selection = { instanceId: "codex", model: "test" };
    const references = [{ kind: "thread", threadId: "source" }];
    for (const threadId of ["source", "reader"]) {
      await post("threads/launch", { threadId, commandId: threadId, prompt: threadId, selection,
        collaborationEnabled: true, binding: { projectId: project.id, worktreeId: null } });
      await Effect.runPromise(Queue.take(provider.started));
    }
    const mount = provider.mountFor("reader");
    const read = (args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, "agent_read_thread",
      { threadId: "source", view: "rounds", ...args });
    expect((await read()).isError).toBe(true);
    const queue = async (threadId: string, commandId: string) =>
      (await post("threads/" + threadId + "/send", { commandId, prompt: commandId, selection,
        deliveryMode: "queue", ...(threadId === "reader" && { references }) })).receipt.inputId;
    const older = await queue("reader", "older");
    const middle = await queue("source", "private-middle");
    const newer = await queue("reader", "newer");
    const db = new DatabaseSync(runtimePaths({ WORKLOOM_HOME: join(repo, "..") }, repo).dbPath, { readOnly: true });
    try {
      const position = (id: string) => Number(db.prepare(
        "SELECT min(rowid) AS pos FROM thread_events WHERE event_type='inputUpdated' AND json_extract(payload_json,'$.input.id')=?",
      ).get(id)?.pos);
      expect(position(older)).toBeGreaterThan(0);
      expect(position(middle)).toBeGreaterThan(position(older));
      expect(position(newer)).toBeGreaterThan(position(middle));
    } finally {
      db.close();
    }
    expect(JSON.stringify((await read()).data)).toContain(middle);
    afterRead = async () => { await post("threads/reader/inputs/" + newer, { kind: "cancel" }); };
    const stale = await read();
    expect(checks).toBe(2);
    const fresh = await read();
    expect(fresh.isError).toBe(false);
    expect(JSON.stringify(fresh.data)).not.toContain(middle);
    expect(stale.data).toEqual({ code: "caller_not_authorized" });
    checks = 0;
    let expanded = "";
    afterRead = async () => { expanded = await queue("reader", "expanded"); };
    const bounded = await read();
    expect(bounded.data).toEqual(fresh.data);
    expect(JSON.stringify((await read()).data)).toContain(middle);
    checks = 0;
    let cancelled = false;
    provider.historyHooks.set("source", async () => {
      await post("threads/reader/inputs/" + expanded, { kind: "cancel" });
      cancelled = true;
    });
    const runs = await read({ view: undefined });
    expect(cancelled).toBe(true);
    expect(runs.data).toEqual({ code: "caller_not_authorized" });
    expect((await read({ view: "input", inputId: middle })).data).toEqual({ code: "not_found" });
    onCaller = async () => { await queue("reader", "during-first-check"); };
    const initial = await read();
    expect.soft(initial.data).toEqual(fresh.data);
    expect(JSON.stringify((await read()).data)).toContain(middle);
    afterRead = async () => { callerRevoked = true; };
    expect.soft((await read()).data).toEqual({ code: "caller_not_authorized" });
    expect(callerRevoked).toBe(true);
    callerRevoked = false;
    checks = 0;
    afterRead = async () => { revoked = true; };
    expect((await read()).data).toEqual({ code: "caller_not_authorized" });
  }, undefined, undefined, undefined, authorize);
});

it("isolates board, root, parent and local segment grants", async () => {
  let memberId = "";
  let memberChecks = 0;
  let revokeAt = 0;
  let denied = false;
  const authorize = async (_: string, id: string) => {
    if (id === memberId && ++memberChecks === revokeAt) {
      await Promise.resolve();
      denied = true;
    }
    if (id === "owner" && denied) throw new Error("owner revoked");
  };
  await withDelegationHost(async ({ url, repo, provider }) => {
    const post = (path: string, body: object) => httpJson<{ id: string }>(url, "/api/" + path,
      { method: "POST", body: JSON.stringify(body) });
    const project = await post("projects", { name: "Demo", workspaceRoot: repo });
    let ownerTurn!: ProviderTurnInput;
    for (const threadId of ["owner", "solo"]) {
      const launch = await post("threads/launch", {
        threadId, commandId: threadId, prompt: threadId, collaborationEnabled: threadId === "owner",
        selection: { instanceId: "codex", model: "test" }, binding: { projectId: project.body.id, worktreeId: null },
        ...(threadId === "solo" && { references: [{ kind: "thread", threadId: "owner" }] }),
      });
      expect(launch.status).toBe(200);
      const turn = await Effect.runPromise(Queue.take(provider.started));
      if (threadId === "owner") ownerTurn = turn;
    }
    const owner = provider.mountFor("owner");
    const spawn = await waitFor(() => mcpCall(owner.endpointUrl, owner.bearerToken, "agent_spawn",
      { prompt: "review", requestKey: "review", runtimeMode: "read-only" }), result => !result.isError);
    const child = (await Effect.runPromise(Queue.take(provider.started))).threadId;
    expect(child).toBe(spawn.data.childThreadId);
    const read = async (id: string, threadId: string, args = {}) => {
      const mount = provider.mountFor(id);
      return (await mcpCall(mount.endpointUrl, mount.bearerToken, "agent_read_thread", { threadId, ...args })).data;
    };
    for (const id of ["owner", "solo", child]) expect(await read(id, id)).toMatchObject({ threadId: id });
    expect(await read(child, "owner")).toEqual({ code: "caller_not_authorized" });
    expect(await read("solo", child)).toEqual({ code: "caller_not_authorized" });
    expect(await read("solo", "owner")).toMatchObject({ threadId: "owner", runs: expect.any(Array) });
    memberId = child;
    expect(await read("owner", child)).toMatchObject({ member: expect.any(Object), memberRuns: expect.any(Array) });
    revokeAt = memberChecks;
    expect(revokeAt).toBeGreaterThan(2);
    memberChecks = 0;
    expect.soft(await read("owner", child)).toEqual({ code: "caller_not_authorized" });
    expect(denied).toBe(true);
    denied = false;
    revokeAt = 0;
    expect(await read("owner", child, { view: "rounds" })).not.toHaveProperty("member");
    const local = await post("threads/owner/segment", { threadId: child });
    expect(local.status).toBe(200);
    expect(local.body).toMatchObject({ threadId: child, runs: expect.any(Array) });
    expect(local.body).not.toHaveProperty("member");
    expect((await post("threads/owner/send", { commandId: "solo-next", prompt: "solo", collaborationEnabled: false,
      selection: { instanceId: "codex", model: "test" } })).status).toBe(200);
    await provider.completeTurn(ownerTurn);
    const next = await Effect.runPromise(Queue.take(provider.started));
    expect(next.threadId).toBe("owner");
    expect(provider.mountFor("owner").tools).toEqual(expectedMcpTools.root);
    expect(await read("owner", "owner")).toMatchObject({ threadId: "owner" });
    expect(await read("owner", child)).toEqual({ code: "caller_not_authorized" });
    expect((await post("threads/owner/segment", { threadId: child })).status).toBe(200);
  }, undefined, undefined, undefined, authorize);
});

it("denies segment reads when synchronous access is revoked or fails during history lookup", async () => {
  let failure: "revoked" | "error" | undefined;
  const authorize: NonNullable<Parameters<typeof createHostProgram>[5]> = () => undefined;
  authorize.isCurrent = () => {
    if (failure === "error") throw new Error("authorization unavailable");
    return failure !== "revoked";
  };
  await withDelegationHost(async ({ url, repo, provider }) => {
    const post = (path: string, body: object) => httpJson<{ id: string }>(url, "/api/" + path,
      { method: "POST", body: JSON.stringify(body) });
    const project = await post("projects", { name: "Demo", workspaceRoot: repo });
    const threadId = "reader";
    const launch = await post("threads/launch", {
      threadId, commandId: threadId, prompt: "private history",
      selection: { instanceId: "codex", model: "test" }, binding: { projectId: project.body.id, worktreeId: null },
    });
    expect(launch.status).toBe(200);
    await Effect.runPromise(Queue.take(provider.started));
    const mount = provider.mountFor(threadId);
    for (const mode of ["revoked", "error"] as const) {
      const duringRead = async () => { failure = mode; };
      provider.historyHooks.set(threadId, duringRead);
      const local = await post("threads/reader/segment", { threadId });
      expect(failure).toBe(mode);
      expect(local.status).toBe(409);
      expect(local.body).toMatchObject({ error: { code: "Thread:ReadOnly" } });
      failure = undefined;
      provider.historyHooks.set(threadId, duringRead);
      const agent = await mcpCall(mount.endpointUrl, mount.bearerToken, "agent_read_thread", { threadId });
      expect(failure).toBe(mode);
      expect(agent.isError).toBe(true);
      expect(agent.data).toEqual({ code: "caller_not_authorized" });
      failure = undefined;
    }
  }, undefined, undefined, undefined, authorize);
});

it("isolates private child fragments and tasks from a referencing reader", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    async function post(path: string, body: object) {
      const response = await httpJson<{ id: string; receipt: { inputId: string } }>(url, "/api/" + path,
        { method: "POST", body: JSON.stringify(body) });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return response.body;
    }
    const project = await post("projects", { name: "Demo", workspaceRoot: repo });
    const selection = { instanceId: "codex", model: "test" };
    const binding = { projectId: project.id, worktreeId: null };
    await post("threads/launch", { threadId: "source", commandId: "start", prompt: "start", selection, binding });
    const source = await Effect.runPromise(Queue.take(provider.started));
    const owner = provider.mountFor("source");
    const spawn = await waitFor(() => mcpCall(owner.endpointUrl, owner.bearerToken, "agent_spawn",
      { prompt: "review", runtimeMode: "read-only", requestKey: "private" }), result => !result.isError);
    const child = await Effect.runPromise(Queue.take(provider.started));
    expect(child.threadId).toBe(spawn.data.childThreadId);
    const text = { kind: "text", text: " continue" };
    const fragments = [{ kind: "child_thread", childThreadId: child.threadId, label: "Reviewer", meta: "private-meta" }, text];
    const { receipt } = await post("threads/source/send", { commandId: "mention", prompt: "@Reviewer continue",
      promptFragments: fragments, selection, deliveryMode: "queue" });
    await post("threads/launch", { threadId: "reader", commandId: "read", prompt: "read", selection, binding,
      references: [{ kind: "thread", threadId: "source" }] });
    await Effect.runPromise(Queue.take(provider.started));
    const read = async (id: string, query: object) => {
      const mount = provider.mountFor(id);
      const result = await mcpCall(mount.endpointUrl, mount.bearerToken, "agent_read_thread", { threadId: "source", ...query });
      expect(result.isError).toBe(false);
      return result.data;
    };
    const query = { view: "input", inputId: receipt.inputId };
    expect((await read("source", query)).first.promptFragments).toEqual(fragments);
    const peer = await read("reader", query);
    expect(peer.first.promptFragments).toEqual([text]);
    expect(peer.first).not.toHaveProperty("executionMentions");
    expect(JSON.stringify(peer)).not.toContain(child.threadId);
    expect(JSON.stringify(peer)).not.toContain("private-meta");
    const rounds = { view: "rounds" };
    expect((await read("source", rounds)).rounds).toContainEqual(expect.objectContaining({
      run: expect.objectContaining({ id: source.runId }), tasks: expect.arrayContaining([expect.any(Object)]),
    }));
    const visible = await read("reader", rounds);
    expect(visible.rounds).toContainEqual(expect.objectContaining({
      run: expect.objectContaining({ id: source.runId }), tasks: [],
    }));
    for (const round of visible.rounds) expect(round.tasks).toEqual([]);
  });
});

it("isolates every Run page after a shrunk reference excludes a later turn", async () => {
  await withDelegationHost(async ({ url, repo, provider }) => {
    async function post(path: string, body: object) {
      const response = await httpJson<{ id: string; receipt: { inputId: string } }>(url, "/api/" + path,
        { method: "POST", body: JSON.stringify(body) });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return response.body;
    }
    const project = await post("projects", { name: "Demo", workspaceRoot: repo });
    const selection = { instanceId: "codex", model: "test" };
    const binding = { projectId: project.id, worktreeId: null };
    const references = [{ kind: "thread", threadId: "source" }];
    const next = () => Effect.runPromise(Queue.take(provider.started));
    await post("threads/launch", { threadId: "source", commandId: "one", prompt: "first", selection, binding });
    const first = await next();
    await post("threads/source/send", { commandId: "two", prompt: "second", selection, deliveryMode: "queue" });
    await provider.completeTurn(first);
    const second = await next();
    await post("threads/launch", { threadId: "reader", commandId: "reader", prompt: "read", selection, binding,
      references, policy: { runtimeMode: "read-only" } });
    expect((await next()).threadId).toBe("reader");
    await post("threads/source/send", { commandId: "three", prompt: "private-third", selection, deliveryMode: "queue" });
    await provider.completeTurn(second);
    const third = await next();
    expect(third.threadId).toBe("source");
    const newer = await post("threads/reader/send", { commandId: "expand", prompt: "expand", selection,
      references, deliveryMode: "queue" });
    const mount = provider.mountFor("reader");
    const page = async (offset: number) => {
      const result = await mcpCall(mount.endpointUrl, mount.bearerToken, "agent_read_thread",
        { threadId: "source", offset, limit: 1 });
      expect(result.isError).toBe(false);
      return result.data;
    };
    expect(await page(2)).toMatchObject({ runs: [{ runId: third.runId }], nextOffset: null });
    await post("threads/reader/inputs/" + newer.receipt.inputId, { kind: "cancel" });
    const start = await page(0);
    expect(start).toMatchObject({ runs: [{ runId: first.runId, messages: expect.arrayContaining([
      { role: "user", text: "first" },
    ]) }], nextOffset: 1 });
    const end = await page(start.nextOffset);
    expect(end).toMatchObject({ runs: [{ runId: second.runId, messages: expect.arrayContaining([
      { role: "user", text: "second" },
    ]) }], nextOffset: null });
    expect(JSON.stringify([start, end])).not.toContain("private-third");
    expect(await page(2)).toMatchObject({ runs: [], nextOffset: null });
  });
});

it("keeps shared checkout wait reasons stable across parent turns and agent_ps filters", async () => {
  let onMemberCheck: ((id: string) => Promise<void>) | undefined;
  await withDelegationHost(async ({ url, repo, provider }) => {
    const post = <T>(path: string, body: object) =>
      httpJson<T>(url, path, { method: "POST", body: JSON.stringify(body) });
    const { body: project } = await post<{ id: string }>("/api/projects", { name: "Queue", workspaceRoot: repo });
    const selection = { instanceId: "codex", model: "test" };
    const threadId = "queue-parent";
    expect((await post("/api/threads/launch", {
      threadId, selection, commandId: "write", prompt: "Delegate", policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    })).status).toBe(200);
    const take = () => Effect.runPromise(Queue.take(provider.started));
    const first = await take();
    const call = (name: string, args = {}) => {
      const mount = provider.mountFor(threadId);
      return mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
    };
    await waitFor(() => call("agent_targets"), r => !r.isError);
    for (const requestKey of ["A", "B"]) {
      expect((await call("agent_spawn", { requestKey, prompt: requestKey, title: requestKey })).data)
        .toMatchObject({ status: "queued", waitingForCheckout: "parent_turn" });
    }
    const isolated = await call("agent_spawn", { requestKey: "isolated", prompt: "Independent", isolation: "worktree" });
    expect(isolated.isError).toBe(false);
    expect(isolated.data.waitingForCheckout).toBeUndefined();
    const independent = await take();
    expect(independent.threadId).toBe(isolated.data.childThreadId);
    await provider.completeTurn(first);
    const writer = await take();
    expect((await post("/api/threads/" + threadId + "/send", {
      commandId: "observe", selection, prompt: "Observe", policy: { runtimeMode: "read-only" },
    })).status).toBe(200);
    const observer = await take();
    expect(observer.threadId).toBe(threadId);
    const before = await waitFor(() => call("agent_ps"), r => !r.isError);
    const b = before.data.find((row: { title: string }) => row.title === "B");
    const { delegationId, handle, boundRunId, childThreadId } = b;
    expect(boundRunId).toEqual(expect.any(String));
    const identity = { delegationId, handle, boundRunId, childThreadId };
    const queued = { ...identity, status: "queued", checkout: expect.objectContaining({ root: repo }), consumptionState: null,
      waitingForCheckout: "other_writer", queueNotice: expect.stringContaining("another active writer") };
    const active = { title: "A", status: "running", boundRunId: writer.runId, checkout: expect.objectContaining({ root: repo }) };
    const filters = [{ requestKey: "B" }, { handle }, { delegationId }, { boundRunId }];
    const results = [];
    for (const filter of filters) results.push((await call("agent_ps", filter)).data);
    const after = await call("agent_ps");
    for (const snapshot of [before, after]) {
      expect(snapshot.data).toEqual(expect.arrayContaining([expect.objectContaining(active), expect.objectContaining(queued)]));
    }
    for (const rows of results) expect(rows).toMatchObject([queued]);
    let promoted: ProviderTurnInput | undefined;
    onMemberCheck = async id => {
      if (id !== childThreadId) return;
      onMemberCheck = undefined;
      await provider.completeTurn(writer);
      promoted = await take();
    };
    const crossing = await call("agent_ps", { requestKey: "B" });
    const next = promoted;
    if (!next) throw new Error("B was not promoted during member authorization");
    expect(next).toMatchObject({ threadId: childThreadId, runId: boundRunId });
    expect(crossing.data).toMatchObject([{ ...identity, status: "running" }]);
    expect(crossing.data[0].waitingForCheckout).toBeUndefined();
    const released = await waitFor(() => call("agent_ps", { boundRunId }), r => r.data[0]?.status === "running");
    expect(released.data).toMatchObject([{ ...identity, consumptionState: null }]);
    expect(released.data[0].waitingForCheckout).toBeUndefined();
    expect(released.data[0].queueNotice).toBeUndefined();
    await provider.completeTurn(next);
    await provider.completeTurn(independent);
    await provider.completeTurn(observer);
  }, undefined, undefined, undefined, async (_, id) => onMemberCheck?.(id));
});
