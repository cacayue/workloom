import { assert, describe, expect, it } from "@effect/vitest";
import type { RuntimeMode } from "@workloom/contracts";
import type { ProviderSessionError, ProviderSessionEvent } from "@workloom/provider-core";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import {
  WIRE_TS_MS,
  collectEventsUntil,
  makeFakeCodexHarness,
  makeOpenInput,
  openReadySession,
  startTestTurn,
  takeOutgoingRequest,
  type RpcHandlerResult,
} from "./codex-adapter.testkit.ts";
import { withLiveTimeout } from "./fake-process.testkit.ts";

describe("CodexAdapter: runtime policy, thread/turn lifecycle, and streaming notifications", () => {
  const modeCases: ReadonlyArray<{
    readonly mode: RuntimeMode;
    readonly approvalPolicy: string;
    readonly sandbox: string;
    readonly sandboxPolicyType: string;
  }> = [
    {
      mode: "approval-required",
      approvalPolicy: "untrusted",
      sandbox: "read-only",
      sandboxPolicyType: "readOnly",
    },
    {
      mode: "auto-accept-edits",
      approvalPolicy: "on-request",
      sandbox: "workspace-write",
      sandboxPolicyType: "workspaceWrite",
    },
    {
      mode: "auto",
      approvalPolicy: "on-request",
      sandbox: "workspace-write",
      sandboxPolicyType: "workspaceWrite",
    },
    {
      mode: "full-access",
      approvalPolicy: "never",
      sandbox: "danger-full-access",
      sandboxPolicyType: "dangerFullAccess",
    },
  ];

  it.effect.each(modeCases)(
    "maps runtimeMode=$mode into thread/start, thread/resume, and turn/start",
    ({ mode, approvalPolicy, sandbox, sandboxPolicyType }) =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(
          harness,
          makeOpenInput({
            selection: {
              instanceId: "codex-default",
              model: "test-model-a",
              options: [{ id: "reasoningEffort", value: "high" }],
            },
            policy: { runtimeMode: mode, cwd: "/repo/app" },
          }),
        );

        const provThreadId = yield* runtime.ensureThread({ threadId: "thread-1" });
        expect(provThreadId).toBe("prov-thread-1");
        const startThreadReq = yield* takeOutgoingRequest(harness, "thread/start");
        expect(startThreadReq.params).toStrictEqual({
          developerInstructions: expect.stringContaining("Do not use sandbox:/mnt/data/ links"),
          cwd: "/repo/app",
          model: "test-model-a",
          approvalPolicy,
          sandbox,
        });

        yield* runtime.resumeThread({
          threadId: "thread-1",
          providerThreadId: provThreadId,
        });
        const resumeReq = yield* takeOutgoingRequest(harness, "thread/resume");
        expect(resumeReq.params).toStrictEqual({
          threadId: "prov-thread-1",
          developerInstructions: expect.stringContaining("Do not use sandbox:/mnt/data/ links"),
          cwd: "/repo/app",
          model: "test-model-a",
          approvalPolicy,
          sandbox,
        });

        const provTurnId = yield* runtime.startTurn({
          threadId: "thread-1",
          providerThreadId: provThreadId,
          runId: "run-1",
          attemptId: "attempt-1",
          prompt: "hello codex",
        });
        expect(provTurnId).toBe("prov-turn-1");
        const startTurnReq = yield* takeOutgoingRequest(harness, "turn/start");
        expect(startTurnReq.params).toStrictEqual({
          threadId: "prov-thread-1",
          input: [{ type: "text", text: "hello codex" }],
          model: "test-model-a",
          cwd: "/repo/app",
          approvalPolicy,
          sandboxPolicy: { type: sandboxPolicyType },
          effort: "high",
        });
      }),
  );

  it.effect("does not drop turn/started when it arrives before turn/start RPC response", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness({
        handlers: {
          "turn/start": (_frame, ctx) =>
            Effect.gen(function* () {
              // Emit turn/started BEFORE replying to turn/start
              yield* ctx
                .sendJsonl({
                  method: "turn/started",
                  params: {
                    threadId: "prov-thread-1",
                    turn: { id: "prov-turn-early", status: "inProgress", items: [] },
                  },
                })
                .pipe(Effect.ignore);
              return {
                kind: "result",
                value: {
                  turn: { id: "prov-turn-early", status: "inProgress", items: [] },
                },
              } satisfies RpcHandlerResult;
            }),
        },
      });

      const runtime = yield* openReadySession(harness);
      const provThreadId = yield* runtime.ensureThread({ threadId: "thread-early" });
      yield* takeOutgoingRequest(harness, "thread/start");

      const sub = yield* runtime.subscribeEvents();
      const collectedFiber = yield* collectEventsUntil(sub.events, (items) =>
        items.some((e) => e.type === "turn.started"),
      ).pipe(Effect.forkChild);

      const provTurnId = yield* runtime.startTurn({
        threadId: "thread-early",
        providerThreadId: provThreadId,
        runId: "run-early",
        attemptId: "attempt-early",
        prompt: "race test",
      });
      yield* takeOutgoingRequest(harness, "turn/start");
      expect(provTurnId).toBe("prov-turn-early");

      const events = yield* withLiveTimeout(Fiber.join(collectedFiber), "early turn.started");
      const started = events.find((e) => e.type === "turn.started");
      assert(started !== undefined && started.type === "turn.started");
      expect(started.providerTurnId).toBe("prov-turn-early");
      expect(started.providerThreadId).toBe(provThreadId);
      expect(started.threadId).toBe("thread-early");
      expect(started.runId).toBe("run-early");
      expect(started.attemptId).toBe("attempt-early");
    }),
  );

  const startStreamingTurn = () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
        harness,
        runtime,
        {
          threadId: "thread-stream",
          runId: "run-stream",
          attemptId: "attempt-stream",
          prompt: "stream notifications",
        },
      );

      const sub = yield* runtime.subscribeEvents();
      const eventsFiber = yield* collectEventsUntil(sub.events, (items) =>
        items.some((e) => e.type === "turn.terminal"),
      ).pipe(Effect.forkChild);

      yield* harness.sendJsonl({
        method: "turn/started",
        params: {
          threadId: provThreadId,
          turn: { id: provTurnId, status: "inProgress", items: [] },
        },
      });
      return { harness, provThreadId, provTurnId, eventsFiber };
    });

  it.effect("assembles streamed text deltas and replaces them with the final message", () =>
    Effect.gen(function* () {
      const { harness, provThreadId, provTurnId, eventsFiber } = yield* startStreamingTurn();

      yield* harness.sendJsonl({
        method: "item/agentMessage/delta",
        params: { threadId: provThreadId, turnId: provTurnId, itemId: "msg-1", delta: "Hello, " },
      });
      yield* harness.sendJsonl({
        method: "item/agentMessage/delta",
        params: { threadId: provThreadId, turnId: provTurnId, itemId: "msg-1", delta: "world!" },
      });
      yield* harness.sendJsonl({
        method: "item/completed",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          completedAtMs: WIRE_TS_MS,
          item: { id: "msg-1", type: "agentMessage", text: "Hello, world! Final." },
        },
      });
      yield* harness.sendJsonl({
        method: "turn/completed",
        params: {
          threadId: provThreadId,
          turn: { id: provTurnId, status: "completed", items: [] },
        },
      });

      const events = yield* withLiveTimeout(Fiber.join(eventsFiber), "streamed messages");
      const messageEvents = events.filter((e) => e.type === "message.updated");
      expect(messageEvents.map((e) => e.message.text)).toStrictEqual([
        "Hello, ",
        "Hello, world!",
        "Hello, world! Final.",
      ]);
      for (const msgEvent of messageEvents) {
        expect(msgEvent.threadId).toBe("thread-stream");
        expect(msgEvent.providerThreadId).toBe(provThreadId);
        expect(msgEvent.runId).toBe("run-stream");
        expect(msgEvent.attemptId).toBe("attempt-stream");
        expect(msgEvent.providerTurnId).toBe(provTurnId);
      }
    }),
  );

  it.effect("translates command output and tool lifecycle statuses", () =>
    Effect.gen(function* () {
      const { harness, provThreadId, provTurnId, eventsFiber } = yield* startStreamingTurn();

      yield* harness.sendJsonl({
        method: "item/commandExecution/outputDelta",
        params: { threadId: provThreadId, turnId: provTurnId, itemId: "cmd-1", delta: "ok\n" },
      });
      yield* harness.sendJsonl({
        method: "item/started",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          startedAtMs: WIRE_TS_MS,
          item: {
            id: "cmd-1",
            type: "commandExecution",
            command: "ls -la",
            cwd: "/tmp/workloom-test",
            commandActions: [],
            status: "inProgress",
          },
        },
      });
      yield* harness.sendJsonl({
        method: "item/completed",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          completedAtMs: WIRE_TS_MS,
          item: {
            id: "cmd-1",
            type: "commandExecution",
            command: "ls -la",
            cwd: "/tmp/workloom-test",
            commandActions: [],
            status: "declined",
          },
        },
      });
      yield* harness.sendJsonl({
        method: "item/completed",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          completedAtMs: WIRE_TS_MS,
          item: { id: "fc-1", type: "fileChange", changes: [], status: "completed" },
        },
      });
      yield* harness.sendJsonl({
        method: "item/completed",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          completedAtMs: WIRE_TS_MS,
          item: {
            id: "mcp-1",
            type: "mcpToolCall",
            server: "docs",
            tool: "search_docs",
            arguments: {},
            status: "failed",
          },
        },
      });
      yield* harness.sendJsonl({
        method: "turn/completed",
        params: {
          threadId: provThreadId,
          turn: { id: provTurnId, status: "completed", items: [] },
        },
      });

      const events = yield* withLiveTimeout(
        Fiber.join(eventsFiber),
        "command output and tool statuses",
      );
      const cmdOut = events.find((e) => e.type === "command_output.delta");
      assert(cmdOut !== undefined && cmdOut.type === "command_output.delta");
      expect(cmdOut.threadId).toBe("thread-stream");
      expect(cmdOut.runId).toBe("run-stream");
      expect(cmdOut.providerTurnId).toBe(provTurnId);
      expect(cmdOut.toolCallId).toBe("cmd-1");
      expect(cmdOut.stream).toBe("stdout");
      expect(cmdOut.delta).toBe("ok\n");

      const toolCalls = events
        .filter((e) => e.type === "tool_call.updated")
        .map((e) => ({
          id: e.toolCall.toolCallId,
          name: e.toolCall.name,
          status: e.toolCall.status,
          runId: e.runId,
          providerTurnId: e.providerTurnId,
        }));
      expect(toolCalls).toStrictEqual([
        {
          id: "cmd-1",
          name: "ls -la",
          status: "running",
          runId: "run-stream",
          providerTurnId: provTurnId,
        },
        {
          id: "cmd-1",
          name: "ls -la",
          status: "failed",
          runId: "run-stream",
          providerTurnId: provTurnId,
        },
        {
          id: "fc-1",
          name: "fileChange",
          status: "completed",
          runId: "run-stream",
          providerTurnId: provTurnId,
        },
        {
          id: "mcp-1",
          name: "search_docs",
          status: "failed",
          runId: "run-stream",
          providerTurnId: provTurnId,
        },
      ]);
    }),
  );

  it.effect("ignores retryable errors and unknown notifications before completing the turn", () =>
    Effect.gen(function* () {
      const { harness, provThreadId, provTurnId, eventsFiber } = yield* startStreamingTurn();

      yield* harness.sendJsonl({
        method: "error",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          willRetry: true,
          error: { message: "transient" },
        },
      });
      yield* harness.sendJsonl({
        method: "custom/unknownNotification",
        params: { foo: "bar" },
      });
      yield* harness.sendJsonl({
        method: "turn/completed",
        params: {
          threadId: provThreadId,
          turn: { id: provTurnId, status: "completed", items: [] },
        },
      });

      const events = yield* withLiveTimeout(
        Fiber.join(eventsFiber),
        "completion after ignored notifications",
      );
      const terminals = events.filter((e) => e.type === "turn.terminal");
      expect(terminals.length).toBe(1);
      expect(terminals[0]?.status).toBe("completed");
      const turnStart = events.findIndex((event) => event.type === "turn.started");
      expect(events.slice(turnStart).map((event) => event.type)).toStrictEqual([
        "turn.started",
        "turn.terminal",
      ]);
    }),
  );

  const terminalCases: ReadonlyArray<{
    readonly codexStatus: "completed" | "failed" | "interrupted";
    readonly expectedStatus: "completed" | "failed" | "interrupted";
    readonly codexError?: { readonly message: string; readonly codexErrorInfo?: string };
    readonly expectedError?: { readonly message: string; readonly code?: string };
  }> = [
    {
      codexStatus: "completed",
      expectedStatus: "completed",
    },
    {
      codexStatus: "failed",
      expectedStatus: "failed",
      codexError: { message: "boom", codexErrorInfo: "usageLimitExceeded" },
      expectedError: { message: "boom", code: "usageLimitExceeded" },
    },
    {
      codexStatus: "interrupted",
      expectedStatus: "interrupted",
    },
  ];

  it.effect.each(terminalCases)(
    "maps turn/completed status=$codexStatus to turn.terminal with turn correlation",
    ({ codexStatus, expectedStatus, codexError, expectedError }) =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
          harness,
          runtime,
          {
            threadId: `thread-${codexStatus}`,
            runId: `run-${codexStatus}`,
            attemptId: `attempt-${codexStatus}`,
            prompt: `terminal ${codexStatus}`,
          },
        );

        const sub = yield* runtime.subscribeEvents();
        const eventsFiber = yield* collectEventsUntil(sub.events, (items) =>
          items.some((e) => e.type === "turn.terminal"),
        ).pipe(Effect.forkChild);

        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: {
              id: provTurnId,
              status: codexStatus,
              items: [],
              ...(codexError === undefined ? {} : { error: codexError }),
            },
          },
        });

        const events = yield* withLiveTimeout(
          Fiber.join(eventsFiber),
          `turn.terminal (${codexStatus})`,
        );
        const terminal = events.find((e) => e.type === "turn.terminal");
        assert(terminal !== undefined && terminal.type === "turn.terminal");
        expect(terminal.status).toBe(expectedStatus);
        expect(terminal.threadId).toBe(`thread-${codexStatus}`);
        expect(terminal.providerThreadId).toBe(provThreadId);
        expect(terminal.runId).toBe(`run-${codexStatus}`);
        expect(terminal.attemptId).toBe(`attempt-${codexStatus}`);
        expect(terminal.providerTurnId).toBe(provTurnId);
        if (expectedError !== undefined) {
          expect(terminal.status).toBe("failed");
          if (terminal.status === "failed") {
            expect(terminal.error).toStrictEqual(expectedError);
          }
        }
      }),
  );

  it.effect(
    "sends turn/interrupt and emits interrupted turn.terminal only when turn/completed arrives",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
          harness,
          runtime,
          {
            threadId: "thread-interrupt",
            runId: "run-interrupt",
            attemptId: "attempt-interrupt",
            prompt: "interrupt me",
          },
        );

        const received: Array<ProviderSessionEvent> = [];
        const startedSeen = yield* Deferred.make<void, ProviderSessionError>();
        const terminalSeen = yield* Deferred.make<void, ProviderSessionError>();
        const sub = yield* runtime.subscribeEvents();
        const collector = yield* sub.events.pipe(
          Stream.runForEach((event) =>
            Effect.sync(() => {
              received.push(event);
            }).pipe(
              Effect.andThen(
                event.type === "turn.started"
                  ? Deferred.succeed(startedSeen, undefined).pipe(Effect.ignore)
                  : event.type === "turn.terminal"
                    ? Deferred.succeed(terminalSeen, undefined).pipe(Effect.ignore)
                    : Effect.void,
              ),
            ),
          ),
          Effect.catch((error) =>
            Deferred.fail(startedSeen, error).pipe(
              Effect.andThen(Deferred.fail(terminalSeen, error)),
              Effect.ignore,
            ),
          ),
          Effect.forkChild,
        );

        yield* harness.sendJsonl({
          method: "turn/started",
          params: {
            threadId: provThreadId,
            turn: { id: provTurnId, status: "inProgress", items: [] },
          },
        });
        yield* withLiveTimeout(Deferred.await(startedSeen), "turn.started before interrupt");

        yield* runtime.interruptTurn({
          threadId: "thread-interrupt",
          providerThreadId: provThreadId,
          runId: "run-interrupt",
          attemptId: "attempt-interrupt",
          providerTurnId: provTurnId,
        });
        const interruptReq = yield* takeOutgoingRequest(harness, "turn/interrupt");
        expect(interruptReq.params).toStrictEqual({
          threadId: provThreadId,
          turnId: provTurnId,
        });

        // turn/interrupt RPC success must not synthesize turn.terminal before turn/completed arrives
        yield* Effect.yieldNow;
        expect(received.some((e) => e.type === "turn.terminal")).toBe(false);

        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: provTurnId, status: "interrupted", items: [] },
          },
        });
        yield* withLiveTimeout(Deferred.await(terminalSeen), "interrupted turn.terminal");
        yield* Fiber.interrupt(collector);

        const terminal = received.find((e) => e.type === "turn.terminal");
        assert(terminal !== undefined && terminal.type === "turn.terminal");
        expect(terminal.status).toBe("interrupted");
        expect(terminal.threadId).toBe("thread-interrupt");
        expect(terminal.providerThreadId).toBe(provThreadId);
        expect(terminal.runId).toBe("run-interrupt");
        expect(terminal.attemptId).toBe("attempt-interrupt");
        expect(terminal.providerTurnId).toBe(provTurnId);
      }),
  );

  it.effect("emits failed turn.terminal on non-retryable error notification", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
        harness,
        runtime,
        {
          threadId: "thread-err",
          runId: "run-err",
          attemptId: "attempt-err",
          prompt: "fail via error notif",
        },
      );

      const sub = yield* runtime.subscribeEvents();
      const eventsFiber = yield* collectEventsUntil(sub.events, (items) =>
        items.some((e) => e.type === "turn.terminal"),
      ).pipe(Effect.forkChild);

      yield* harness.sendJsonl({
        method: "error",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          willRetry: false,
          error: { message: "fatal failure", codexErrorInfo: "contextWindowExceeded" },
        },
      });

      const events = yield* withLiveTimeout(Fiber.join(eventsFiber), "non-retryable error");
      const terminal = events.find((e) => e.type === "turn.terminal");
      assert(terminal !== undefined && terminal.type === "turn.terminal");
      expect(terminal.status).toBe("failed");
      expect(terminal.threadId).toBe("thread-err");
      expect(terminal.providerThreadId).toBe(provThreadId);
      expect(terminal.runId).toBe("run-err");
      expect(terminal.attemptId).toBe("attempt-err");
      expect(terminal.providerTurnId).toBe(provTurnId);
      if (terminal.status === "failed") {
        expect(terminal.error).toStrictEqual({
          message: "fatal failure",
          code: "contextWindowExceeded",
        });
      }
    }),
  );

  it.effect(
    "does not reactivate a turn when turn/completed arrives before turn/start RPC response",
    () =>
      Effect.gen(function* () {
        let turnStartCount = 0;
        const harness = yield* makeFakeCodexHarness({
          handlers: {
            "turn/start": (_frame, ctx) =>
              Effect.gen(function* () {
                turnStartCount += 1;
                if (turnStartCount === 1) {
                  yield* ctx
                    .sendJsonl({
                      method: "turn/started",
                      params: {
                        threadId: "prov-thread-1",
                        turn: { id: "prov-turn-early-done", status: "inProgress", items: [] },
                      },
                    })
                    .pipe(Effect.ignore);
                  yield* ctx
                    .sendJsonl({
                      method: "turn/completed",
                      params: {
                        threadId: "prov-thread-1",
                        turn: { id: "prov-turn-early-done", status: "completed", items: [] },
                      },
                    })
                    .pipe(Effect.ignore);
                  return {
                    kind: "result",
                    value: {
                      turn: { id: "prov-turn-early-done", status: "inProgress", items: [] },
                    },
                  } satisfies RpcHandlerResult;
                }
                return {
                  kind: "result",
                  value: {
                    turn: { id: "prov-turn-fence", status: "inProgress", items: [] },
                  },
                } satisfies RpcHandlerResult;
              }),
          },
        });

        const runtime = yield* openReadySession(harness);
        const provThreadId = yield* runtime.ensureThread({ threadId: "thread-early-done" });
        yield* takeOutgoingRequest(harness, "thread/start");

        const sub = yield* runtime.subscribeEvents();
        const collectedFiber = yield* collectEventsUntil(sub.events, (items) =>
          items.some(
            (e) => e.type === "turn.terminal" && e.providerTurnId === "prov-turn-fence",
          ),
        ).pipe(Effect.forkChild);

        const firstTurnId = yield* runtime.startTurn({
          threadId: "thread-early-done",
          providerThreadId: provThreadId,
          runId: "run-early-done",
          attemptId: "attempt-early-done",
          prompt: "early completion",
        });
        yield* takeOutgoingRequest(harness, "turn/start");
        expect(firstTurnId).toBe("prov-turn-early-done");

        // Duplicate terminal and late delta after early completion must be ignored even after RPC returns.
        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: "prov-turn-early-done", status: "completed", items: [] },
          },
        });
        yield* harness.sendJsonl({
          method: "item/agentMessage/delta",
          params: {
            threadId: provThreadId,
            turnId: "prov-turn-early-done",
            itemId: "msg-late",
            delta: "should be ignored",
          },
        });

        const fenceTurnId = yield* runtime.startTurn({
          threadId: "thread-early-done",
          providerThreadId: provThreadId,
          runId: "run-fence",
          attemptId: "attempt-fence",
          prompt: "fence turn",
        });
        yield* takeOutgoingRequest(harness, "turn/start");
        expect(fenceTurnId).toBe("prov-turn-fence");

        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: "prov-turn-fence", status: "completed", items: [] },
          },
        });

        const events = yield* withLiveTimeout(Fiber.join(collectedFiber), "early terminal fence");
        const earlyStarted = events.filter(
          (e) => e.type === "turn.started" && e.providerTurnId === "prov-turn-early-done",
        );
        const earlyTerminals = events.filter(
          (e) => e.type === "turn.terminal" && e.providerTurnId === "prov-turn-early-done",
        );
        const earlyMessages = events.filter(
          (e) => e.type === "message.updated" && e.providerTurnId === "prov-turn-early-done",
        );
        expect(earlyStarted).toHaveLength(1);
        expect(earlyTerminals).toHaveLength(1);
        expect(earlyMessages).toHaveLength(0);
      }),
  );

  it.effect(
    "deduplicates repeated terminal notifications and ignores late turn events",
    () =>
      Effect.gen(function* () {
        let turnIndex = 0;
        const harness = yield* makeFakeCodexHarness({
          handlers: {
            "turn/start": () =>
              Effect.sync(() => {
                turnIndex += 1;
                return {
                  kind: "result",
                  value: {
                    turn: { id: `prov-turn-${turnIndex}`, status: "inProgress", items: [] },
                  },
                } satisfies RpcHandlerResult;
              }),
          },
        });

        const runtime = yield* openReadySession(harness);
        const provThreadId = yield* runtime.ensureThread({ threadId: "thread-dup-term" });
        yield* takeOutgoingRequest(harness, "thread/start");

        const sub = yield* runtime.subscribeEvents();
        const collectedFiber = yield* collectEventsUntil(sub.events, (items) =>
          items.some((e) => e.type === "turn.terminal" && e.providerTurnId === "prov-turn-3"),
        ).pipe(Effect.forkChild);

        const turn1 = yield* runtime.startTurn({
          threadId: "thread-dup-term",
          providerThreadId: provThreadId,
          runId: "run-1",
          attemptId: "attempt-1",
          prompt: "turn 1",
        });
        yield* takeOutgoingRequest(harness, "turn/start");

        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: turn1, status: "completed", items: [] },
          },
        });
        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: turn1, status: "completed", items: [] },
          },
        });
        yield* harness.sendJsonl({
          method: "error",
          params: {
            threadId: provThreadId,
            turnId: turn1,
            willRetry: false,
            error: { message: "late error after completion" },
          },
        });
        yield* harness.sendJsonl({
          method: "item/agentMessage/delta",
          params: {
            threadId: provThreadId,
            turnId: turn1,
            itemId: "msg-1",
            delta: "late delta",
          },
        });

        const turn2 = yield* runtime.startTurn({
          threadId: "thread-dup-term",
          providerThreadId: provThreadId,
          runId: "run-2",
          attemptId: "attempt-2",
          prompt: "turn 2",
        });
        yield* takeOutgoingRequest(harness, "turn/start");

        yield* harness.sendJsonl({
          method: "error",
          params: {
            threadId: provThreadId,
            turnId: turn2,
            willRetry: false,
            error: { message: "primary error" },
          },
        });
        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: turn2, status: "failed", items: [] },
          },
        });

        const turn3 = yield* runtime.startTurn({
          threadId: "thread-dup-term",
          providerThreadId: provThreadId,
          runId: "run-3",
          attemptId: "attempt-3",
          prompt: "fence",
        });
        yield* takeOutgoingRequest(harness, "turn/start");

        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: turn3, status: "completed", items: [] },
          },
        });

        const events = yield* withLiveTimeout(
          Fiber.join(collectedFiber),
          "deduplicated terminal events",
        );
        const turn1Terminals = events.filter(
          (e): e is Extract<ProviderSessionEvent, { readonly type: "turn.terminal" }> =>
            e.type === "turn.terminal" && e.providerTurnId === turn1,
        );
        const turn2Terminals = events.filter(
          (e): e is Extract<ProviderSessionEvent, { readonly type: "turn.terminal" }> =>
            e.type === "turn.terminal" && e.providerTurnId === turn2,
        );
        expect(turn1Terminals).toHaveLength(1);
        expect(turn1Terminals[0]?.status).toBe("completed");
        expect(turn2Terminals).toHaveLength(1);
        expect(turn2Terminals[0]?.status).toBe("failed");
        expect(events.some((e) => e.type === "message.updated" && e.providerTurnId === turn1)).toBe(
          false,
        );
      }),
  );

  it.effect(
    "rejects concurrent startTurn on the same providerThreadId without overwriting pending context",
    () =>
      Effect.gen(function* () {
        const releaseFirstStart = yield* Deferred.make<void>();
        let turnStartCount = 0;
        const harness = yield* makeFakeCodexHarness({
          handlers: {
            "turn/start": () =>
              Effect.gen(function* () {
                turnStartCount += 1;
                if (turnStartCount === 1) {
                  yield* Deferred.await(releaseFirstStart);
                  return {
                    kind: "result",
                    value: {
                      turn: { id: "prov-turn-first", status: "inProgress", items: [] },
                    },
                  } satisfies RpcHandlerResult;
                }
                return {
                  kind: "result",
                  value: {
                    turn: { id: "prov-turn-after", status: "inProgress", items: [] },
                  },
                } satisfies RpcHandlerResult;
              }),
          },
        });

        const runtime = yield* openReadySession(harness);
        const provThreadId = yield* runtime.ensureThread({ threadId: "thread-concurrent" });
        yield* takeOutgoingRequest(harness, "thread/start");

        const sub = yield* runtime.subscribeEvents();
        const startedFiber = yield* collectEventsUntil(sub.events, (items) =>
          items.some((e) => e.type === "turn.started"),
        ).pipe(Effect.forkChild);

        const firstStartFiber = yield* runtime
          .startTurn({
            threadId: "thread-concurrent",
            providerThreadId: provThreadId,
            runId: "run-first",
            attemptId: "attempt-first",
            prompt: "first",
          })
          .pipe(Effect.forkChild);

        yield* takeOutgoingRequest(harness, "turn/start");

        const conflictErr = yield* Effect.flip(
          runtime.startTurn({
            threadId: "thread-concurrent",
            providerThreadId: provThreadId,
            runId: "run-second",
            attemptId: "attempt-second",
            prompt: "second",
          }),
        );
        expect(conflictErr.code).toBe("codex.turn_start_conflict");
        expect(turnStartCount).toBe(1);

        yield* Deferred.succeed(releaseFirstStart, undefined);
        const firstTurnId = yield* withLiveTimeout(
          Fiber.join(firstStartFiber),
          "first concurrent startTurn",
        );
        expect(firstTurnId).toBe("prov-turn-first");

        yield* harness.sendJsonl({
          method: "turn/started",
          params: {
            threadId: provThreadId,
            turn: { id: "prov-turn-first", status: "inProgress", items: [] },
          },
        });

        const startedEvents = yield* withLiveTimeout(
          Fiber.join(startedFiber),
          "first turn.started after conflict",
        );
        const started = startedEvents.find((e) => e.type === "turn.started");
        assert(started !== undefined && started.type === "turn.started");
        expect(started.runId).toBe("run-first");
        expect(started.attemptId).toBe("attempt-first");

        // Subsequent startTurn on the same thread succeeds once the in-flight start finishes.
        const nextTurnId = yield* runtime.startTurn({
          threadId: "thread-concurrent",
          providerThreadId: provThreadId,
          runId: "run-after",
          attemptId: "attempt-after",
          prompt: "after",
        });
        yield* takeOutgoingRequest(harness, "turn/start");
        expect(nextTurnId).toBe("prov-turn-after");
      }),
  );
});
