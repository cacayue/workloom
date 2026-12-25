import { it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { expect, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdirSync, readFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FirstExecutionContext, ModelSelection, PendingRequest, ServerProvider } from "@workloom/contracts";
import { openSqliteDatabaseScoped } from "../../persistence/sqlite.ts";
import { createBoardStore } from "../../persistence/runtime/board-store.ts";
import { createWorkspaceStore } from "../../persistence/runtime/workspace-store.ts";
import { createWorkspace } from "../../runtime/workspace.ts";
import { git } from "../../runtime/workspace-git.ts";
import { createDelegationStore } from "../../persistence/runtime/delegation-store.ts";
import { createThreadReadStore } from "../../persistence/runtime/thread-read-store.ts";
import { createRuntimeExecutionStore } from "../../persistence/runtime/execution-store.ts";
import { createSendCommandStore } from "../../persistence/runtime/runtime-store.ts";
import { RunExecutorError } from "../../shared/runtime-errors.ts";
import { createDelegationKernel } from "../../runtime/delegation-kernel.ts";
import { createOrchestrationFacade } from "../../runtime/orchestration-facade.ts";
import { expectedMcpTools } from "../../runtime/__tests__/host-harness.testkit.ts";
import { MCP_PATH, McpSessionRegistry } from "../mcp-session-registry.ts";
import { createOrchestrationHandler } from "../orchestration-handlers.ts";
import { createMcpServer } from "../orchestration-mcp-server.ts";
import { assertOrchestrationToolSchemas, boardTools, orchestrationTools, rootTools } from "../orchestration-tools.ts";

it("keeps the eager tool definitions ordered with concise descriptions and a fixed prefix", () => {
  assertOrchestrationToolSchemas();
  expect(orchestrationTools.map(t => t.name)).toEqual(expectedMcpTools.parent);
  expect(rootTools.map(t => t.name)).toEqual(expectedMcpTools.root);
  expect(boardTools.map(t => t.name)).toEqual(expectedMcpTools.board);
  for (const tool of [...orchestrationTools, ...rootTools, ...boardTools]) expect(tool.description.length).toBeLessThan(100);
  const registry = new McpSessionRegistry();
  const { mount } = registry.issue("parent", "test");
  expect(mount.staticInstructions).toContain("agent_interrupt");
  expect(mount.staticInstructions).toContain("agent_record_disposition");
  expect(mount.staticInstructions).not.toContain("handoff_read");
  expect(mount.staticInstructions).not.toContain("handoff_transfer");
  expect(mount.staticInstructions).not.toContain("deliverableRef");
  expect(orchestrationTools.find(tool => tool.name === "agent_spawn")?.inputSchema).toMatchObject({
    properties: { prompt: { type: "string" } }, required: ["prompt"],
  });
  expect(orchestrationTools.find(tool => tool.name === "agent_follow_up")?.inputSchema).toMatchObject({
    properties: { expectedRunId: { type: "string" }, selection: { type: "object" } },
    required: ["childThreadId", "commandId", "prompt"],
  });
  expect(orchestrationTools.find(tool => tool.name === "agent_interrupt")?.inputSchema).toMatchObject({
    properties: { handle: { type: "string" }, expectedRunId: { type: "string" }, requestKey: { type: "string" } },
    required: ["handle", "expectedRunId"],
  });
  expect(orchestrationTools.find(tool => tool.name === "agent_record_disposition")?.inputSchema).toMatchObject({
    properties: { handle: { type: "string" }, disposition: { type: "string" }, note: { type: "string" } },
    required: ["handle", "disposition"],
  });
  expect(mount.staticInstructions).toContain("agent_ps({requestKey})");
  expect(orchestrationTools.find(tool => tool.name === "agent_ps")?.inputSchema).toMatchObject({
    properties: { requestKey: { type: "string" } }, required: [],
  });
  expect(mount.staticInstructions).not.toContain("transferTargets");
  expect(mount.instructionFingerprint).toBe("45fdc27f6f10f341d9ecc4d5f78cdfc8376af4001b5a904d3a463b433a0fef36");

  const { mount: rootMount } = registry.issue("root-main", "test", undefined, "root");
  expect(rootMount.tools).toEqual(expectedMcpTools.root);
  expect(rootMount.staticInstructions).not.toContain("handoff_read");
  expect(rootMount.staticInstructions).not.toContain("handoff_transfer");
  expect(rootMount.staticInstructions).not.toContain("agent_spawn");
  expect(rootMount.staticInstructions).not.toContain("transferTargets");
  expect(rootMount.instructionFingerprint).toBe("b08fe4d922c55a40cb278c082170fa1da3c131f71504346327b6749c9854283f");

  const { mount: boardMount } = registry.issue("managed-child", "test", undefined, "board");
  expect(boardMount.tools).toEqual(expectedMcpTools.board);
  expect(boardMount.staticInstructions).not.toContain("handoff_read");
  expect(boardMount.staticInstructions).not.toContain("handoff_transfer");
  expect(boardMount.staticInstructions).not.toContain("agent_spawn");
  expect(mount.tools).toEqual(expectedMcpTools.parent);
  for (const role of [mount, rootMount, boardMount]) {
    for (const name of ["board_read", "board_write", "agent_read_thread"]) {
      expect(role.staticInstructions).toContain(name);
    }
    for (const name of expectedMcpTools.parent.filter(tool => !role.tools.includes(tool))) {
      expect(role.staticInstructions).not.toContain(name);
    }
  }
  for (const name of ["agent_spawn", "agent_targets", "agent_presets", "agent_read_result", "agent_follow_up", "agent_kill"]) {
    expect(mount.staticInstructions).toContain(name);
  }
  expect(boardMount.instructionFingerprint).toBe("000064a9a45670acd1d16550353a8485d64a85832d3f47900fbb181e2ab5e87c");
});

const rpcScenario = (scenario: "authentication" | "isolation" | "CAS") => Effect.scoped(Effect.gen(function* () {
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
  const target = { instanceId: "test", model: "m", options: [{ id: "effort", value: "high" }] };
  const context: FirstExecutionContext = { ...binding, checkout: null, selection: target,
    policy: { cwd, interactionMode: "default", runtimeMode: "read-only" } };
  const sessions = new McpSessionRegistry();
  const cleaned: string[] = [];
  let reachable = true;
  let enforced = true;
  const snapshot: ServerProvider = {
    instanceId: "test", driver: "codex", enabled: true, installed: true, version: null, status: "ready",
    checkedAt: at, auth: { status: "authenticated" }, skills: [], slashCommands: [],
    models: [{ slug: "m", name: "Model", isDefault: true, isCustom: false, capabilities: {
      optionDescriptors: [{ id: "effort", label: "Effort", type: "select", options: [{ id: "high", label: "High" }] }],
    } }, ...Array.from({ length: 21 }, (_, i) => ({
      slug: "extra-" + i, name: "Extra", isCustom: false, capabilities: null,
    }))],
  };
  const entered = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  let blockModel = false;
  const evaluated: string[] = [];
  let listSnapshotCalls = 0;
  const scannedSkillCwds: string[] = [];
  const providers = {
    listSnapshots: Effect.sync(() => {
      listSnapshotCalls++;
      return [snapshot, { ...snapshot, instanceId: "off", enabled: false, status: "disabled" as const },
        { ...snapshot, instanceId: "missing", installed: false, enabled: false, unavailableReason: "missing binary" }];
    }),
    resolveAdapter: (id: string) => id !== "test" && id !== "replacement" ? Effect.fail(new RunExecutorError({ code: "Runtime:ProviderNotFound", message: id }))
      : Effect.succeed({ instanceId: id, driverKind: "codex" as const, openSession: () => Effect.die("unexpected open"),
        getCapabilities: () => Effect.succeed({
          supportsResume: true, supportsInterrupt: true, supportsSteer: false, supportsRollback: false,
          supportsFork: false, supportsModelSelection: false, supportsUnload: false, supportsEventSubscription: true,
          supportedRuntimeModes: ["read-only" as const], supportsMcpConfig: true, mcpToolsReachable: reachable, canEnforceReadOnly: enforced,
        }) }),
    resolveModel: async (selection: ModelSelection = target) => {
      if (blockModel) {
        evaluated.push(selection.model);
        if (selection.model === "extra-0" && await Effect.runPromise(Deferred.succeed(entered, undefined))) {
          await Effect.runPromise(Deferred.await(release));
        }
      }
      return { selection: selection.model === "extra-0" ? selection : target, supportedRuntimeModes: ["read-only" as const] };
    },
  };
  const kernel = createDelegationKernel(store, () => at, async row => { cleaned.push(row.id); }, () => {}, {
    targetResolution: {
      providers,
      scanSkills: async (_instanceId, skillCwd) => {
        scannedSkillCwds.push(skillCwd);
        return [];
      },
    },
  });
  const slots = createWorkspaceStore(db);
  const workspace = createWorkspace(slots, undefined, cwd);
  let creations = 0;
  let pending: PendingRequest[] = [];
  const responses: unknown[] = [];
  const readStore = createThreadReadStore(db);
  const facade = createOrchestrationFacade({
    store, readStore,
    decisions: {
      listPendingRequests: () => pending,
      respondToRuntimeRequest: async (threadId, requestId, body) => {
        responses.push({ threadId, requestId, body });
        pending = pending.filter(request => request.id !== requestId);
      },
    },
    isolate: (projectId, root) => {
      creations++;
      return workspace.isolateDelegation(projectId, root);
    },
    kernel, now: () => at, readBody: async row => "report:" + row.boundRunId, providers,
    segment: async ({ threadId }) => ({ threadId, offset: 0, limit: 10, totalRuns: 1, nextOffset: null, runs: [] }),
  });
  const call = createOrchestrationHandler({ sessions, store, facade, board: createBoardStore(db), now: () => at });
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
    return () => exec.recordFact({ runId, attemptId, at,
      fact: { kind: "terminal", turnId: "turn", outcome: "completed", startedAt: at, observedAt: at, endedAt: at } });
  }
  function launch(threadId: string) {
    createSendCommandStore(db).acceptLaunch({ at, payloadFingerprint: threadId, checkedBinding, firstContext: context,
      command: { scope: "local", collaborationEnabled: true, threadId, commandId: threadId, binding, prompt: "review" } });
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
  if (scenario === "authentication") {
    const opening = sessions.issue("parent", "test");
    expect((yield* Effect.promise(() => post(opening.mount.bearerToken, "tools/list"))).status).toBe(200);
    expect(yield* tool(opening.mount.bearerToken, "agent_ps")).toEqual({ code: "caller_not_authorized" });
    expect(yield* tool(opening.mount.bearerToken, "board_read")).toEqual({ code: "caller_not_authorized" });
    opening.revoke();
    expect(a.token).not.toBe(b.token);
    expect((yield* Effect.promise(() => post("bad", "initialize"))).status).toBe(401);
    expect(yield* Effect.promise(async () => (await post(a.token, "initialize")).json())).toMatchObject({ id: 1, result: { capabilities: { tools: {} } } });
    expect((yield* Effect.promise(() => post(a.token, "notifications/initialized"))).status).toBe(202);
    expect(yield* Effect.promise(async () => (await post(a.token, "tools/list")).json())).toMatchObject({ result: { tools: orchestrationTools } });
    sessions.revoke(a.token);
    expect((yield* Effect.promise(() => post(a.token, "tools/list"))).status).toBe(401);
    expect((yield* Effect.promise(() => post(b.token, "tools/list"))).status).toBe(200);
    return;
  }
  const note = { requestKey: "same", kind: "note", title: "Private", markdown: "A only" };
  const anchor = (yield* tool(a.token, "board_read")).currentInput;
  if (scenario === "isolation") {
    const saved = yield* tool(a.token, "board_write", { ...note, sources: [anchor] });
    expect(saved).toMatchObject({ status: "written", revision: 1 });
    expect(yield* tool(b.token, "board_read", { blockId: saved.blockId })).toEqual({ code: "not_found" });
    expect(yield* tool(b.token, "board_read", { threadId: "parent" })).toEqual({ code: "invalid_arguments" });
    expect(yield* tool(b.token, "board_write", { ...note, sources: [anchor] })).toEqual({ code: "caller_not_authorized" });
    expect(yield* tool(b.token, "board_read")).toMatchObject({ cursor: 0, blocks: [] });
    const lookup = { requestKey: "review-A" };
    const child = yield* tool(a.token, "agent_spawn", { ...lookup, prompt: "review" });
    expect(child.status).toBe("queued");
    expect(yield* tool(b.token, "agent_ps", lookup)).toEqual([]);
    expect(yield* tool(b.token, "agent_kill", { handle: child.handle })).toEqual({ code: "not_found" });
    const separate = yield* tool(b.token, "agent_spawn", { ...lookup, prompt: "other parent" });
    expect(separate.delegationId).not.toBe(child.delegationId);
    for (const [token, row] of [[a.token, child], [b.token, separate]]) {
      expect(yield* tool(token, "agent_ps", lookup)).toMatchObject([{ delegationId: row.delegationId }]);
    }
    return;
  }
  const targets = yield* tool(a.token, "agent_targets");
  expect(targets).toMatchObject([
    { instanceId: "test", available: true, canEnforceReadOnly: true, supportedRuntimeModes: ["read-only"],
      modelCount: 22, nextOffset: 3 },
    { instanceId: "off", available: false, unavailableReason: "disabled" },
    { instanceId: "missing", available: false, unavailableReason: "missing binary" },
  ]);
  expect(targets[0]).not.toHaveProperty("auth");
  expect(targets[0].models).toHaveLength(3);
  expect(targets[0].models[0]).toEqual({ slug: "m", isDefault: true });
  const query = (args: object) => tool(a.token, "agent_targets", args);
  const [page] = yield* query({ instanceId: "test" });
  expect(page.models).toHaveLength(20);
  expect(page.nextOffset).toBe(20);
  const [last] = yield* query({ instanceId: "test", offset: page.nextOffset });
  expect(last.models.map((m: { slug: string }) => m.slug)).toEqual(["extra-19", "extra-20"]);
  expect(last).not.toHaveProperty("nextOffset");
  expect(yield* query({ instanceId: "test", model: "m" })).toMatchObject([{
    models: [{ slug: "m", isDefault: true, options: [{ id: "effort", options: [{ id: "high" }] }] }],
  }]);
  expect(yield* query({ model: "m" })).toMatchObject({ code: "invalid_arguments", field: "instanceId" });
  expect(yield* query({ instanceId: "test", offset: -1 })).toMatchObject({ code: "invalid_arguments", field: "offset" });
  expect(yield* tool(a.token, "agent_spawn", { instance: "test", model: "m", prompt: "review" }))
    .toMatchObject({ code: "invalid_arguments", field: "instance", hint: expect.stringContaining('"target"') });
  expect(yield* tool(a.token, "agent_read_result", { delegationId: "wrong" }))
    .toMatchObject({ code: "invalid_arguments", hint: expect.stringContaining('"handle"') });
  const spawn = (args = {}) => tool(a.token, "agent_spawn", { target, prompt: "review", ...args });
  const expectRejected = (args: object, code: string, item: string, repairAction: string, sourceCode = code) => Effect.promise(async () => {
    const response = await post(a.token, "tools/call", { name: "agent_spawn", arguments: { target, prompt: "review", ...args } });
    const { result } = await response.json() as { result: { isError: boolean; content: { type: string; text: string }[] } };
    expect(result.isError).toBe(true);
    expect(result.content.map(part => part.type)).toEqual(["text", "text"]);
    const detail = JSON.parse(result.content[1]!.text);
    expect(JSON.parse(result.content[0]!.text)).toEqual({ code });
    expect(detail).toMatchObject({
      code,
      hint: expect.stringContaining(`[item=${item}, cwd=${cwd}; repair: ${repairAction}]`),
      diagnostics: { cwd, issues: [{ code, sourceCode, item, cwd, repairAction }] },
    });
  });
  const policyRepair = "Adjust runtimeMode, interactionMode, or options to comply with driver capabilities and ceiling 'read-only'";
  yield* expectRejected({ target: { ...target, instanceId: "missing" } }, "driver_not_registered", "missing",
    "Select an active registered provider instance instead of 'missing'");
  yield* expectRejected({ target: { ...target, model: "other" } }, "model_unavailable", "other",
    "Select an available model without silent fallback");
  yield* expectRejected({ runtimeMode: "auto" }, "scope_not_enforceable", "auto", "Choose a runtimeMode within 'read-only'");
  yield* expectRejected({ interactionMode: "plan" }, "scope_not_enforceable", "plan", policyRepair);
  yield* expectRejected({ target: { ...target, options: [{ id: "effort", value: "low" }] } },
    "model_unavailable", "effort", "Use a supported option value for 'effort' on model 'm'", "option_unavailable");
  reachable = false;
  yield* expectRejected({}, "mcp_unavailable", "test", "Enable MCP delegation support on 'test' before spawning subagents");
  reachable = true;
  enforced = false;
  yield* expectRejected({}, "scope_not_enforceable", "default", policyRepair);
  enforced = true;
  for (const ref of ["missing", "outside"]) {
    yield* expectRejected({ refs: [ref] }, "artifact_unreadable", ref,
      `Ensure '${ref}' exists and is readable inside '${cwd}', or remove the stale reference`, "ref_unreadable");
  }
  expect(yield* spawn({ parentThreadId: "other" })).toMatchObject({ code: "invalid_arguments", field: "parentThreadId" });
  expect(yield* spawn({ writeScope: "read-only" })).toMatchObject({ code: "invalid_arguments", field: "writeScope" });
  const lookup = { requestKey: "review-A" };
  expect(yield* tool(a.token, "agent_ps", { requestKey: "" })).toMatchObject({ code: "invalid_arguments", field: "requestKey" });
  expect(yield* tool(b.token, "agent_ps", { ...lookup, parentThreadId: "parent" }))
    .toMatchObject({ code: "invalid_arguments", field: "parentThreadId" });
  const spawnRequest = { ...lookup, target: undefined, role: "auditor", title: "Review notes", refs: ["notes"] };
  const [child, duplicate] = yield* Effect.all([spawn(spawnRequest), spawn(spawnRequest)], { concurrency: 2 });
  expect(duplicate.delegationId).toBe(child.delegationId);
  expect(child).toMatchObject({ status: "queued", requestedTarget: target });
  const handle = { handle: child.handle };
  expect(child.readResult).toEqual({ name: "agent_read_result", arguments: handle });
  expect(yield* tool(b.token, "agent_kill", handle)).toEqual({ code: "not_found" });
  expect(yield* tool(a.token, "agent_read_result", handle)).toMatchObject({ resultReady: false });
  const claim = exec.claimNext(at)!;
  expect(yield* tool(b.token, "agent_read_thread", { threadId: claim.threadId })).toEqual({ code: "not_found" });
  expect(yield* tool(b.token, "agent_follow_up", { childThreadId: claim.threadId, commandId: "other", prompt: "x" })).toEqual({ code: "not_found" });
  expect(claim.prompt).toContain("notes");
  expect(exec.claimNext(at)).toBeFalsy();
  expect(yield* tool(a.token, "agent_ps", lookup)).toMatchObject([{
    delegationId: child.delegationId, boundRunId: claim.runId,
  }]);
  const finish = start(claim);
  const attemptId = "attempt-" + claim.runId;
  const shared = { attemptId, providerSessionId: "session-" + claim.threadId, providerTurnId: "turn", status: "pending" as const };
  pending = [
    { ...shared, id: "question", kind: "user_input", questions: [{ id: "color", prompt: "Color?" }] },
    { ...shared, id: "permission", kind: "approval", prompt: "Run?", allowedDecisions: ["accept", "decline"] },
    { ...shared, id: "secret", kind: "user_input", questions: [{ id: "pass", prompt: "Sensitive", isSecret: true }] },
  ];
  exec.setAwaitingRequest!({ runId: claim.runId, at, awaiting: true, answerable: true });
  const waiting = yield* tool(a.token, "agent_ps", handle);
  expect(waiting[0]).toMatchObject({ status: "blocked", resultReady: false, pendingRequests: [
    { requestId: "question", questions: [{ id: "color", prompt: "Color?" }] },
    { requestId: "permission", requiresUser: true }, { requestId: "secret", requiresUser: true },
  ] });
  expect(waiting[0].pendingRequests[2]).not.toHaveProperty("questions");
  const answer = { ...handle, boundRunId: claim.runId, attemptId, requestId: "question", answers: [{ id: "color", values: ["blue"] }] };
  expect(yield* tool(b.token, "agent_answer", answer)).toEqual({ code: "not_found" });
  for (const requestId of ["permission", "secret"]) {
    expect(yield* tool(a.token, "agent_answer", { ...answer, requestId })).toEqual({ code: "caller_not_authorized" });
  }
  expect(yield* tool(a.token, "agent_answer", { ...answer, attemptId: "stale" })).toEqual({ code: "Runtime:RequestExpired" });
  expect(yield* tool(a.token, "agent_answer", answer)).toEqual({ status: "resolved" });
  expect(yield* tool(a.token, "agent_answer", answer)).toEqual({ code: "Runtime:RequestExpired" });
  expect(responses).toEqual([{ threadId: claim.threadId, requestId: "question",
    body: { kind: "user_input", attemptId, answers: { color: ["blue"] } } }]);
  exec.setAwaitingRequest!({ runId: claim.runId, at, awaiting: false });
  pending = [];
  expect(yield* tool(credential(claim.threadId), "agent_spawn", { target, prompt: "nested" })).toEqual({ code: "slot_or_depth_limit" });
  finish();
  a.finish();
  expect(yield* tool(a.token, "board_read")).toEqual({ code: "caller_not_authorized" });
  expect(yield* tool(a.token, "agent_ps", { parentRunId: "spoof" })).toEqual({ code: "caller_not_authorized" });
  const replacement = { ...context, selection: { ...target, instanceId: "replacement" } };
  start(exec.finishPreflight(exec.nextInput()!, { firstContext: replacement, binding: checkedBinding }, at)!, "replacement");
  expect(yield* tool(a.token, "agent_read_result", handle)).toEqual({ code: "caller_not_authorized" });
  a.token = credential("parent", "replacement");
  const notification = (yield* tool(a.token, "board_read")).currentInput;
  const decision = { ...note, kind: "decision", requestKey: "decision", sources: [anchor] };
  expect(yield* tool(a.token, "board_write", { ...decision, sources: [notification] })).toEqual({ code: "invalid_arguments" });
  expect(yield* tool(a.token, "board_write", { ...decision, kind: "note" })).toMatchObject({ status: "written", revision: 1 });
  const list = yield* tool(a.token, "agent_ps");
  expect(list[0]).not.toHaveProperty("requestKey");
  const writes = () => db.$client.prepare("SELECT total_changes() AS writes").get();
  const before = writes();
  expect(yield* tool(a.token, "agent_ps", lookup)).toEqual([{ ...list[0], ...lookup }]);
  expect(yield* tool(a.token, "agent_ps", { ...lookup, includeTerminal: false })).toEqual([]);
  expect(yield* tool(a.token, "agent_ps", { ...lookup, handle: "other" })).toEqual([]);
  expect(yield* tool(a.token, "agent_ps", { requestKey: "review-a" })).toEqual([]);
  expect(yield* tool(b.token, "agent_ps", lookup)).toEqual([]);
  expect(writes()).toEqual(before);
  expect(list[0]).toMatchObject({ ...handle, role: "auditor", title: "Review notes", status: "completed", resultReady: true });
  expect(list[0]).not.toHaveProperty("body");
  expect(list[0]).toMatchObject({ delegationId: child.delegationId, boundRunId: claim.runId,
    consumptionState: "awaiting_read", errorCode: null, runtimeMode: "read-only", elapsedMs: 0 });
  for (const key of [handle, { delegationId: child.delegationId }, { boundRunId: claim.runId }]) {
    expect(yield* tool(a.token, "agent_ps", key)).toEqual(list);
    expect(yield* tool(a.token, "agent_ps", { ...key, includeTerminal: false })).toEqual([]);
    expect(yield* tool(b.token, "agent_ps", key)).toEqual([]);
  }
  expect(yield* tool(a.token, "agent_ps", { ...handle, boundRunId: "other" })).toEqual([]);
  expect(yield* tool(a.token, "agent_read_thread", { threadId: claim.threadId })).toMatchObject({ threadId: claim.threadId });
  expect(yield* tool(a.token, "agent_read_result", { ...handle, boundRunId: "wrong" })).toEqual({ code: "not_found" });
  expect(yield* tool(a.token, "agent_read_result", handle)).toMatchObject({
    body: "report:" + claim.runId, refs: [{ boundRunId: claim.runId }],
  });
  expect(yield* tool(a.token, "agent_kill", handle)).toMatchObject({ status: "completed" });
  const slow = { requestKey: "slow" };
  const next = yield* spawn({ ...slow, target: { instanceId: "test", model: "extra-0" } });
  expect(next.status).toBe("queued");
  const slowToken = credential("parent", "replacement");
  const baseline = writes();
  const snapshotReads = vi.spyOn(readStore, "snapshot");
  const parentLists = vi.spyOn(kernel, "listByParent");
  const missToken = credential("parent", "replacement");
  const missing = call(missToken, "agent_ps", { requestKey: "unknown" });
  sessions.revoke(missToken);
  yield* Effect.promise(() => expect(missing).rejects.toMatchObject({ code: "caller_not_authorized" }));
  blockModel = true;
  const blocked = yield* Effect.forkChild(tool(slowToken, "agent_ps", slow));
  try {
    yield* Deferred.await(entered).pipe(Effect.timeout("2 seconds"));
    expect(yield* tool(a.token, "agent_ps", { requestKey: "unknown" })).toEqual([]);
    expect(yield* tool(a.token, "agent_ps", { ...slow, handle: child.handle })).toEqual([]);
    expect(yield* tool(a.token, "agent_ps", { ...lookup, includeTerminal: false })).toEqual([]);
    expect(yield* tool(b.token, "agent_ps", slow)).toEqual([]);
    expect(evaluated).toEqual(["extra-0"]);
    expect(yield* tool(a.token, "agent_ps", lookup)).toMatchObject([{
      delegationId: child.delegationId, consumptionState: "processing", reuse: { canFollowUp: true },
    }]);
    expect(evaluated).toEqual(["extra-0", "m"]);
    sessions.revoke(slowToken);
  } finally {
    blockModel = false;
    yield* Deferred.succeed(release, undefined);
  }
  expect(yield* Fiber.join(blocked)).toEqual({ code: "caller_not_authorized" });
  expect(writes()).toEqual(baseline);
  expect(snapshotReads).not.toHaveBeenCalled();
  expect(parentLists).not.toHaveBeenCalled();
  snapshotReads.mockRestore();
  parentLists.mockRestore();
  expect(yield* tool(a.token, "agent_kill", { handle: next.handle })).toMatchObject({ status: "cancelled" });
  expect(cleaned).toEqual([next.delegationId]);
  expect(yield* spawn({ isolation: "worktree" })).toEqual({ code: "scope_not_enforceable" });
  const root = join(cwd, "repo");
  mkdirSync(root);
  const run = (...args: string[]) => Effect.promise(() => git(["-C", root, ...args]));
  yield* run("init", "-q");
  writeFileSync(join(root, "same"), "baseline");
  yield* run("add", "same");
  yield* run("-c", "user.name=Local", "-c", "user.email=local@example.invalid", "-c", "commit.gpgSign=false", "commit", "-qm", "base");
  writeFileSync(join(root, "same"), "parent only");
  const project = yield* Effect.promise(() => workspace.registerProject({ name: "Local", workspaceRoot: root }));
  const projectBinding = { projectId: project.id, worktreeId: null };
  const checked = slots.resolveBinding(projectBinding);
  const checkout = yield* Effect.promise(() => workspace.prepare(checked, "read-only"));
  createSendCommandStore(db).acceptLaunch({ at, payloadFingerprint: "git", checkedBinding: checked,
    firstContext: { ...projectBinding, checkout, selection: target, policy: { ...context.policy, cwd: root } },
    command: { scope: "local", collaborationEnabled: true, threadId: "git", commandId: "git", binding: projectBinding, prompt: "review" } });
  start(exec.claimNext(at)!);
  const gitToken = credential("git");
  const request = { prompt: "inspect", isolation: "worktree", requestKey: "once" };
  const [first, replay] = yield* Effect.all([tool(gitToken, "agent_spawn", request), tool(gitToken, "agent_spawn", request)], { concurrency: 2 });
  expect(replay).toEqual(first);
  expect(creations).toBe(1);
  const isolated = exec.claimNext(at)!;
  expect(isolated.threadId).toBe(first.childThreadId);
  const childRoot = isolated.firstContext.policy.cwd;
  expect(slots.readBinding(first.childThreadId).slot?.checkoutPath).toBe(childRoot);
  expect(isolated.firstContext.checkout?.head).toBe(checkout?.head);
  expect(readFileSync(join(childRoot, "same"), "utf8")).toBe("baseline");
  expect(readFileSync(join(root, "same"), "utf8")).toBe("parent only");
  expect(yield* tool(gitToken, "agent_spawn", { ...request, isolation: "shared" })).toEqual({ code: "request_key_conflict" });
  expect(yield* tool(gitToken, "agent_ps", { requestKey: "once" })).toMatchObject([{
    delegationId: first.delegationId, childThreadId: first.childThreadId, checkout: { root: childRoot, head: checkout?.head },
  }]);
  expect(creations).toBe(1);
  // Orthogonal 2-stage resolution: worktree spawn with missing Skill runs Stage 1 listSnapshots ONCE and Stage 2 scans the new worktree.
  const snapshotsBeforeRollback = listSnapshotCalls;
  const worktreesBeforeRollback = yield* run("worktree", "list", "--porcelain");
  const missingSkillResult = yield* tool(gitToken, "agent_spawn", {
    prompt: "inspect $missing-worktree-skill",
    isolation: "worktree",
    requestKey: "missing-skill-rollback",
  });
  expect(missingSkillResult).toMatchObject({ code: "skill_missing" });
  expect(listSnapshotCalls - snapshotsBeforeRollback).toBe(1);
  expect(scannedSkillCwds.at(-1)).toBeDefined();
  expect(scannedSkillCwds.at(-1)).not.toBe(root);
  expect(yield* run("worktree", "list", "--porcelain")).toBe(worktreesBeforeRollback);
  expect(yield* tool(gitToken, "board_write", { action: "invalid" })).toEqual({ code: "invalid_arguments" });
}));

it.live("authenticates loopback sessions and revokes only the specified token", () => {
  expect.hasAssertions();
  return rpcScenario("authentication");
});
it.live("isolates board sources, handles and identical request keys by consumer", () => {
  expect.hasAssertions();
  return rpcScenario("isolation");
});
it.live("binds concurrent same-key RPCs to one run through SQLite CAS", () => {
  expect.hasAssertions();
  return rpcScenario("CAS");
});
