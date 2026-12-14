import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FirstExecutionContext } from "@workloom/contracts";
import { openSqliteDatabaseScoped } from "../../persistence/sqlite.ts";
import { createDelegationStore } from "../../persistence/runtime/delegation-store.ts";
import { createRuntimeExecutionStore } from "../../persistence/runtime/execution-store.ts";
import { createSendCommandStore } from "../../persistence/runtime/runtime-store.ts";
import { RunExecutorError } from "../../shared/runtime-errors.ts";
import { createDelegationKernel } from "../../runtime/delegation-kernel.ts";
import { createOrchestrationFacade } from "../../runtime/orchestration-facade.ts";
import { MCP_PATH, McpSessionRegistry } from "../mcp-session-registry.ts";
import { createOrchestrationHandler } from "../orchestration-handlers.ts";
import { createMcpServer } from "../orchestration-mcp-server.ts";
import { assertOrchestrationToolSchemas, orchestrationTools } from "../orchestration-tools.ts";

it("keeps the eager tool definitions ordered and below 500 UTF-8 bytes", () => {
  assertOrchestrationToolSchemas();
  expect(orchestrationTools.map(t => t.name)).toEqual(["agent_spawn", "agent_ps", "agent_read_result", "agent_follow_up", "agent_read_thread", "agent_kill"]);
  for (const tool of orchestrationTools) expect(Buffer.byteLength(JSON.stringify(tool), "utf8")).toBeLessThan(500);
});

it.live("loopback RPC authenticates each live consumer, scopes handles and delegates via SQLite CAS", () => Effect.scoped(Effect.gen(function* () {
  const cwd = mkdtempSync(join(tmpdir(), "host-mcp-"));
  yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(cwd, { recursive: true, force: true })));
  writeFileSync(join(cwd, "notes"), "review");
  symlinkSync(import.meta.filename, join(cwd, "outside"));
  const db = yield* openSqliteDatabaseScoped({ dbPath: join(cwd, "host.db"), busyTimeoutMs: 0,
    migrationsFolder: fileURLToPath(new URL("../../../drizzle/", import.meta.url)) });
  const store = createDelegationStore(db);
  const exec = createRuntimeExecutionStore(db);
  const at = "2026-12-13T01:00:00.000Z";
  const binding = { projectId: null, worktreeId: null };
  const checkedBinding = { binding, slot: null, project: null };
  const target = { instanceId: "test", model: "m" };
  const context: FirstExecutionContext = { ...binding, checkout: null, selection: target,
    policy: { cwd, interactionMode: "default", runtimeMode: "read-only" } };
  const sessions = new McpSessionRegistry();
  const cleaned: string[] = [];
  const kernel = createDelegationKernel(store, () => at, async row => { cleaned.push(row.id); }, () => {});
  let reachable = true;
  let enforced = true;
  const providers = {
    resolveAdapter: (id: string) => id !== "test" && id !== "replacement" ? Effect.fail(new RunExecutorError({ code: "Runtime:ProviderNotFound", message: id }))
      : Effect.succeed({ instanceId: id, driverKind: "codex" as const, openSession: () => Effect.die("unexpected open"),
        getCapabilities: () => Effect.succeed({
          supportsResume: true, supportsInterrupt: true, supportsSteer: false, supportsRollback: false,
          supportsFork: false, supportsModelSelection: false, supportsUnload: false, supportsEventSubscription: true,
          supportedRuntimeModes: ["read-only" as const], supportsMcpConfig: true, mcpToolsReachable: reachable, canEnforceReadOnly: enforced,
        }) }),
    resolveModel: async () => ({ selection: target, supportedRuntimeModes: ["read-only" as const] }),
  };
  const facade = createOrchestrationFacade({
    kernel, now: () => at, readBody: async row => "report:" + row.boundRunId, providers,
    segment: async ({ threadId }) => ({ threadId, offset: 0, limit: 10, totalRuns: 1, nextOffset: null, runs: [] }),
  });
  const call = createOrchestrationHandler({ sessions, store, facade });
  const server = createServer(createMcpServer(sessions, call));
  yield* Effect.addFinalizer(() => Effect.promise(() => new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  })));
  server.listen(0, "127.0.0.1");
  yield* Effect.promise(() => once(server, "listening"));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing address");
  sessions.endpointUrl = "http://127.0.0.1:" + address.port + MCP_PATH;
  function credential(threadId: string, instanceId = "test") {
    sessions.setEnabled(threadId, true);
    const issued = sessions.issue(threadId, instanceId);
    issued.bind("session-" + threadId);
    return issued.mount.bearerToken;
  }
  function start({ threadId, runId }: { threadId: string; runId: string }, instanceId = "test") {
    const attemptId = "attempt-" + runId;
    expect(exec.recordIntent({ threadId, providerSessionId: "session-" + threadId, attempt: {
      id: attemptId, runId, instanceId, providerThreadId: "native-" + threadId, dispatchedAt: at,
      dispatch: { kind: "possiblyDelivered", loss: null }, native: { kind: "unobserved" },
    } })).toBe(true);
    exec.recordFact({ runId, attemptId, at, fact: { kind: "identified", turnId: "turn", startedAt: at } });
    return () => exec.recordFact({ runId, attemptId, at, verification: { readonlyVerification: "clean", afterFingerprint: "ok" },
      fact: { kind: "terminal", turnId: "turn", outcome: "completed", startedAt: at, observedAt: at, endedAt: at } });
  }
  function launch(threadId: string) {
    createSendCommandStore(db).acceptLaunch({ at, payloadFingerprint: threadId, checkedBinding, firstContext: context,
      command: { scope: "local", threadId, commandId: threadId, binding, prompt: "review" } });
    return { token: credential(threadId), finish: start(exec.claimNext(at)!) };
  }
  const a = launch("parent");
  const b = launch("other");
  const post = (token: string, method: string, params = {}) => fetch(sessions.endpointUrl, {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method, params, ...(method.startsWith("notifications/") ? {} : { id: 1 }) }),
  });
  const tool = (token: string, name: string, args = {}) => Effect.promise(async () => {
    const response = await post(token, "tools/call", { name, arguments: args });
    const rpc = JSON.parse(await response.text());
    return JSON.parse(rpc.result.content[0].text);
  });
  const opening = sessions.issue("parent", "test");
  expect((yield* Effect.promise(() => post(opening.mount.bearerToken, "tools/list"))).status).toBe(200);
  expect(yield* tool(opening.mount.bearerToken, "agent_ps")).toEqual({ code: "caller_not_authorized" });
  opening.revoke();
  expect(a.token).not.toBe(b.token);
  expect((yield* Effect.promise(() => post("bad", "initialize"))).status).toBe(401);
  expect(yield* Effect.promise(async () => (await post(a.token, "initialize")).json())).toMatchObject({ id: 1, result: { capabilities: { tools: {} } } });
  expect((yield* Effect.promise(() => post(a.token, "notifications/initialized"))).status).toBe(202);
  expect(yield* Effect.promise(async () => (await post(a.token, "tools/list")).json())).toMatchObject({ result: { tools: orchestrationTools } });
  const spawn = (args = {}) => tool(a.token, "agent_spawn", { target, prompt: "review", ...args });
  expect(yield* spawn({ target: { ...target, instanceId: "missing" } })).toEqual({ code: "driver_not_registered" });
  reachable = false;
  expect(yield* spawn()).toEqual({ code: "mcp_unavailable" });
  reachable = true;
  enforced = false;
  expect(yield* spawn()).toEqual({ code: "scope_not_enforceable" });
  enforced = true;
  for (const ref of ["missing", "outside"]) expect(yield* spawn({ refs: [ref] })).toEqual({ code: "artifact_unreadable" });
  const child = yield* spawn({ refs: ["notes"], parentThreadId: "other" });
  expect(child.status).toBe("queued");
  const handle = { handle: child.handle };
  expect(yield* tool(b.token, "agent_kill", handle)).toEqual({ code: "not_found" });
  expect(yield* tool(a.token, "agent_read_result", handle)).toMatchObject({ resultReady: false });
  const claim = exec.claimNext(at)!;
  expect(yield* tool(b.token, "agent_read_thread", { threadId: claim.threadId })).toEqual({ code: "not_found" });
  expect(yield* tool(b.token, "agent_follow_up", { childThreadId: claim.threadId, commandId: "other", prompt: "x" })).toEqual({ code: "not_found" });
  expect(claim.prompt).toContain("notes");
  const finish = start(claim);
  expect(yield* tool(credential(claim.threadId), "agent_spawn", { target, prompt: "nested" })).toEqual({ code: "slot_or_depth_limit" });
  finish();
  a.finish();
  expect(yield* tool(a.token, "agent_ps", { parentRunId: "spoof" })).toEqual({ code: "caller_not_authorized" });
  const replacement = { ...context, selection: { ...target, instanceId: "replacement" } };
  start(exec.finishPreflight(exec.nextInput()!, { firstContext: replacement, binding: checkedBinding }, at)!, "replacement");
  expect(yield* tool(a.token, "agent_read_result", handle)).toEqual({ code: "caller_not_authorized" });
  a.token = credential("parent", "replacement");
  const list = yield* tool(a.token, "agent_ps");
  expect(list[0]).toMatchObject({ ...handle, status: "completed", resultReady: true });
  expect(list[0]).not.toHaveProperty("body");
  expect(yield* tool(a.token, "agent_read_thread", { threadId: claim.threadId })).toMatchObject({ threadId: claim.threadId });
  expect(yield* tool(a.token, "agent_read_result", { ...handle, boundRunId: "wrong" })).toEqual({ code: "not_found" });
  expect(yield* tool(a.token, "agent_read_result", handle)).toMatchObject({
    body: "report:" + claim.runId, readonlyVerification: "clean", refs: [{ boundRunId: claim.runId }],
  });
  expect(yield* tool(a.token, "agent_kill", handle)).toMatchObject({ status: "completed" });
  const next = yield* spawn();
  expect(yield* tool(a.token, "agent_kill", { handle: next.handle })).toMatchObject({ status: "cancelled" });
  expect(cleaned).toEqual([next.delegationId]);
  sessions.revoke(a.token);
  expect((yield* Effect.promise(() => post(a.token, "tools/list"))).status).toBe(401);
  expect(yield* tool(b.token, "agent_ps")).toEqual([]);
})));
