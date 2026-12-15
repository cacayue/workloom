import { describe, expect, it } from "vitest";
import { DelegationScopeError, resolveDelegationPolicy } from "../policy-resolver.ts";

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
});
