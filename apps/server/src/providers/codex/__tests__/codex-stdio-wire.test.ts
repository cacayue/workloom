import * as NodeFs from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { NodeServices } from "@effect/platform-node";
import { assert, describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { makeCodexAppServerClient, makeCodexAppServerClientFromHandle } from "../app-server-client.ts";
import { CodexAppServerProcessExitedError } from "../errors.ts";
import { withTimeout } from "./fake-process.testkit.ts";

const mockPeerPath = NodePath.join(
  import.meta.dirname,
  "..",
  "_internal",
  "mock-app-server-peer.ts",
);

interface SpawnRecords {
  readonly commands: Array<
    Parameters<ChildProcessSpawner.ChildProcessSpawner["Service"]["spawn"]>[0]
  >;
  readonly handles: Array<ChildProcessSpawner.ChildProcessHandle>;
}

const isPidAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") {
      return false;
    }
    return true;
  }
};

const cleanupSpawnedPid = (pid: number | undefined): void => {
  if (pid === undefined || !isPidAlive(pid)) {
    return;
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Ignore already-exited processes during test teardown.
  }
};

const registerSpawnCleanup = (records: SpawnRecords): Effect.Effect<void, never, Scope.Scope> =>
  Effect.addFinalizer(() =>
    Effect.sync(() => {
      for (const handle of records.handles) {
        cleanupSpawnedPid(handle.pid);
      }
    }),
  );

const makeRecordingSpawnerLayer = (
  records: SpawnRecords,
): Layer.Layer<ChildProcessSpawner.ChildProcessSpawner> =>
  Layer.effect(
    ChildProcessSpawner.ChildProcessSpawner,
    Effect.gen(function* () {
      const base = yield* ChildProcessSpawner.ChildProcessSpawner;
      return ChildProcessSpawner.make((command) =>
        base.spawn(command).pipe(
          Effect.tap((handle) =>
            Effect.sync(() => {
              records.commands.push(command);
              records.handles.push(handle);
            }),
          ),
        ),
      );
    }),
  ).pipe(Layer.provide(NodeServices.layer));

describe("CodexAppServerClient", () => {
  it.live("completes initialize and initialized handshake over real Node stdio", () => {
    const records: SpawnRecords = { commands: [], handles: [] };

    return Effect.gen(function* () {
      yield* registerSpawnCleanup(records);

      const client = yield* makeCodexAppServerClient({
        binaryPath: process.execPath,
        useDefaultAppServerArgs: false,
        args: [mockPeerPath, "handshake"],
      });

      const initResult = yield* withTimeout(
        client.request("initialize", {
          clientInfo: {
            name: "workloom-handshake-test",
            title: "Workloom Handshake Test",
            version: "0.0.1",
          },
          capabilities: {
            experimentalApi: true,
            optOutNotificationMethods: null,
          },
        }),
        "initialize response",
        "5 seconds",
      );
      expect(initResult.userAgent).toBe("mock-codex-app-server");

      yield* client.notify("initialized");

      const probeResult = yield* withTimeout(
        client.request("account/read", {}),
        "post-handshake probe",
        "5 seconds",
      );
      expect(probeResult).toStrictEqual({
        account: { type: "apiKey" },
        requiresOpenaiAuth: false,
      });
    }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
  });

  it.live("flushes the last JSON response on stdout EOF without a newline", () =>
    Effect.gen(function* () {
      const client = yield* makeCodexAppServerClient({
        binaryPath: process.execPath, useDefaultAppServerArgs: false,
        args: ["-e", `process.stdin.once('data', chunk => {
          const {id} = JSON.parse(chunk);
          process.stdout.end(JSON.stringify({id, result: {account: null, requiresOpenaiAuth: true}}));
        })`],
      });
      expect(yield* withTimeout(client.request("account/read", {}), "EOF response")).toEqual({
        account: null, requiresOpenaiAuth: true,
      });
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.live.skipIf(process.platform === "win32")("fails pending replies and RPCs when the live peer closes its stdin", () =>
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const handle = yield* spawner.spawn(ChildProcess.make(process.execPath, ["-e", `require('node:fs').closeSync(0);
          console.log(JSON.stringify({method:'warning',params:{message:'stdin closed'}}));
          setInterval(() => {}, 60000);`]));
      const client = yield* makeCodexAppServerClientFromHandle(handle);
      yield* withTimeout(client.notifications.pipe(Stream.take(1), Stream.runDrain), "stdin closed");
      const results = yield* withTimeout(Effect.all([
        Effect.flip(client.respond("approval", {})),
        Effect.flip(client.respondError("invalid", { code: -32601, message: "unknown" })),
        Effect.flip(client.request("account/read", {})),
      ], { concurrency: "unbounded" }), "broken pipe");
      for (const error of results) expect(error).toMatchObject({ operation: "write-output-stream" });
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.live("surfaces exit code and stderr excerpt on unexpected peer exit", () => {
    const marker = `exit-marker-${Date.now()}`;
    const records: SpawnRecords = { commands: [], handles: [] };

    return Effect.gen(function* () {
      yield* registerSpawnCleanup(records);

      const client = yield* makeCodexAppServerClient({
        binaryPath: process.execPath,
        useDefaultAppServerArgs: false,
        args: [mockPeerPath, "crash", "42", marker],
      });

      const terminationFiber = yield* Effect.flip(client.awaitTermination).pipe(Effect.forkChild);
      const requestError = yield* withTimeout(
        Effect.flip(client.request("account/read", {})),
        "pending request exit error",
        "5 seconds",
      );
      const terminationError = yield* withTimeout(
        Fiber.join(terminationFiber),
        "awaitTermination exit error",
        "5 seconds",
      );

      for (const err of [requestError, terminationError]) {
        assert.instanceOf(err, CodexAppServerProcessExitedError);
        expect(err.code).toBe(42);
        expect(err.stderr, `Expected stderr excerpt to include ${marker}`).toContain(marker);
      }
    }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
  });

  it.live("sends SIGTERM and lets peer exit cleanly when Scope closes", () => {
    const tmpDir = NodeFs.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "workloom-codex-term-"));
    const markerFile = NodePath.join(tmpDir, "term-marker.txt");
    const records: SpawnRecords = { commands: [], handles: [] };

    return Effect.gen(function* () {
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          for (const handle of records.handles) {
            cleanupSpawnedPid(handle.pid);
          }
          NodeFs.rmSync(tmpDir, { recursive: true, force: true });
        }),
      );

      const clientScope = yield* Scope.make();
      yield* Effect.addFinalizer(() => Scope.close(clientScope, Exit.void));

      const client = yield* makeCodexAppServerClient({
        binaryPath: process.execPath,
        useDefaultAppServerArgs: false,
        args: [mockPeerPath, "graceful-term", markerFile],
      }).pipe(Scope.provide(clientScope));

      const ready = yield* withTimeout(
        client.notifications.pipe(Stream.take(1), Stream.runCollect),
        "peer ready notification",
        "5 seconds",
      );
      expect(ready[0]?.method).toBe("warning");

      yield* withTimeout(Scope.close(clientScope, Exit.void), "graceful scope close", "5 seconds");

      const handle = records.handles[0];
      assert(handle !== undefined);
      const exitCode = yield* withTimeout(handle.exitCode, "child exitCode", "1 second");
      expect(exitCode).toBe(0);
      expect(isPidAlive(handle.pid)).toBe(false);
      expect(NodeFs.readFileSync(markerFile, "utf8").trim()).toBe("SIGTERM");
    }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
  });

  it.live.skipIf(process.platform === "win32")(
    "escalates to SIGKILL after default 2s grace period when peer ignores SIGTERM",
    () => {
      const tmpDir = NodeFs.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "workloom-codex-kill-"));
      const markerFile = NodePath.join(tmpDir, "ignore-term-marker.txt");
      const records: SpawnRecords = { commands: [], handles: [] };

      return Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            for (const handle of records.handles) {
              cleanupSpawnedPid(handle.pid);
            }
            NodeFs.rmSync(tmpDir, { recursive: true, force: true });
          }),
        );

        const clientScope = yield* Scope.make();
        yield* Effect.addFinalizer(() => Scope.close(clientScope, Exit.void));

        const client = yield* makeCodexAppServerClient({
          binaryPath: process.execPath,
          useDefaultAppServerArgs: false,
          args: [mockPeerPath, "ignore-term", markerFile],
        }).pipe(Scope.provide(clientScope));

        const ready = yield* withTimeout(
          client.notifications.pipe(Stream.take(1), Stream.runCollect),
          "peer ready notification",
          "5 seconds",
        );
        expect(ready[0]?.method).toBe("warning");

        const command = records.commands[0];
        assert(command !== undefined && command._tag === "StandardCommand");
        expect(command.options.forceKillAfter).toBe("2 seconds");

        const termStartedAt = performance.now();
        yield* withTimeout(
          Scope.close(clientScope, Exit.void),
          "force-kill scope close",
          "6 seconds",
        );
        const elapsedMs = performance.now() - termStartedAt;

        expect(
          elapsedMs >= 1_700 && elapsedMs < 5_000,
          `Expected ~2s forceKillAfter grace period, observed ${elapsedMs.toFixed(1)}ms`,
        ).toBeTruthy();

        const handle = records.handles[0];
        assert(handle !== undefined);
        const exit = yield* Effect.exit(handle.exitCode);
        assert(exit._tag === "Failure");
        expect(String(exit.cause)).toContain("SIGKILL");
        expect(isPidAlive(handle.pid)).toBe(false);
        expect(NodeFs.readFileSync(markerFile, "utf8").trim()).toBe("SIGTERM");
      }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
    },
    { timeout: 10_000 },
  );
});
