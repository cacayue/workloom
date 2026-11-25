import * as assert from "node:assert/strict";
import * as NodeFs from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { assert as vitestAssert, describe, it } from "@effect/vitest";
import { NodeServices } from "@effect/platform-node";
import type * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import * as Scope from "effect/Scope";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";
import { ChildProcessSpawner } from "effect/process";

import {
  makeCodexAppServerClient,
  makeCodexAppServerClientFromHandle,
  type CodexAppServerClient,
  type CodexAppServerClientOptions,
} from "./app-server-client.ts";
import {
  CodexAppServerProcessExitedError,
  CodexAppServerProtocolError,
  CodexAppServerRequestError,
} from "./errors.ts";
import type { JsonRpcId } from "./protocol.ts";

const textEncoder = new TextEncoder();
const mockPeerPath = NodePath.join(import.meta.dirname, "_internal", "mock-app-server-peer.ts");

interface OutgoingMessage {
  readonly id?: unknown;
  readonly method?: string;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: unknown;
}

interface InMemoryHandleOptions {
  readonly stdin?: ChildProcessSpawner.ChildProcessHandle["stdin"];
  readonly stdout?: ChildProcessSpawner.ChildProcessHandle["stdout"];
  readonly stderr?: ChildProcessSpawner.ChildProcessHandle["stderr"];
  readonly exitCode?: ChildProcessSpawner.ChildProcessHandle["exitCode"];
  readonly kill?: ChildProcessSpawner.ChildProcessHandle["kill"];
  readonly onOutgoing?: (
    message: OutgoingMessage,
    index: number,
  ) => Effect.Effect<void, PlatformError.PlatformError>;
}

interface InMemoryPeerFixture {
  readonly client: CodexAppServerClient;
  readonly input: Queue.Queue<Uint8Array, Cause.Done<void>>;
  readonly outgoing: Queue.Queue<OutgoingMessage>;
  readonly sendJsonl: (message: unknown) => Effect.Effect<boolean, Cause.Done<void>>;
  readonly endInput: Effect.Effect<void>;
  readonly exitWith: (code: number) => Effect.Effect<void>;
  readonly failExit: (error: PlatformError.PlatformError) => Effect.Effect<void>;
}

interface SpawnRecords {
  readonly commands: Array<
    Parameters<ChildProcessSpawner.ChildProcessSpawner["Service"]["spawn"]>[0]
  >;
  readonly handles: Array<ChildProcessSpawner.ChildProcessHandle>;
}

const makeInMemoryClient = (
  options: Pick<CodexAppServerClientOptions, "maxIncomingMessageBytes" | "onServerRequest"> = {},
  handleOptions: InMemoryHandleOptions = {},
): Effect.Effect<InMemoryPeerFixture, never, Scope.Scope> =>
  Effect.gen(function* () {
    const input = yield* Queue.unbounded<Uint8Array, Cause.Done<void>>();
    const outgoing = yield* Queue.unbounded<OutgoingMessage>();
    const exitDeferred = yield* Deferred.make<
      ChildProcessSpawner.ExitCode,
      PlatformError.PlatformError
    >();
    const textDecoder = new TextDecoder();
    let outgoingRemainder = "";
    let outgoingIndex = 0;

    const defaultStdin: ChildProcessSpawner.ChildProcessHandle["stdin"] = Sink.forEach(
      (chunk: Uint8Array) =>
        Effect.sync(() => {
          outgoingRemainder += textDecoder.decode(chunk, { stream: true });
          const lines = outgoingRemainder.split("\n");
          outgoingRemainder = lines.pop() ?? "";
          return lines;
        }).pipe(
          Effect.flatMap((lines) =>
            Effect.forEach(
              lines,
              (line) => {
                const trimmed = line.trim();
                if (trimmed.length === 0) {
                  return Effect.void;
                }
                const message = JSON.parse(trimmed) as OutgoingMessage;
                const index = outgoingIndex++;
                const hook = handleOptions.onOutgoing
                  ? handleOptions.onOutgoing(message, index)
                  : Effect.void;
                return hook.pipe(
                  Effect.andThen(Queue.offer(outgoing, message)),
                  Effect.asVoid,
                );
              },
              { discard: true },
            ),
          ),
        ),
    );

    const handle = ChildProcessSpawner.makeHandle({
      pid: ChildProcessSpawner.ProcessId(4242),
      exitCode: handleOptions.exitCode ?? Deferred.await(exitDeferred),
      isRunning: Effect.map(Deferred.isDone(exitDeferred), (done) => !done),
      kill:
        handleOptions.kill ??
        (() => Deferred.succeed(exitDeferred, ChildProcessSpawner.ExitCode(0)).pipe(Effect.asVoid)),
      stdin: handleOptions.stdin ?? defaultStdin,
      stdout: handleOptions.stdout ?? Stream.fromQueue(input),
      stderr: handleOptions.stderr ?? Stream.empty,
      all: Stream.empty,
      getInputFd: () => Sink.drain,
      getOutputFd: () => Stream.empty,
      unref: Effect.succeed(Effect.void),
    });

    const client = yield* makeCodexAppServerClientFromHandle(handle, options);

    yield* Effect.addFinalizer(() =>
      Deferred.succeed(exitDeferred, ChildProcessSpawner.ExitCode(0)).pipe(Effect.ignore),
    );

    return {
      client,
      input,
      outgoing,
      sendJsonl: (message: unknown) =>
        Queue.offer(input, textEncoder.encode(`${JSON.stringify(message)}\n`)),
      endInput: Queue.end(input).pipe(Effect.asVoid),
      exitWith: (code: number) =>
        Deferred.succeed(exitDeferred, ChildProcessSpawner.ExitCode(code)).pipe(Effect.asVoid),
      failExit: (error: PlatformError.PlatformError) =>
        Deferred.fail(exitDeferred, error).pipe(Effect.asVoid),
    };
  });

const withTimeout = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  label: string,
  duration: Duration.Input = "2 seconds",
): Effect.Effect<A, E, R> =>
  effect.pipe(
    Effect.timeoutOrElse({
      duration,
      orElse: () => Effect.die(new Error(`Timed out waiting for: ${label}`)),
    }),
  );

const withLiveTimeout = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  label: string,
  duration: Duration.Input = "2 seconds",
): Effect.Effect<A, E, R> => withTimeout(effect, label, duration).pipe(TestClock.withLive);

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

const buildSizedDeltaLine = (targetBytes: number): string => {
  const probe = JSON.stringify({
    method: "item/agentMessage/delta",
    params: { delta: "汉", itemId: "i", threadId: "t", turnId: "u" },
  });
  const baseBytes = Buffer.byteLength(probe, "utf8") - Buffer.byteLength("汉", "utf8");
  const remaining = targetBytes - baseBytes;
  assert.ok(remaining >= 3, `Target byte length ${targetBytes} is too small for probe frame`);
  const hanCount = 1;
  const asciiCount = remaining - hanCount * 3;
  const line = JSON.stringify({
    method: "item/agentMessage/delta",
    params: {
      delta: `${"汉".repeat(hanCount)}${"a".repeat(asciiCount)}`,
      itemId: "i",
      threadId: "t",
      turnId: "u",
    },
  });
  assert.equal(Buffer.byteLength(line, "utf8"), targetBytes);
  return line;
};

describe("CodexAppServerClient", () => {
  it.effect("1. resolves concurrent RPC requests out of order", () =>
    Effect.gen(function* () {
      const fixture = yield* makeInMemoryClient();

      const fiberA = yield* fixture.client
        .request("initialize", {
          clientInfo: { name: "workloom-test", version: "0.0.1" },
        })
        .pipe(Effect.forkChild);

      const fiberB = yield* fixture.client.request("account/read", {}).pipe(Effect.forkChild);

      const sentFirst = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #1");
      const sentSecond = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #2");

      const reqA = sentFirst.method === "initialize" ? sentFirst : sentSecond;
      const reqB = sentFirst.method === "account/read" ? sentFirst : sentSecond;

      assert.equal(reqA.method, "initialize");
      assert.equal(reqB.method, "account/read");
      assert.notEqual(reqA.id, reqB.id);

      yield* fixture.sendJsonl({
        id: reqB.id,
        result: {
          account: { type: "apiKey" },
          requiresOpenaiAuth: false,
        },
      });

      const resultB = yield* withLiveTimeout(Fiber.join(fiberB), "out-of-order response B");
      assert.deepEqual(resultB, {
        account: { type: "apiKey" },
        requiresOpenaiAuth: false,
      });

      yield* fixture.sendJsonl({
        id: reqA.id,
        result: {
          userAgent: "mock-codex",
          codexHome: "/tmp/codex",
          platformFamily: "unix",
          platformOs: "linux",
        },
      });

      const resultA = yield* withLiveTimeout(Fiber.join(fiberA), "response A");
      assert.deepEqual(resultA, {
        userAgent: "mock-codex",
        codexHome: "/tmp/codex",
        platformFamily: "unix",
        platformOs: "linux",
      });
    }),
  );

  it.effect("2. isolates JSON-RPC errors to the failing request while siblings succeed", () =>
    Effect.gen(function* () {
      const fixture = yield* makeInMemoryClient();

      const fiberA = yield* fixture.client
        .request("initialize", {
          clientInfo: { name: "workloom-test", version: "0.0.1" },
        })
        .pipe(Effect.forkChild);
      const fiberB = yield* fixture.client.request("config/read", {}).pipe(Effect.forkChild);

      const sentFirst = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #1");
      const sentSecond = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #2");

      const reqA = sentFirst.method === "initialize" ? sentFirst : sentSecond;
      const reqB = sentFirst.method === "config/read" ? sentFirst : sentSecond;

      yield* fixture.sendJsonl({
        id: reqA.id,
        error: {
          code: -32602,
          message: "Invalid clientInfo",
          data: { field: "clientInfo" },
        },
      });

      const errorA = yield* withLiveTimeout(Effect.flip(Fiber.join(fiberA)), "error response A");
      vitestAssert.instanceOf(errorA, CodexAppServerRequestError);
      assert.equal(errorA.code, -32602);
      assert.equal(errorA.errorMessage, "Invalid clientInfo");
      assert.equal(errorA.method, "initialize");
      assert.equal(errorA.requestId, String(reqA.id));
      assert.deepEqual(errorA.data, { field: "clientInfo" });

      const configPayload = { config: {}, origins: {}, layers: null };
      yield* fixture.sendJsonl({
        id: reqB.id,
        result: configPayload,
      });

      const resultB = yield* withLiveTimeout(Fiber.join(fiberB), "sibling response B");
      assert.deepEqual(resultB, configPayload);
    }),
  );

  it.effect("3. reassembles split UTF-8 byte chunks and coalesced notification frames", () =>
    Effect.gen(function* () {
      const fixture = yield* makeInMemoryClient();

      const firstNotification = {
        method: "item/agentMessage/delta",
        params: {
          delta: "中文第一条",
          itemId: "item-1",
          threadId: "thread-1",
          turnId: "turn-1",
        },
      } as const;
      const secondNotification = {
        method: "item/plan/delta",
        params: {
          delta: "第二条计划",
          itemId: "item-2",
          threadId: "thread-1",
          turnId: "turn-1",
        },
      } as const;

      const wireBytes = textEncoder.encode(
        `${JSON.stringify(firstNotification)}\n${JSON.stringify(secondNotification)}\n`,
      );
      const firstHanOffset = Buffer.from(wireBytes).indexOf(Buffer.from("中", "utf8"));
      assert.ok(firstHanOffset > 0);
      const splitAt = firstHanOffset + 1;

      const collectedFiber = yield* fixture.client.notifications.pipe(
        Stream.take(2),
        Stream.runCollect,
        Effect.forkChild,
      );

      yield* Queue.offer(fixture.input, wireBytes.subarray(0, splitAt));
      yield* Queue.offer(fixture.input, wireBytes.subarray(splitAt));

      const received = yield* withLiveTimeout(Fiber.join(collectedFiber), "two notifications");
      assert.equal(received.length, 2);
      assert.deepEqual(received[0], firstNotification);
      assert.deepEqual(received[1], secondNotification);
    }),
  );

  it.effect("4. keeps receiving notifications while approval is pending and responds with result", () =>
    Effect.gen(function* () {
      const fixture = yield* makeInMemoryClient();

      const requestFiber = yield* fixture.client.serverRequests.pipe(
        Stream.take(1),
        Stream.runCollect,
        Effect.forkChild,
      );
      const notificationFiber = yield* fixture.client.notifications.pipe(
        Stream.take(1),
        Stream.runCollect,
        Effect.forkChild,
      );

      const serverRequestId: JsonRpcId = "srv-approval-77";
      yield* fixture.sendJsonl({
        id: serverRequestId,
        method: "item/tool/requestUserInput",
        params: {
          isBlocking: true,
          itemId: "item-approval-1",
          threadId: "thread-1",
          turnId: "turn-1",
          questions: [
            {
              id: "approved",
              header: "Approve",
              question: "Allow tool?",
            },
          ],
        },
      });

      const serverRequests = yield* withLiveTimeout(Fiber.join(requestFiber), "server request");
      assert.equal(serverRequests.length, 1);
      const approvalRequest = serverRequests[0];
      assert.ok(approvalRequest !== undefined);
      assert.equal(approvalRequest.id, serverRequestId);
      assert.equal(approvalRequest.method, "item/tool/requestUserInput");

      const deltaNotification = {
        method: "item/agentMessage/delta",
        params: {
          delta: "still-streaming-while-pending",
          itemId: "item-1",
          threadId: "thread-1",
          turnId: "turn-1",
        },
      } as const;
      yield* fixture.sendJsonl(deltaNotification);

      const notifications = yield* withLiveTimeout(
        Fiber.join(notificationFiber),
        "notification during pending approval",
      );
      assert.deepEqual([...notifications], [deltaNotification]);

      const approvalResult = {
        answers: {
          approved: { answers: ["yes"] },
        },
      };
      yield* fixture.client.respond(approvalRequest.id, approvalResult);

      const writtenReply = yield* withLiveTimeout(Queue.take(fixture.outgoing), "respond payload");
      assert.deepEqual(writtenReply, {
        id: serverRequestId,
        result: approvalResult,
      });
    }),
  );

  it.live("5. completes initialize and initialized handshake over real Node stdio", () => {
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
      assert.equal(initResult.userAgent, "mock-codex-app-server");

      yield* client.notify("initialized");

      const probeResult = yield* withTimeout(
        client.request("account/read", {}),
        "post-handshake probe",
        "5 seconds",
      );
      assert.deepEqual(probeResult, {
        account: { type: "apiKey" },
        requiresOpenaiAuth: false,
      });
    }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
  });

  it.live("6. surfaces exit code and stderr excerpt on unexpected peer exit", () => {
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
        vitestAssert.instanceOf(err, CodexAppServerProcessExitedError);
        assert.equal(err.code, 42);
        assert.ok(err.stderr?.includes(marker), `Expected stderr excerpt to include ${marker}`);
      }
    }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
  });

  it.live("7. sends SIGTERM and lets peer exit cleanly when Scope closes", () => {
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
      assert.equal(ready[0]?.method, "warning");

      yield* withTimeout(Scope.close(clientScope, Exit.void), "graceful scope close", "5 seconds");

      const handle = records.handles[0];
      assert.ok(handle !== undefined);
      const exitCode = yield* withTimeout(handle.exitCode, "child exitCode", "1 second");
      assert.equal(exitCode, 0);
      assert.equal(isPidAlive(handle.pid), false);
      assert.equal(NodeFs.readFileSync(markerFile, "utf8").trim(), "SIGTERM");
    }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
  });

  it.live.skipIf(process.platform === "win32")(
    "8. escalates to SIGKILL after default 2s grace period when peer ignores SIGTERM",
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
        assert.equal(ready[0]?.method, "warning");

        const command = records.commands[0];
        assert.ok(command !== undefined && command._tag === "StandardCommand");
        assert.equal(command.options.forceKillAfter, "2 seconds");

        const termStartedAt = performance.now();
        yield* withTimeout(
          Scope.close(clientScope, Exit.void),
          "force-kill scope close",
          "6 seconds",
        );
        const elapsedMs = performance.now() - termStartedAt;

        assert.ok(
          elapsedMs >= 1_700 && elapsedMs < 5_000,
          `Expected ~2s forceKillAfter grace period, observed ${elapsedMs.toFixed(1)}ms`,
        );

        const handle = records.handles[0];
        assert.ok(handle !== undefined);
        const exit = yield* Effect.exit(handle.exitCode);
        assert.equal(exit._tag, "Failure");
        assert.ok(
          String(exit.cause).includes("SIGKILL"),
          `Expected SIGKILL exit cause, got: ${String(exit.cause)}`,
        );
        assert.equal(isPidAlive(handle.pid), false);
        assert.equal(NodeFs.readFileSync(markerFile, "utf8").trim(), "SIGTERM");
      }).pipe(Effect.provide(makeRecordingSpawnerLayer(records)));
    },
    { timeout: 10_000 },
  );

  describe("pre-refactor framing and cancellation boundaries", () => {
    const eofCases = [
      ["valid trailing JSONL frame without newline", true] as const,
      ["corrupt trailing JSONL frame without newline", false] as const,
    ] as const;

    it.effect.each(eofCases)("EOF boundary: %s", ([, valid]) =>
      Effect.gen(function* () {
        const fixture = yield* makeInMemoryClient();

        const validNotification = {
          method: "item/agentMessage/delta",
          params: {
            delta: "trailing-without-newline",
            itemId: "item-eof",
            threadId: "thread-1",
            turnId: "turn-1",
          },
        } as const;

        const payload = valid ? JSON.stringify(validNotification) : '{"method":"broken"';

        const notificationsFiber = yield* fixture.client.notifications.pipe(
          Stream.runCollect,
          Effect.forkChild,
        );
        const terminationFiber = yield* Effect.flip(fixture.client.awaitTermination).pipe(
          Effect.forkChild,
        );

        yield* Queue.offer(fixture.input, textEncoder.encode(payload));
        yield* fixture.endInput;
        yield* Effect.yieldNow;
        yield* TestClock.adjust("300 millis");

        const terminationError = yield* withLiveTimeout(
          Fiber.join(terminationFiber),
          "EOF termination",
        );
        const notifications = yield* withLiveTimeout(
          Fiber.join(notificationsFiber),
          "EOF notifications drain",
        );

        vitestAssert.instanceOf(terminationError, CodexAppServerProtocolError);
        if (valid) {
          assert.deepEqual([...notifications], [validNotification]);
          assert.equal(terminationError.operation, "input-stream-ended");
        } else {
          assert.equal(notifications.length, 0);
          assert.equal(terminationError.operation, "decode-wire-message");
        }
      }),
    );

    const lineLimitCases = [
      ["accepts exact UTF-8 byte limit", 128, true] as const,
      ["rejects limit + 1 byte after delivering preceding frame", 129, false] as const,
    ] as const;

    it.effect.each(lineLimitCases)("line length boundary: %s", ([, bytes, shouldSucceed]) =>
      Effect.gen(function* () {
        const limit = 128;
        const fixture = yield* makeInMemoryClient({ maxIncomingMessageBytes: limit });
        const targetLine = buildSizedDeltaLine(bytes);

        if (shouldSucceed) {
          const collectedFiber = yield* fixture.client.notifications.pipe(
            Stream.take(1),
            Stream.runCollect,
            Effect.forkChild,
          );
          yield* Queue.offer(fixture.input, textEncoder.encode(`${targetLine}\n`));
          const collected = yield* withLiveTimeout(
            Fiber.join(collectedFiber),
            "exact-limit notification",
          );
          assert.equal(collected.length, 1);
          assert.equal(collected[0]?.method, "item/agentMessage/delta");
          return;
        }

        const precedingNotification = {
          method: "warning",
          params: { message: "before-oversized-frame" },
        } as const;
        const collectedFiber = yield* fixture.client.notifications.pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );
        const terminationFiber = yield* Effect.flip(fixture.client.awaitTermination).pipe(
          Effect.forkChild,
        );

        yield* Queue.offer(
          fixture.input,
          textEncoder.encode(`${JSON.stringify(precedingNotification)}\n${targetLine}\n`),
        );

        const delivered = yield* withLiveTimeout(
          Fiber.join(collectedFiber),
          "preceding frame before oversized line",
        );
        assert.deepEqual([...delivered], [precedingNotification]);

        yield* Effect.yieldNow;
        yield* TestClock.adjust("300 millis");

        const terminationError = yield* withLiveTimeout(
          Fiber.join(terminationFiber),
          "oversized line failure",
        );
        vitestAssert.instanceOf(terminationError, CodexAppServerProtocolError);
        assert.equal(terminationError.operation, "read-input-stream");
      }),
    );

    it.effect(
      "cancellation boundary: late response for interrupted request A does not taint subsequent request B",
      () =>
        Effect.gen(function* () {
          const fixture = yield* makeInMemoryClient();

          const fiberA = yield* fixture.client
            .request("initialize", {
              clientInfo: { name: "workloom-cancel-test", version: "0.0.1" },
            })
            .pipe(Effect.forkChild);

          const reqA = yield* withLiveTimeout(Queue.take(fixture.outgoing), "cancelled request A");
          yield* Fiber.interrupt(fiberA);
          const exitA = yield* Fiber.await(fiberA);
          assert.equal(exitA._tag, "Failure");

          const fiberB = yield* fixture.client.request("account/read", {}).pipe(Effect.forkChild);
          const reqB = yield* withLiveTimeout(Queue.take(fixture.outgoing), "subsequent request B");
          assert.notEqual(reqA.id, reqB.id);

          yield* fixture.sendJsonl({
            id: reqA.id,
            result: {
              userAgent: "late-response-for-cancelled-A",
              codexHome: "/tmp/stale",
              platformFamily: "unix",
              platformOs: "linux",
            },
          });

          const expectedB = {
            account: { type: "apiKey" as const },
            requiresOpenaiAuth: false,
          };
          yield* fixture.sendJsonl({
            id: reqB.id,
            result: expectedB,
          });

          const resultB = yield* withLiveTimeout(Fiber.join(fiberB), "subsequent response B");
          assert.deepEqual(resultB, expectedB);
        }),
    );

    it.effect(
      "stdin write failure while stdout remains open fails pending request with write-output-stream",
      () =>
        Effect.gen(function* () {
          const writeError = PlatformError.systemError({
            _tag: "BadResource",
            module: "ChildProcess",
            method: "stdin",
            syscall: "write",
            description: "EPIPE",
          });
          const fixture = yield* makeInMemoryClient(
            {},
            {
              stdin: Sink.fail(writeError),
            },
          );

          const requestFiber = yield* Effect.flip(
            fixture.client.request("account/read", {}),
          ).pipe(Effect.forkChild);

          yield* Effect.yieldNow;
          yield* TestClock.adjust("300 millis");

          const requestError = yield* withLiveTimeout(
            Fiber.join(requestFiber),
            "stdin write failure error",
          );
          vitestAssert.instanceOf(requestError, CodexAppServerProtocolError);
          assert.equal(requestError.operation, "write-output-stream");
        }),
    );

    it.effect(
      "peer exit after reading two pending requests settles both callers and rejects subsequent requests with the published error",
      () =>
        Effect.gen(function* () {
          const fixture = yield* makeInMemoryClient();

          const fiberA = yield* Effect.flip(
            fixture.client.request("initialize", {
              clientInfo: { name: "workloom-exit-test", version: "0.0.1" },
            }),
          ).pipe(Effect.forkChild);
          const fiberB = yield* Effect.flip(fixture.client.request("account/read", {})).pipe(
            Effect.forkChild,
          );

          yield* withLiveTimeout(Queue.take(fixture.outgoing), "first request before exit");
          yield* withLiveTimeout(Queue.take(fixture.outgoing), "second request before exit");

          yield* fixture.exitWith(42);
          yield* fixture.endInput;
          yield* Effect.yieldNow;
          yield* TestClock.adjust("300 millis");

          const errorA = yield* withLiveTimeout(Fiber.join(fiberA), "pending request A exit");
          const errorB = yield* withLiveTimeout(Fiber.join(fiberB), "pending request B exit");
          const afterCloseError = yield* withLiveTimeout(
            Effect.flip(fixture.client.request("config/read", {})),
            "post-exit request error",
          );

          for (const err of [errorA, errorB, afterCloseError]) {
            vitestAssert.instanceOf(err, CodexAppServerProcessExitedError);
            assert.equal(err.code, 42);
          }
        }),
    );

    const serverRequestAutoReplyCases = [
      {
        name: "succeeds and replies with result",
        handler: () => Effect.succeed({ decision: "accept" }),
        expectedReply: {
          id: "srv-auto-1",
          result: { decision: "accept" },
        },
      },
      {
        name: "maps CodexAppServerRequestError via toJsonRpcError",
        handler: () =>
          Effect.fail(
            new CodexAppServerRequestError({
              code: -32010,
              errorMessage: "Approval denied by policy",
              data: { reason: "policy" },
            }),
          ),
        expectedReply: {
          id: "srv-auto-1",
          error: {
            code: -32010,
            message: "Approval denied by policy",
            data: { reason: "policy" },
          },
        },
      },
      {
        name: "maps non-request CodexAppServerError to JSON-RPC internal error -32603",
        handler: () =>
          Effect.fail(
            new CodexAppServerProtocolError({
              operation: "route-wire-message",
            }),
          ),
        expectedReply: {
          id: "srv-auto-1",
          error: {
            code: -32603,
            message: "Codex App Server protocol operation 'route-wire-message' failed.",
          },
        },
      },
    ] as const;

    it.effect.each(serverRequestAutoReplyCases)(
      "onServerRequest auto-reply: $name",
      ({ handler, expectedReply }) =>
        Effect.gen(function* () {
          const fixture = yield* makeInMemoryClient({
            onServerRequest: handler,
          });

          const observedFiber = yield* fixture.client.serverRequests.pipe(
            Stream.take(1),
            Stream.runCollect,
            Effect.forkChild,
          );

          yield* fixture.sendJsonl({
            id: "srv-auto-1",
            method: "item/commandExecution/requestApproval",
            params: {
              threadId: "thread-1",
              turnId: "turn-1",
              itemId: "item-1",
            },
          });

          const observed = yield* withLiveTimeout(
            Fiber.join(observedFiber),
            "published server request",
          );
          assert.equal(observed.length, 1);
          assert.equal(observed[0]?.id, "srv-auto-1");

          const reply = yield* withLiveTimeout(
            Queue.take(fixture.outgoing),
            "auto-replied outgoing message",
          );
          assert.deepEqual(reply, expectedReply);
        }),
    );
  });
});
