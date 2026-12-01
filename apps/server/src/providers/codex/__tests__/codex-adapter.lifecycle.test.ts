import { assert, describe, expect, it } from "@effect/vitest";
import { ProviderSessionError } from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as PlatformError from "effect/PlatformError";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import {
  collectEventsUntil,
  makeFakeCodexHarness,
  makeOpenInput,
  openReadySession,
  takeOutgoingRequest,
} from "./codex-adapter.testkit.ts";
import { withLiveTimeout } from "./fake-process.testkit.ts";

describe("CodexAdapter: selection transition and spawn options", () => {
  it.effect("applies model and option changes in place and reopens across instances", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const plan = harness.adapter.planSelectionTransition;
      assert(plan !== undefined);

      const sameUndefinedVsEmpty = yield* plan({
        current: { instanceId: "codex-default", model: "test-model-a" },
        requested: { instanceId: "codex-default", model: "test-model-a", options: [] },
      });
      expect(sameUndefinedVsEmpty).toStrictEqual({ kind: "unchanged" });

      const sameOptions = yield* plan({
        current: {
          instanceId: "codex-default",
          model: "test-model-a",
          options: [{ id: "reasoningEffort", value: "high" }],
        },
        requested: {
          instanceId: "codex-default",
          model: "test-model-a",
          options: [{ id: "reasoningEffort", value: "high" }],
        },
      });
      expect(sameOptions).toStrictEqual({ kind: "unchanged" });

      const changedModel = yield* plan({
        current: { instanceId: "codex-default", model: "test-model-a" },
        requested: { instanceId: "codex-default", model: "test-model-b" },
      });
      expect(changedModel).toStrictEqual({ kind: "apply-in-place" });

      const changedInstance = yield* plan({
        current: { instanceId: "codex-default", model: "test-model-a" },
        requested: { instanceId: "codex-alt", model: "test-model-a" },
      });
      expect(changedInstance).toStrictEqual({ kind: "reopen-session" });

      const changedOption = yield* plan({
        current: {
          instanceId: "codex-default",
          model: "test-model-a",
          options: [{ id: "reasoningEffort", value: "low" }],
        },
        requested: {
          instanceId: "codex-default",
          model: "test-model-a",
          options: [{ id: "reasoningEffort", value: "high" }],
        },
      });
      expect(changedOption).toStrictEqual({ kind: "apply-in-place" });
    }),
  );

  it.effect("passes binaryPath, tokenized launchArgs, cwd, CODEX_HOME, and env to spawner", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness({
        settings: {
          binaryPath: "/custom/bin/codex",
          homePath: "/custom/codex-home",
          launchArgs: `  --profile 'my profile' --note "hello \\"world\\"" --flag\\ value  `,
        },
        env: { CUSTOM_FLAG: "1" },
      });

      yield* harness.adapter.openSession(
        makeOpenInput({ policy: { cwd: "/workspace/project-a" } }),
      );

      expect(harness.commands.length).toBe(1);
      const cmd = harness.commands[0];
      assert(cmd !== undefined && cmd._tag === "StandardCommand");
      expect(cmd.command).toBe("/custom/bin/codex");
      expect(cmd.args).toStrictEqual([
        "app-server",
        "-c",
        "thread_unload_delay_secs=0",
        "--profile",
        "my profile",
        "--note",
        'hello "world"',
        "--flag value",
      ]);
      expect(cmd.options.cwd).toBe("/workspace/project-a");
      expect(cmd.options.extendEnv).toBe(false);
      expect(cmd.options.env?.CODEX_HOME).toBe("/custom/codex-home");
      expect(cmd.options.env?.CUSTOM_FLAG).toBe("1");
    }),
  );

  it.effect("does not overwrite CODEX_HOME when homePath is empty", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness({
        settings: { homePath: "" },
        env: { CODEX_HOME: "/from-env" },
      });

      yield* harness.adapter.openSession(makeOpenInput());

      const cmd = harness.commands[0];
      assert(cmd !== undefined && cmd._tag === "StandardCommand");
      expect(cmd.command).toBe("codex");
      expect(cmd.options.env?.CODEX_HOME).toBe("/from-env");
    }),
  );
});

describe("CodexAdapter: session handshake, lifecycle, and error mapping", () => {
  it.effect("performs initialize + initialized handshake, emits ready, and closes cleanly", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness({
        clientInfo: { name: "custom-app", title: "Custom App", version: "1.2.3" },
      });

      const sessionScope = yield* Scope.make();
      yield* Effect.addFinalizer(() => Scope.close(sessionScope, Exit.void));

      const runtime = yield* harness.adapter
        .openSession(makeOpenInput())
        .pipe(Scope.provide(sessionScope));

      const initReq = yield* takeOutgoingRequest(harness, "initialize");
      const initNotif = yield* takeOutgoingRequest(harness, "initialized");

      expect(initReq.params).toStrictEqual({
        clientInfo: { name: "custom-app", title: "Custom App", version: "1.2.3" },
        capabilities: { experimentalApi: true },
      });
      expect(initNotif.id).toBeUndefined();

      const sub = yield* runtime.subscribeEvents();
      const allEventsFiber = yield* sub.events.pipe(Stream.runCollect, Effect.forkChild);

      yield* Scope.close(sessionScope, Exit.void);

      const events = yield* withLiveTimeout(Fiber.join(allEventsFiber), "session lifecycle events");
      expect(events.map((e) => (e.type === "session.updated" ? e.status : e.type))).toStrictEqual([
        "ready",
        "closing",
      ]);
    }),
  );

  it.effect("maps spawn, RPC, and protocol errors to ProviderSessionError", () =>
    Effect.gen(function* () {
      const spawnFailHarness = yield* makeFakeCodexHarness({
        spawnError: PlatformError.systemError({
          _tag: "NotFound",
          module: "ChildProcess",
          method: "spawn",
          syscall: "spawn",
          description: "ENOENT",
        }),
      });
      const spawnErr = yield* Effect.flip(spawnFailHarness.adapter.openSession(makeOpenInput()));
      assert.instanceOf(spawnErr, ProviderSessionError);
      expect(spawnErr.code).toBe("codex.spawn_failed");

      const rpcFailHarness = yield* makeFakeCodexHarness({
        handlers: {
          initialize: () =>
            Effect.succeed({ kind: "error", code: -32602, message: "Bad clientInfo" }),
        },
      });
      const rpcErr = yield* Effect.flip(rpcFailHarness.adapter.openSession(makeOpenInput()));
      assert.instanceOf(rpcErr, ProviderSessionError);
      expect(rpcErr.code).toBe("codex.rpc.-32602");

      const protocolFailHarness = yield* makeFakeCodexHarness({
        handlers: {
          "thread/start": () => Effect.succeed({ kind: "ignore" }),
        },
      });
      const runtime = yield* openReadySession(protocolFailHarness);
      const threadFiber = yield* Effect.flip(
        runtime.ensureThread({ threadId: "app-thread-1" }),
      ).pipe(Effect.forkChild);
      yield* takeOutgoingRequest(protocolFailHarness, "thread/start");
      yield* protocolFailHarness.sendRaw("{not-valid-json\n");
      yield* Effect.yieldNow;
      // No exit code arrives, so client waits EXIT_STATUS_GRACE (250ms) before falling back to protocol error.
      yield* TestClock.adjust("300 millis");
      const protocolErr = yield* withLiveTimeout(Fiber.join(threadFiber), "protocol error");
      assert.instanceOf(protocolErr, ProviderSessionError);
      expect(protocolErr.code).toMatch(/^codex\.protocol\./);
    }),
  );

  it.effect("fails active and late event subscribers when child process exits unexpectedly", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const sub1 = yield* runtime.subscribeEvents();
      const sub2 = yield* runtime.subscribeEvents();

      const sub1StreamFiber = yield* Effect.flip(
        collectEventsUntil(sub1.events, () => false),
      ).pipe(Effect.forkChild);
      const sub2StreamFiber = yield* Effect.flip(sub2.events.pipe(Stream.runDrain)).pipe(
        Effect.forkChild,
      );

      yield* harness.exitWith(17);
      yield* harness.endInput;

      const sub1Err = yield* withLiveTimeout(
        Fiber.join(sub1StreamFiber),
        "first subscriber failure",
      );
      const sub2Err = yield* withLiveTimeout(
        Fiber.join(sub2StreamFiber),
        "second subscriber failure",
      );

      assert.instanceOf(sub1Err, ProviderSessionError);
      assert.instanceOf(sub2Err, ProviderSessionError);
      expect(sub1Err.code).toBe("codex.process_exited");
      expect(sub2Err.code).toBe("codex.process_exited");

      const lateSub = yield* runtime.subscribeEvents();
      const lateErr = yield* withLiveTimeout(
        Effect.flip(lateSub.events.pipe(Stream.runDrain)),
        "late subscriber failure",
      );
      assert.instanceOf(lateErr, ProviderSessionError);
      expect(lateErr.code).toBe("codex.process_exited");
    }),
  );
});
