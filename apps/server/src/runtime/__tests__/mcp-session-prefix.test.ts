import { it } from "@effect/vitest";
import { Effect, Stream } from "effect";
import { expect, vi } from "vitest";
import { ProviderSessionError, type ProviderAdapter, type ProviderOpenSessionInput } from "@workloom/provider-core";
import { appendOrchestrationInput, McpSessionRegistry } from "../../mcp/mcp-session-registry.ts";
import { makeProviderSessionManager } from "../session-manager.ts";

it.effect("single-user opens without a credential; native resume rotates the token, not the prefix", () => Effect.gen(function* () {
  const sessions = new McpSessionRegistry();
  sessions.endpointUrl = "http://127.0.0.1:10000/mcp/orchestration";
  const issue = vi.spyOn(sessions, "issue");
  const opens: ProviderOpenSessionInput[] = [];
  const adapter: ProviderAdapter = {
    instanceId: "test", driverKind: "codex", getCapabilities: () => Effect.die("unexpected probe"),
    openSession: input => Effect.sync(() => {
      opens.push(input);
      return {
        instanceId: "test", driverKind: "codex" as const, providerSessionId: "s" + opens.length,
        subscribeEvents: () => Effect.succeed({ events: Stream.never }),
        ensureThread: () => Effect.succeed("native"), resumeThread: () => Effect.void,
        startTurn: () => Effect.die("unexpected turn"), interruptTurn: () => Effect.void,
        respondToRuntimeRequest: () => Effect.void, readThreadSnapshot: () => Effect.die("unexpected history"),
      };
    }),
  };
  const manager = makeProviderSessionManager({ onEvent: () => Effect.void });
  yield* Effect.addFinalizer(() => Effect.orDie(manager.closeAll));
  const input = { adapter, threadId: "parent", runId: "one", attemptId: "1",
    selection: { instanceId: "test", model: "m" },
    policy: { cwd: "/", runtimeMode: "read-only", interactionMode: "default" } } as const;
  const solo = yield* manager.acquireForAttempt(input);
  expect(opens[0]).not.toHaveProperty("orchestrationMcp");
  expect(issue).not.toHaveBeenCalled();
  yield* solo.release;
  sessions.setEnabled("parent", true);
  const acquire = (id: string) => manager.acquireForAttempt({ ...input, sessions, providerThreadId: "native", runId: id, attemptId: id });
  const first = yield* acquire("2");
  const mount = opens[1]!.orchestrationMcp!;
  expect(mount.staticInstructions).toContain("agent_spawn");
  expect(mount.instructionFingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(sessions.lookup(mount.bearerToken)?.providerSessionId).toBe(first.providerSessionId);
  yield* first.release;
  const second = yield* acquire("3");
  expect(issue).toHaveBeenCalledTimes(1);
  yield* second.release;
  yield* manager.closeSession("parent");
  expect(sessions.lookup(mount.bearerToken)).toBeUndefined();
  yield* acquire("4");
  const resumed = opens[2]!.orchestrationMcp!;
  expect(resumed.bearerToken).not.toBe(mount.bearerToken);
  expect(resumed).toMatchObject({ staticInstructions: "", tools: mount.tools, instructionFingerprint: mount.instructionFingerprint });
  yield* manager.closeAll;
  expect(sessions.lookup(resumed.bearerToken)).toBeUndefined();
}));

it("appends only this turn's target, refs and result pointer", () => {
  const prompt = "review\n  ";
  const input = { target: { instanceId: "test", model: "other" }, refs: ["a.md"],
    result: { delegationId: "d", boundRunId: "r", boundAttemptId: "a" } };
  expect(appendOrchestrationInput(prompt, input)).toBe(prompt + "\n\n@Agent " + JSON.stringify(input));
  expect(appendOrchestrationInput(prompt)).toBe(prompt);
});


it.effect("failed open revokes the discovery token before returning", () => Effect.gen(function* () {
  const sessions = new McpSessionRegistry();
  sessions.setEnabled("parent", true);
  const manager = makeProviderSessionManager({ onEvent: () => Effect.void });
  let token = "";
  const exit = yield* Effect.exit(manager.acquireForAttempt({
    threadId: "parent", runId: "run", attemptId: "attempt", sessions,
    selection: { instanceId: "test", model: "m" },
    policy: { cwd: "/", runtimeMode: "read-only", interactionMode: "default" },
    adapter: {
      instanceId: "test", driverKind: "codex", getCapabilities: () => Effect.die("unexpected probe"),
      openSession: input => {
        token = input.orchestrationMcp!.bearerToken;
        return Effect.fail(new ProviderSessionError({ code: "test.open", message: "failed" }));
      },
    },
  }));
  expect(exit._tag).toBe("Failure");
  expect(token).not.toBe("");
  expect(sessions.lookup(token)).toBeUndefined();
}));
