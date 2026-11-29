import { describe, expect, it } from "@effect/vitest";
import { buildRuntimeInfoBlock, normalizeToolCall, selectionReasoningEffort } from "@workloom/provider-core";
import { resolveExecutionPolicy } from "../policy-resolver.ts";
import { RuntimeError } from "../runtime-errors.ts";

describe("PolicyResolver, RuntimeInfo, and ToolNormalizer", () => {
  const codexModes = ["read-only", "approval-required", "auto", "full-access"] as const;

  it("defaults omitted requestedMode to read-only and rejects unsupported provider modes", () => {
    const resolved = resolveExecutionPolicy({
      supportedModes: codexModes,
      slotReadonly: false,
      cwd: "/repo/work",
    });
    expect(resolved).toStrictEqual({
      cwd: "/repo/work",
      runtimeMode: "read-only",
      interactionMode: "default",
    });

    expect(() =>
      resolveExecutionPolicy({
        requestedMode: "auto-accept-edits",
        supportedModes: codexModes,
        slotReadonly: false,
        cwd: "/repo/work",
      }),
    ).toThrow(RuntimeError);
  });

  it("enforces read-only ceiling on readonly worktree slots and respects hostCeiling", () => {
    const readonlyAllowed = resolveExecutionPolicy({
      requestedMode: "read-only",
      supportedModes: codexModes,
      slotReadonly: true,
      cwd: "/repo/ro",
    });
    expect(readonlyAllowed).toStrictEqual({
      cwd: "/repo/ro",
      runtimeMode: "read-only",
      interactionMode: "default",
      maxRuntimeMode: "read-only",
    });

    expect(() =>
      resolveExecutionPolicy({
        requestedMode: "auto",
        supportedModes: codexModes,
        slotReadonly: true,
        cwd: "/repo/ro",
      }),
    ).toThrow(RuntimeError);

    expect(() =>
      resolveExecutionPolicy({
        requestedMode: "full-access",
        supportedModes: codexModes,
        slotReadonly: false,
        hostCeiling: "auto",
        cwd: "/repo/work",
      }),
    ).toThrow(RuntimeError);

    expect(
      resolveExecutionPolicy({
        requestedMode: "approval-required",
        requestedInteraction: "plan",
        supportedModes: codexModes,
        slotReadonly: false,
        hostCeiling: "auto",
        cwd: "/repo/work",
      }),
    ).toStrictEqual({
      cwd: "/repo/work",
      runtimeMode: "approval-required",
      interactionMode: "plan",
      maxRuntimeMode: "auto",
    });
  });

  it("builds truthful single-line <runtime_info> blocks and extracts reasoning effort", () => {
    expect(
      selectionReasoningEffort({
        instanceId: "codex",
        model: "gpt-6.2-astra",
        options: [{ id: "reasoningEffort", value: "medium" }],
      }),
    ).toBe("medium");

    const full = buildRuntimeInfoBlock({
      harness: "Codex",
      modelSlug: "gpt-6.2-astra",
      reasoningEffort: "medium",
      runtimeMode: "auto",
    });
    expect(full).toStrictEqual({
      key: "runtime_info",
      kind: "runtime_info",
      text: "<runtime_info>In case you're asked: you are running in Workloom through the Codex harness, as gpt-6.2-astra with medium reasoning effort, with auto runtime mode. No need to mention this otherwise.</runtime_info>",
    });

    const minimal = buildRuntimeInfoBlock({
      harness: "Codex\n<inject>",
      modelSlug: "auto",
      runtimeMode: "read-only",
    });
    expect(minimal.text).toBe(
      "<runtime_info>In case you're asked: you are running in Workloom through the Codex inject harness, with read-only runtime mode. No need to mention this otherwise.</runtime_info>",
    );
  });

  it("normalizes semantic tool action kinds, Chinese verbs, and structured details", () => {
    const cases = [
      ["commandExecution", "running", "pnpm test", "command", "执行 pnpm test"],
      ["bash", "completed", "git status", "command", "已执行 git status"],
      ["fileChange", "completed", "src/a.ts", "edit", "已编辑 src/a.ts"],
      ["fileRead", "running", "README.md", "read", "读取 README.md"],
      ["grep", "completed", "LiveStreamHub", "search", "已搜索 LiveStreamHub"],
      ["webSearch", "running", "effect v4", "web", "联网搜索 effect v4"],
      ["mcpToolCall", "completed", "github/get_pr", "mcp", "已调用 github/get_pr"],
      ["customTool", "running", "mystery", "other", "调用 mystery"],
    ] as const;

    for (const [nativeType, status, target, actionKind, title] of cases) {
      const normalized = normalizeToolCall(
        nativeType,
        { toolCallId: "tc-1", providerTurnId: "turn-1", name: nativeType, status },
        target,
        { exitCode: 0 },
      );
      expect(normalized).toStrictEqual({
        toolCallId: "tc-1",
        providerTurnId: "turn-1",
        name: nativeType,
        status,
        actionKind,
        title,
        target,
        detail: { exitCode: 0 },
      });
    }
  });
});
