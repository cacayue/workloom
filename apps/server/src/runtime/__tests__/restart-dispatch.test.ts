import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { Effect, Queue } from "effect";
import { describe, expect, it, vi } from "vitest";
import { defaultServerSettings } from "@workloom/contracts";
import * as transport from "../../transport/http/http-server.ts";
import * as execution from "../../persistence/runtime/execution-store.ts";
import { MCP_PATH } from "../../mcp/mcp-session-registry.ts";
import { createHostProgram } from "../../host-program.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { expectedMcpTools } from "./host-harness.testkit.ts";
import { makeDelegationProvider, type HostContext, withDelegationHost, httpJson, mcpCall, waitFor } from "./delegation-host.testkit.ts";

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
      copyFileSync(join(root, "conversation-deletions.json"), join(paths.baseDir, "conversation-deletions.json"));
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
