import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { assert, expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { Effect } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { ProbeStageError } from "@workloom/provider-core";
import { McpSessionRegistry } from "../../mcp/mcp-session-registry.ts";
import { createOrchestrationHandler, reachable } from "../../mcp/orchestration-handlers.ts";
import { orchestrationTools } from "../../mcp/orchestration-tools.ts";
import { capabilities as agy } from "../antigravity/driver.ts";
import { mcpServersFor, orchestrationPrompt } from "../antigravity/runtime.ts";
import { CODEX_CAPABILITIES, createCodexAdapter } from "../codex/codex-adapter.ts";
import type { AcquireClient } from "../codex/_internal/client-lease.ts";
import { defaultCodexSettings } from "../codex/_internal/settings.ts";
import { makeFakeCodexHarness, makeOpenInput, openReadySession, takeOutgoingRequest } from "../codex/__tests__/codex-adapter.testkit.ts";
import { capabilities as pi } from "../pi/driver.ts";
import { connect, type Rpc } from "../pi/rpc.ts";
import { startEvents } from "../pi/turn.ts";
import { mountExtension } from "../pi/orchestration-extension.ts";
import policy from "../pi/policy.ts";

function registry() {
  const sessions = new McpSessionRegistry();
  sessions.endpointUrl = "http://127.0.0.1:43210/mcp/orchestration";
  return sessions;
}

it("separates ACP HTTP support, model reachability and child enforcement", () => {
  for (const capabilities of [CODEX_CAPABILITIES, pi, agy]) {
    expect(reachable(capabilities)).toBe(true);
    expect(capabilities.canEnforceReadOnly).toBe(capabilities !== agy);
  }
  expect(reachable({ ...agy, mcpToolsReachable: false })).toBe(false);
  const { mount } = registry().issue("parent", "agy");
  expect(orchestrationPrompt("task")).toBe("task");
  expect(orchestrationPrompt("task", mount)).toBe(mount.staticInstructions + "\n\ntask");
  expect(orchestrationPrompt("task", { ...mount, staticInstructions: "" })).toBe("task");
  expect(mcpServersFor()).toEqual([]);
  expect(mcpServersFor(mount)).toEqual([{
    type: "http", name: mount.serverName, url: mount.endpointUrl,
    headers: [{ name: "Authorization", value: "Bearer " + mount.bearerToken }],
  }]);
});

it("rejects an unreachable parent and an explicitly read-only Antigravity child before admission", async () => {
  const sessions = registry();
  const credential = sessions.issue("parent", "agy");
  credential.bind("session");
  const target = { instanceId: "agy", model: "model" };
  const unexpected = (): never => { throw new Error("unexpected delegation"); };
  let parentReachable = false;
  const call = createOrchestrationHandler({
    sessions, board: { read: unexpected, view: unexpected, write: unexpected }, now: unexpected, readBody: unexpected,
    store: {
      rootCollaborationEnabled: () => true,
      activeCaller: () => ({ runId: "run", context: {
        projectId: null, worktreeId: null, checkout: null, selection: target,
        policy: { cwd: "/workspace", runtimeMode: "approval-required", interactionMode: "default" },
      } }),
    },
    kernel: {
      admit: unexpected, getByHandle: unexpected, getByRequestKey: unexpected, ownsChild: unexpected, listByParent: unexpected,
      readDelegationResult: unexpected, cancel: unexpected, cancelForThread: unexpected, recover: unexpected,
    },
    providers: {
      listSnapshots: Effect.succeed([]),
      resolveAdapter: instanceId => Effect.succeed({
        instanceId, driverKind: "antigravity", openSession: unexpected,
        getCapabilities: () => Effect.succeed({ ...agy, mcpToolsReachable: parentReachable }),
      }),
      resolveModel: async () => ({ selection: target, supportedRuntimeModes: agy.supportedRuntimeModes }),
    },
  });
  const spawn = () => call(credential.mount.bearerToken, "agent_spawn", { target, prompt: "read", runtimeMode: "read-only" });
  await expect(spawn()).rejects.toThrow("mcp_unavailable");
  parentReachable = true;
  await expect(spawn()).rejects.toMatchObject({ code: "scope_not_enforceable" });
});

it.effect("uses the shared lease only for unmounted Codex sessions", () => Effect.gen(function* () {
  const pooled = vi.fn<AcquireClient>(() => Effect.fail(new ProbeStageError("pool", "probe")));
  const dedicated = vi.fn<ChildProcessSpawner.ChildProcessSpawner["Service"]["spawn"]>(() => Effect.die("dedicated spawn"));
  const spawner = ChildProcessSpawner.make(dedicated);
  const adapter = createCodexAdapter({ instanceId: "codex", spawner, settings: defaultCodexSettings(), acquireClient: pooled });
  yield* Effect.flip(adapter.openSession(makeOpenInput()));
  expect(pooled).toHaveBeenCalledOnce();
  const { mount } = registry().issue("parent", "codex");
  const exit = yield* Effect.exit(adapter.openSession({ ...makeOpenInput(), orchestrationMcp: mount }));
  expect(exit._tag).toBe("Failure");
  expect(dedicated).toHaveBeenCalledOnce();
  expect(pooled).toHaveBeenCalledOnce();
}));

it.effect("isolates Codex credentials and injects the static prefix once per native thread", () => Effect.gen(function* () {
  const sessions = registry();
  const first = sessions.issue("parent", "codex");
  const harness = yield* makeFakeCodexHarness();
  const runtime = yield* openReadySession(harness, { ...makeOpenInput(), orchestrationMcp: first.mount });
  const command = harness.commands[0];
  assert(command?._tag === "StandardCommand");
  expect(command.args.join(" ")).toContain("mcp_servers.workloom_orchestration=");
  expect(command.args.join(" ")).toContain(first.mount.endpointUrl);
  expect(command.args.join(" ")).not.toContain(first.mount.bearerToken);
  expect(command.options.env?.WORKLOOM_MCP_TOKEN).toBe(first.mount.bearerToken);
  const providerThreadId = yield* runtime.ensureThread({ threadId: "parent" });
  expect((yield* takeOutgoingRequest(harness, "thread/start")).params).toMatchObject({
    developerInstructions: expect.stringContaining(first.mount.staticInstructions),
  });
  first.remember(providerThreadId);
  const resumed = sessions.issue("parent", "codex", providerThreadId);
  const second = yield* makeFakeCodexHarness();
  const next = yield* openReadySession(second, { ...makeOpenInput(), orchestrationMcp: resumed.mount });
  yield* next.resumeThread({ threadId: "parent", providerThreadId });
  expect((yield* takeOutgoingRequest(second, "thread/resume")).params).toMatchObject({
    developerInstructions: expect.not.stringContaining(first.mount.staticInstructions),
  });
  expect(resumed.mount.bearerToken).not.toBe(first.mount.bearerToken);
  const child = yield* makeFakeCodexHarness();
  const read = yield* openReadySession(child, makeOpenInput({ policy: { runtimeMode: "read-only" } }));
  const spawn = child.commands[0];
  assert(spawn?._tag === "StandardCommand");
  expect(spawn.args.join(" ")).not.toContain("mcp_servers");
  yield* read.ensureThread({ threadId: "child" });
  expect((yield* takeOutgoingRequest(child, "thread/start")).params).toMatchObject({ approvalPolicy: "never", sandbox: "read-only" });
}));

it("blocks missing and escaped Pi paths, writes and external tools without prompting", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-read-"));
  try {
    writeFileSync(join(cwd, "inside"), "ok");
    symlinkSync(import.meta.filename, join(cwd, "escape"));
    vi.stubEnv("WORKLOOM_PI_MODE", "read-only");
    vi.stubEnv("WORKLOOM_PI_TOOLS", "");
    type ToolCall = Parameters<Parameters<typeof policy>[0]["on"]>[1];
    let handler: ToolCall | undefined;
    policy({
      on(...args: ["session_start", unknown] | ["tool_call", ToolCall]) {
        if (args[0] === "tool_call") handler = args[1];
      },
    });
    assert(handler);
    const ui = { notify: () => {}, confirm: vi.fn<() => Promise<boolean>>() };
    const invoke = (toolName: string, path: string) => handler!({ toolName, toolCallId: "call", input: { path } }, { cwd, ui });
    expect(await invoke("read", "inside")).toBeUndefined();
    for (const path of ["escape", "missing", ".."]) expect(await invoke("read", path)).toMatchObject({ block: true });
    for (const tool of ["write", "edit", "bash", "external", "agent_spawn"])
      expect(await invoke(tool, "inside")).toMatchObject({ block: true });
    expect(ui.confirm).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
    rmSync(cwd, { recursive: true, force: true });
  }
});

it.live("passes only mounted guidance to the Pi system prompt", () => Effect.gen(function* () {
  const { mount } = registry().issue("parent", "pi");
  const spawn = vi.fn<ChildProcessSpawner.ChildProcessSpawner["Service"]["spawn"]>(() => Effect.die("stop at spawn"));
  const config = { binary: "pi", spawner: ChildProcessSpawner.make(spawn), root: "/", env: {} };
  for (const input of [mount, undefined]) {
    yield* Effect.exit(connect(config, "/", "read-only", undefined, input));
    const command = spawn.mock.calls.at(-1)?.[0];
    assert(command?._tag === "StandardCommand");
    const index = command.args.indexOf("--append-system-prompt");
    if (input) {
      expect(index).toBeGreaterThan(-1);
      expect(command.args[index + 1]).toBe(mount.staticInstructions);
    } else expect(index).toBe(-1);
  }
}));

it.live("registers all mounted Pi tools, authenticates calls and removes the private extension", () => Effect.gen(function* () {
  const { mount } = registry().issue("parent", "pi");
  const file = yield* Effect.scoped(Effect.gen(function* () {
    const path = yield* mountExtension(mount);
    expect(readFileSync(path, "utf8")).not.toContain(mount.bearerToken);
    yield* Effect.promise(async () => {
      const extension = await import(pathToFileURL(path).href);
      type Tool = { name: string; description: string; parameters: object; execute(id: string, args: object): Promise<unknown> };
      const registerTool = vi.fn<(tool: Tool) => void>();
      const post = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () =>
        Response.json({ result: { content: [{ type: "text", text: "[]" }] } }));
      try {
        vi.stubGlobal("fetch", post);
        vi.stubEnv("WORKLOOM_MCP_TOKEN", mount.bearerToken);
        extension.default({ registerTool, on: () => {} });
        expect(registerTool.mock.calls.map(([tool]) => ({ name: tool.name, description: tool.description, inputSchema: tool.parameters }))).toEqual(orchestrationTools);
        for (const [tool] of registerTool.mock.calls) {
          await tool.execute("call", {});
          expect(post).toHaveBeenLastCalledWith(mount.endpointUrl, expect.objectContaining({
            method: "POST", headers: expect.objectContaining({ Authorization: "Bearer " + mount.bearerToken }),
            body: JSON.stringify({ jsonrpc: "2.0", id: "call", method: "tools/call", params: { name: tool.name, arguments: {} } }),
          }));
        }
      } finally {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
      }
    });
    return path;
  }));
  expect(existsSync(file)).toBe(false);
}));

it("does not treat a Pi user or assistant XML echo as a native Skill receipt", async () => {
  const rpc: Rpc = {
    state: {}, event() {}, send() {}, call: async () => ({}),
    listen(handler) { this.event = handler; },
  };
  const terminal = new Promise(resolve => {
    startEvents(rpc, "session", {
      threadId: "thread", providerThreadId: "native", providerTurnId: "turn", runId: "run", attemptId: "attempt",
    }, {}, event => {
      if (event.type === "turn.terminal") resolve(event);
    }, () => {});
  });
  for (const role of ["user", "assistant"]) rpc.event({ type: "message_end", message: {
    role, content: '<skill name="audit-example" location="example">普通文本</skill>',
  } });
  rpc.event({ type: "agent_settled" });
  expect(await terminal).not.toHaveProperty("adoptedSkills");
});
