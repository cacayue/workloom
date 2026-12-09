import { chmodSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ProviderAdapter, ProviderSessionEvent } from "@workloom/provider-core";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeHostStateDbLayer } from "../../persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "../../persistence/runtime/sqlite-runtime-stores.ts";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { makeRuntimeHostLayer, RuntimeHost } from "../runtime-host.ts";
import { resolveScratchDirectory } from "../scratch-directory.ts";

const migrationsFolder = fileURLToPath(new URL("../../../drizzle/", import.meta.url));
const tempDirs: string[] = [];

function createTempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try { chmodSync(dir, 0o755); } catch { /* ignore */ }
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("RuntimeHost dequeue preflight and resume", () => {
  it("pauses with preflight_failed and keeps head queued when workspace directory becomes unavailable", async () => {
    const root = createTempDir("workloom-host-");
    const dbPath = join(root, "host-state.db");
    const stateDir = join(root, "state");
    const projectDir = join(root, "project");
    mkdirSync(stateDir, { recursive: true });
    mkdirSync(projectDir, { recursive: true });

    const turnStarted = Deferred.makeUnsafe<void>();
    const finishFirstTurn = Deferred.makeUnsafe<void>();
    const secondRunStarted = Deferred.makeUnsafe<void>();
    let turnCount = 0;

    const eventQueue = Effect.runSync(Queue.unbounded<ProviderSessionEvent>());
    const adapter: ProviderAdapter = {
      instanceId: "codex",
      driverKind: "codex",
      getCapabilities: () => Effect.succeed({
        supportsResume: true, supportsInterrupt: true, supportsSteer: false,
        supportsRollback: false, supportsFork: false, supportsModelSelection: false,
        supportsUnload: false, supportsEventSubscription: true, supportedRuntimeModes: ["auto"],
      }),
      openSession: () => Effect.succeed({
        instanceId: "codex",
        driverKind: "codex",
        providerSessionId: "ps-1",
        subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(eventQueue) }),
        ensureThread: () => Effect.succeed("pt-1"),
        resumeThread: () => Effect.void,
        startTurn: input => Effect.gen(function* () {
          turnCount += 1;
          const turnId = `turn-${turnCount}`;
          if (turnCount === 1) {
            yield* Deferred.succeed(turnStarted, undefined);
            yield* Effect.forkDetach(Effect.gen(function* () {
              yield* Deferred.await(finishFirstTurn);
              yield* Queue.offer(eventQueue, {
                type: "turn.terminal",
                providerSessionId: "ps-1",
                at: new Date().toISOString(),
                threadId: input.threadId,
                providerThreadId: input.providerThreadId,
                runId: input.runId,
                attemptId: input.attemptId,
                providerTurnId: turnId,
                status: "completed",
              });
            }));
          } else {
            yield* Deferred.succeed(secondRunStarted, undefined);
            yield* Queue.offer(eventQueue, {
              type: "turn.terminal",
              providerSessionId: "ps-1",
              at: new Date().toISOString(),
              threadId: input.threadId,
              providerThreadId: input.providerThreadId,
              runId: input.runId,
              attemptId: input.attemptId,
              providerTurnId: turnId,
              status: "completed",
            });
          }
          return turnId;
        }),
        interruptTurn: () => Effect.void,
        respondToRuntimeRequest: () => Effect.void,
        readThreadSnapshot: input => Effect.succeed({
          threadId: input.threadId, providerThreadId: input.providerThreadId, capturedAt: new Date().toISOString(),
          title: "T", latestTurn: null, messages: [], toolCalls: [], pendingRequests: [],
        }),
      }),
    };

    const registryLayer = Layer.succeed(ProviderRegistry, {
      listSnapshots: Effect.succeed([]),
      refreshAll: Effect.succeed([]),
      resolveAdapter: () => Effect.succeed(adapter),
      resolveModel: async () => ({
        selection: { instanceId: "codex", model: "gpt-5.4" },
        supportedRuntimeModes: ["auto"],
      }),
      readHistory: async () => null,
    });

    const storesLayer = sqliteRuntimeStoresLayer.pipe(Layer.provide(makeHostStateDbLayer(dbPath, migrationsFolder)));
    const hostLayer = makeRuntimeHostLayer(
      () => {},
      (mode, expected) => resolveScratchDirectory(stateDir, mode, expected),
    ).pipe(Layer.provide(Layer.mergeAll(storesLayer, registryLayer)));

    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const host = yield* RuntimeHost;
      const project = yield* Effect.promise(() => host.projects.register({ name: "P", workspaceRoot: projectDir }));

      const launched = yield* Effect.promise(() => host.launchThread({
        scope: "local",
        commandId: "c1",
        threadId: "t-preflight",
        binding: { projectId: project.id, worktreeId: null },
        prompt: "first",
        policy: { runtimeMode: "auto" },
      }));
      expect(launched.kind).toBe("accepted");
      yield* Deferred.await(turnStarted);

      const queued = yield* Effect.promise(() => host.sendMessage({
        scope: "local",
        commandId: "c2",
        threadId: "t-preflight",
        prompt: "second",
        deliveryMode: "queue",
        policy: { runtimeMode: "auto" },
      }));
      expect(queued.kind).toBe("accepted");
      if (queued.kind !== "accepted") throw new Error("Expected accepted");

      // Remove workspace directory while the second input is queued, then let first run finish.
      rmSync(projectDir, { recursive: true, force: true });
      yield* Deferred.succeed(finishFirstTurn, undefined);

      // Wait for the dequeue loop to run preflight and pause the thread.
      const snap = yield* Effect.promise(() => vi.waitFor(async () => {
        const current = await host.threadRead.snapshot("t-preflight");
        expect(current?.thread.queueState).toBe("paused");
        return current!;
      }));
      expect(snap.thread.queuePauseReason).toBe("preflight_failed");
      expect(snap.inputs?.find(i => i.id === queued.receipt.inputId)).toMatchObject({
        status: "queued",
        lastPreflightError: { code: "Runtime:WorktreeUnavailable" },
      });

      // Recreate the workspace directory and resume the paused queue.
      mkdirSync(projectDir, { recursive: true });
      const resumed = yield* Effect.promise(() => host.resumeThread("t-preflight", "c3"));
      expect(resumed).toEqual({ kind: "resumed_queue", inputId: queued.receipt.inputId });
      yield* Deferred.await(secondRunStarted);
    })).pipe(Effect.provide(hostLayer)));
  });
});
