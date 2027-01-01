import { Deferred, Effect, Queue, Stream } from "effect";
import type { ProviderAdapter, ProviderDriver, ProviderSessionError, ProviderSessionEvent, ProviderTurnInput } from "@workloom/provider-core";
import type { ServerProvider } from "@workloom/contracts";

export function fakeProvider(supportsSteer = false, supportsMcp = false) {
  const started = Effect.runSync(Queue.unbounded<ProviderTurnInput>());
  const events = Effect.runSync(Queue.unbounded<ProviderSessionEvent>());
  const steered: string[] = [];
  const steerFailures: ProviderSessionError[] = [];
  const gate = Deferred.makeUnsafe<void>();
  const adapter: ProviderAdapter = {
    instanceId: "codex", driverKind: "codex",
    getCapabilities: () => Effect.succeed({
      supportsResume: true, supportsInterrupt: true, supportsSteer, supportsRollback: false,
      supportsFork: true, supportsModelSelection: false, supportsUnload: false,
      supportsEventSubscription: true, canEnforceReadOnly: true, supportedRuntimeModes: ["read-only", "auto"],
      ...(supportsMcp && { supportsMcpConfig: true, mcpToolsReachable: true }),
    }),
    openSession: () => Effect.succeed({
      instanceId: "codex", driverKind: "codex", providerSessionId: "session",
      subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(events) }),
      ensureThread: input => Effect.succeed("thread-" + input.threadId),
      resumeThread: () => Effect.void,
      startTurn: input => Queue.offer(started, input).pipe(Effect.andThen(Deferred.await(gate)), Effect.as("turn-" + input.runId)),
      steerTurn: input => Effect.suspend(() => {
        steered.push(input.prompt);
        const failure = steerFailures.shift();
        return failure ? Effect.fail(failure) : Effect.void;
      }),
      forkThread: input => Effect.succeed("fork-" + input.targetThreadId),
      interruptTurn: input => Queue.offer(events, { ...input, providerSessionId: "session", at: new Date().toISOString(),
        type: "turn.terminal", status: "interrupted" }).pipe(Effect.asVoid),
      respondToRuntimeRequest: () => Effect.void,
      readThreadSnapshot: input => Effect.succeed({ threadId: input.threadId, providerThreadId: input.providerThreadId,
        capturedAt: "2026-12-01T00:00:00Z", title: "Thread", latestTurn: null, messages: [], toolCalls: [], pendingRequests: [] }),
    }),
  };
  const snapshot = Effect.succeed<ServerProvider>({
    instanceId: "codex", driver: "codex", installed: true, enabled: true, version: null, status: "ready",
    auth: { status: "authenticated" }, checkedAt: "2026-12-01T00:00:00Z", supportedRuntimeModes: ["auto", "read-only"],
    models: [{ slug: "test", name: "Test", isCustom: false, capabilities: null }], skills: [], slashCommands: [{ name: "/status" }],
  });
  const driver: ProviderDriver<unknown> = {
    driverKind: "codex", metadata: { displayName: "Test", hasDefaultInstance: true }, defaultConfig: () => ({}),
    create: input => Effect.succeed({
      instanceId: input.instanceId, driverKind: "codex", enabled: true, displayName: "Test", adapter,
      continuationIdentity: { driverKind: "codex", continuationKey: "test" },
      executeCommand: async () => "apiKey",
      snapshot: { getSnapshot: snapshot, refresh: snapshot, streamChanges: Stream.empty, applyUsageLimits: () => Effect.void },
    }),
  };
  return { driver, adapter, gate, started, events, steered, steerFailures };
}
