import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { McpSessionRegistry } from "../../mcp/mcp-session-registry.ts";
import { createOrchestrationHandler } from "../../mcp/orchestration-handlers.ts";
import { createOrchestrationFacade } from "../orchestration-facade.ts";
import { DelegationScopeError, resolveDelegationPolicy } from "../policy-resolver.ts";
import { createTargetResolver } from "../target-resolution.ts";

describe("F1-A two-step read-only policy resolver", () => {
  it("narrows parent full-access to read-only when driver proves enforcement", () => {
    const policy = resolveDelegationPolicy({
      parentRuntimeMode: "full-access", requestedMode: "read-only",
      capabilities: { supportedRuntimeModes: ["read-only", "full-access"], canEnforceReadOnly: true },
      cwd: "/tmp/repo",
    });
    expect(policy).toEqual({
      cwd: "/tmp/repo",
      runtimeMode: "read-only",
      interactionMode: "default",
      maxRuntimeMode: "read-only",
    });
  });

  it("refuses any requested mode broader than read-only", () => {
    expect(() =>
      resolveDelegationPolicy({
        parentRuntimeMode: "read-only",
        requestedMode: "auto",
        capabilities: { supportedRuntimeModes: ["read-only", "auto", "full-access"], canEnforceReadOnly: true },
        cwd: "/tmp/repo",
      }),
    ).toThrowError(DelegationScopeError);
  });

  it("refuses when driver does not prove canEnforceReadOnly", () => {
    try {
      resolveDelegationPolicy({
        parentRuntimeMode: "full-access", requestedMode: "read-only",
        capabilities: { supportedRuntimeModes: ["read-only", "approval-required"] },
        cwd: "/tmp/repo",
      });
      expect.fail("expected scope_not_enforceable");
    } catch (error) {
      expect(error).toBeInstanceOf(DelegationScopeError);
      expect((error as DelegationScopeError).code).toBe("scope_not_enforceable");
    }
  });

  it("refuses provider-private session mode options that could bypass read-only", () => {
    expect(() =>
      resolveDelegationPolicy({
        parentRuntimeMode: "full-access", requestedMode: "read-only",
        capabilities: { supportedRuntimeModes: ["read-only"], canEnforceReadOnly: true },
        selectedOptions: [{ id: "session_mode", value: "bypassPermissions" }],
        cwd: "/tmp/repo",
      }),
    ).toThrowError(DelegationScopeError);

    expect(() =>
      resolveDelegationPolicy({
        parentRuntimeMode: "full-access", requestedMode: "read-only",
        capabilities: { supportedRuntimeModes: ["read-only"], canEnforceReadOnly: true },
        selectedOptions: [{ id: "custom_mode_flag", value: "write" }],
        modeOptionIds: ["custom_mode_flag"],
        cwd: "/tmp/repo",
      }),
    ).toThrowError(DelegationScopeError);
  });
});


describe("delegated runtime modes", () => {
  const input = {
    cwd: "/repo", parentRuntimeMode: "auto", parentInteractionMode: "plan",
    capabilities: { supportedInteractionModes: ["default", "plan"], supportedRuntimeModes: ["full-access", "approval-required"] },
  } as const;

  it("inherits the strongest supported mode within the ceiling without assuming a writable sandbox", () => {
    expect(resolveDelegationPolicy(input)).toMatchObject({
      runtimeMode: "approval-required", maxRuntimeMode: "approval-required", interactionMode: "plan",
    });
    expect(resolveDelegationPolicy({ ...input, parentRuntimeMode: "full-access" }).runtimeMode).toBe("full-access");
    expect(resolveDelegationPolicy({ ...input, requestedInteraction: "default" }).interactionMode).toBe("default");
  });

  it("rejects escalation, unsupported explicit modes, unsupported interactions and empty intersections", () => {
    for (const request of [
      { ...input, requestedMode: "full-access" },
      { ...input, requestedMode: "auto" },
      { ...input, requestedMode: "read-only" },
      { ...input, capabilities: { ...input.capabilities, supportedInteractionModes: ["default"] } },
      { ...input, parentRuntimeMode: "read-only" },
    ] as const) {
      expect(() => resolveDelegationPolicy(request)).toThrowError(DelegationScopeError);
    }
  });

  it("rejects an unreachable parent and an explicitly read-only Antigravity child before admission", async () => {
    const sessions = new McpSessionRegistry();
    sessions.endpointUrl = "http://127.0.0.1:4100/mcp/orchestration";
    const credential = sessions.issue("parent", "agy");
    credential.bind("session");
    const target = { instanceId: "agy", model: "model" };
    const unexpected = (): never => { throw new Error("unexpected delegation"); };
    let parentReachable = false;
    const clientBoundaryCaps = {
      supportsResume: true, supportsInterrupt: true, supportsSteer: false, supportsRollback: false,
      supportsFork: false, supportsModelSelection: false, supportsUnload: false, supportsEventSubscription: true,
      supportedRuntimeModes: ["read-only", "approval-required"] as const,
      supportsMcpConfig: true, canEnforceReadOnly: false,
    };
    const providers = {
      listSnapshots: Effect.succeed([]),
      resolveAdapter: (instanceId: string) => Effect.succeed({
        instanceId, driverKind: "antigravity" as const, openSession: unexpected,
        getCapabilities: () => Effect.succeed({ ...clientBoundaryCaps, mcpToolsReachable: parentReachable }),
      }),
      resolveModel: async () => ({ selection: target, supportedRuntimeModes: clientBoundaryCaps.supportedRuntimeModes }),
    };
    const resolver = createTargetResolver({ providers });
    const facade = createOrchestrationFacade({
      kernel: {
        admit: unexpected, getByHandle: unexpected, getByRequestKey: unexpected, ownsChild: unexpected, listByParent: unexpected,
        readDelegationResult: unexpected, cancel: unexpected, cancelForThread: unexpected, recover: unexpected,
        resolveExecutionSpec: (specInput, context = {}) => resolver.resolveExecutionSpec(specInput, { ...context, mode: "delegation", requireMcp: true }),
        verifyWorkspaceContext: (spec, targetCwd, context = {}) => resolver.verifyWorkspaceContext(spec, targetCwd, context),
      },
      providers,
      readBody: unexpected,
      now: unexpected,
    });
    const call = createOrchestrationHandler({
      sessions,
      board: { read: unexpected, view: unexpected, write: unexpected },
      now: unexpected,
      store: {
        rootCollaborationEnabled: () => true,
        activeCaller: () => ({ runId: "run", context: {
          projectId: null, worktreeId: null, checkout: null, selection: target,
          policy: { cwd: "/workspace", runtimeMode: "approval-required", interactionMode: "default" },
        } }),
      },
      facade,
    });
    const spawn = () => call(credential.mount.bearerToken, "agent_spawn", { target, prompt: "read", runtimeMode: "read-only" });
    await expect(spawn()).rejects.toThrow("mcp_unavailable");
    parentReachable = true;
    await expect(spawn()).rejects.toMatchObject({ code: "scope_not_enforceable" });
  });
});
