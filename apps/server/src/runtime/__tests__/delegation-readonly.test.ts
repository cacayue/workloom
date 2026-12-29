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

  it.each([
    { id: "session_mode", value: "bypassPermissions", modeOptionIds: undefined },
    { id: "custom_mode_flag", value: "write", modeOptionIds: ["custom_mode_flag"] },
  ])("rejects $id only when selected", ({ id, value, modeOptionIds }) => {
    const base = {
      parentRuntimeMode: "full-access", requestedMode: "read-only",
      capabilities: { supportedRuntimeModes: ["read-only"], canEnforceReadOnly: true },
      ...(modeOptionIds && { modeOptionIds }), cwd: "/tmp/repo",
    } as const;
    expect(() => resolveDelegationPolicy({ ...base, selectedOptions: [{ id, value }] })).toThrowError(DelegationScopeError);
    expect(resolveDelegationPolicy(base).runtimeMode).toBe("read-only");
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

  const ceiling = {
    parentRuntimeMode: "read-only", requestedMode: "auto", cwd: "/tmp/repo",
    capabilities: { supportedRuntimeModes: ["read-only", "auto", "full-access"], canEnforceReadOnly: true },
  } as const;
  const defaultOnly = { ...input, capabilities: { ...input.capabilities, supportedInteractionModes: ["default"] } } as const;
  it.each([
    ["parent ceiling", ceiling, { ...ceiling, parentRuntimeMode: "auto" }, "auto"],
    ["escalation", { ...input, requestedMode: "full-access" }, { ...input, requestedMode: "full-access", parentRuntimeMode: "full-access" }, "full-access"],
    ["unsupported auto", { ...input, requestedMode: "auto" }, { ...input, requestedMode: "approval-required" }, "approval-required"],
    ["unsupported read-only", { ...input, requestedMode: "read-only" }, { ...input, requestedMode: "approval-required" }, "approval-required"],
    ["unsupported plan", defaultOnly, { ...defaultOnly, parentInteractionMode: "default" }, "approval-required"],
    ["empty intersection", { ...input, parentRuntimeMode: "read-only" }, input, "approval-required"],
  ] as const)("rejects %s until the conflicting field changes", (_, request, repaired, mode) => {
    expect(() => resolveDelegationPolicy(request)).toThrowError(DelegationScopeError);
    expect(resolveDelegationPolicy(repaired)).toMatchObject({ runtimeMode: mode, interactionMode: "parentInteractionMode" in repaired ? repaired.parentInteractionMode : "default" });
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
