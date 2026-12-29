import type { createHostProgram } from "../../host-program.ts";
import type { RunDetailsPage } from "@workloom/contracts";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Deferred, Effect, Queue } from "effect";
import { expect, it, vi } from "vitest";
import { createOrchestrationFacade } from "../orchestration-facade.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { withDelegationHost, httpJson, mcpCall, waitFor } from "./delegation-host.testkit.ts";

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

it.each(["query cost", "revocation during reuse lookup", "revocation with replacement"])("checks member follow-up %s", async scenario => {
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

    const entered = Deferred.makeUnsafe<void>();
    const release = Deferred.makeUnsafe<void>();
    let revoked = false;
    const committed: unknown[] = [];
    let childAuthCalls = 0;
    const authorize = vi.fn(async (id: string) => {
      if (id === "c1") {
        childAuthCalls += 1;
        if (revoked) {
          throw new Error("revoked");
        }
      }
    });

    let activeMembers = [makeMember("c1"), makeMember("c2"), makeMember("c3")];
    const sendSpy = vi.fn(async (_body: unknown, _caller: unknown, checkAdmission: () => Promise<void>) => {
      if (scenario === "revocation with replacement") {
        await Effect.runPromise(Deferred.succeed(entered, undefined));
        await Effect.runPromise(Deferred.await(release));
      }
      await checkAdmission();
      committed.push(_body);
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
        listSnapshots: Effect.gen(function* () {
          if (scenario === "revocation during reuse lookup") {
            yield* Deferred.succeed(entered, undefined);
            yield* Deferred.await(release);
          }
          return listSnapshotsSpy();
        }),
        resolveAdapter: () => Effect.succeed({ getCapabilities: () => Effect.sync(getCapabilitiesSpy) } as never),
        resolveModel: resolveModelSpy as never,
      },
      readBody: async () => undefined,
      now: () => "2026-12-18T00:00:00Z",
    });

    const checkRevocation = async () => {
      const pending = facade.sendFollowUp("parent", {
        childThreadId: "c1", commandId: "fu-revoked", prompt: "Revoked",
        ...(scenario === "revocation with replacement" && { selection: { instanceId: "codex", model: "other" } }),
      });
      // Surface an early checkout or authorization failure instead of timing out at the gate.
      await Promise.race([
        Effect.runPromise(Deferred.await(entered)),
        pending.then(() => { throw new Error("Follow-up committed before the revocation gate"); }),
      ]);
      revoked = true;
      await Effect.runPromise(Deferred.succeed(release, undefined));
      await expect(pending).rejects.toThrow(/Thread:ReadOnly/);
      expect(committed).toEqual([]);
    };
    if (scenario !== "query cost") return await checkRevocation();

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
    //    but still blocks cancelled members.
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

    expect(committed).toHaveLength(1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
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
