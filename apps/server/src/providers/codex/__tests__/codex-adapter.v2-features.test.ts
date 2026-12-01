import { assert, describe, expect, it } from "@effect/vitest";
import { buildRuntimeInfoBlock } from "@workloom/provider-core";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Logger from "effect/Logger";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import {
  WIRE_TS_MS,
  collectEventsUntil,
  makeFakeCodexHarness,
  makeWireThread,
  makeWireThreadResponse,
  openReadySession,
  startTestTurn,
  takeOutgoingRequest,
  type RpcHandlerResult,
} from "./codex-adapter.testkit.ts";
import { withLiveTimeout } from "./fake-process.testkit.ts";

describe("CodexAdapter: host instructions, reasoning trace, MCP notices, and semantic tool calls", () => {
  it.effect("sends hostInstructions via turn/start.additionalContext without mutating user prompt", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const provThreadId = yield* runtime.ensureThread({ threadId: "thread-inst-1" });
      yield* takeOutgoingRequest(harness, "thread/start");

      const block = buildRuntimeInfoBlock({
        harness: "Codex",
        modelSlug: "gpt-6.2-astra",
        reasoningEffort: "medium",
        runtimeMode: "auto",
      });
      yield* runtime.startTurn({
        threadId: "thread-inst-1",
        providerThreadId: provThreadId,
        runId: "run-inst-1",
        attemptId: "att-inst-1",
        prompt: "What model are you?",
        hostInstructions: [block],
      });

      const turnReq = yield* takeOutgoingRequest(harness, "turn/start");
      expect(turnReq.params).toMatchObject({
        threadId: provThreadId,
        input: [{ type: "text", text: "What model are you?" }],
        additionalContext: {
          runtime_info: { kind: "application", value: block.text },
        },
      });
    }),
  );

  it.effect.each([
    ["rejected additionalContext", "Unknown field: additionalContext"],
    ["ordinary -32602 parameter error", "Invalid model parameter"],
  ] as const)(
    "fails fast without bare-turn retry or thread/resume fallback on %s",
    ([, errorMessage]) =>
      Effect.gen(function* () {
        let turnCalls = 0;
        let resumeCalls = 0;
        const seenTurns: Array<Record<string, unknown>> = [];
        const harness = yield* makeFakeCodexHarness({
          handlers: {
            "turn/start": (frame) =>
              Effect.sync(() => {
                turnCalls += 1;
                seenTurns.push(frame.params as Record<string, unknown>);
                return {
                  kind: "error",
                  code: -32602,
                  message: errorMessage,
                } satisfies RpcHandlerResult;
              }),
            "thread/resume": () =>
              Effect.sync(() => {
                resumeCalls += 1;
                return {
                  kind: "result",
                  value: makeWireThreadResponse(),
                } satisfies RpcHandlerResult;
              }),
          },
        });
        const runtime = yield* openReadySession(harness);
        const provThreadId = yield* runtime.ensureThread({ threadId: "thread-reject" });
        yield* takeOutgoingRequest(harness, "thread/start");

        const block = buildRuntimeInfoBlock({
          harness: "Codex",
          modelSlug: "gpt-6.2-sol",
          runtimeMode: "auto",
        });

        const err1 = yield* Effect.flip(
          runtime.startTurn({
            threadId: "thread-reject",
            providerThreadId: provThreadId,
            runId: "run-1",
            attemptId: "att-1",
            prompt: "first",
            hostInstructions: [block],
          }),
        );
        expect(err1.code).toBe("codex.rpc.-32602");
        expect(err1.dispatchDecision).toBe("rejected");
        expect(turnCalls).toBe(1);
        expect(resumeCalls).toBe(0);
        expect(seenTurns[0]).toMatchObject({
          additionalContext: { runtime_info: { kind: "application", value: block.text } },
        });

        // Subsequent turn still sends additionalContext without any sticky fallback downgrade.
        const err2 = yield* Effect.flip(
          runtime.startTurn({
            threadId: "thread-reject",
            providerThreadId: provThreadId,
            runId: "run-2",
            attemptId: "att-2",
            prompt: "second",
            hostInstructions: [block],
          }),
        );
        expect(err2.code).toBe("codex.rpc.-32602");
        expect(turnCalls).toBe(2);
        expect(resumeCalls).toBe(0);
        expect(seenTurns[1]).toMatchObject({
          additionalContext: { runtime_info: { kind: "application", value: block.text } },
        });
      }),
  );

  it.effect("splits hostInstructions exceeding 4,000 UTF-8 bytes into ordered numbered keys without corrupting multi-byte characters", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const provThreadId = yield* runtime.ensureThread({ threadId: "thread-split" });
      yield* takeOutgoingRequest(harness, "thread/start");

      // Mix 3-byte CJK and 4-byte emoji so byte boundaries do not align with UTF-16 indices.
      const largeText = `${"中".repeat(1_333)}🚀${"文".repeat(1_400)}`;
      expect(Buffer.byteLength(largeText, "utf8")).toBeGreaterThan(8_000);
      const runtimeInfo = buildRuntimeInfoBlock({
        harness: "Codex",
        modelSlug: "gpt-6.2-astra",
        runtimeMode: "auto",
      });

      yield* runtime.startTurn({
        threadId: "thread-split",
        providerThreadId: provThreadId,
        runId: "run-split",
        attemptId: "att-split",
        prompt: "check split",
        hostInstructions: [
          runtimeInfo,
          { key: "workspace_context", kind: "workspace_context", text: largeText },
        ],
      });

      const turnReq = yield* takeOutgoingRequest(harness, "turn/start");
      const additionalContext = (
        turnReq.params as {
          readonly additionalContext: Record<string, { readonly kind: string; readonly value: string }>;
        }
      ).additionalContext;

      expect(additionalContext.runtime_info).toStrictEqual({
        kind: "application",
        value: runtimeInfo.text,
      });
      const splitKeys = Object.keys(additionalContext)
        .filter((key) => key.startsWith("workspace_context_"))
        .sort();
      expect(splitKeys).toStrictEqual([
        "workspace_context_01",
        "workspace_context_02",
        "workspace_context_03",
      ]);
      for (const key of splitKeys) {
        const entry = additionalContext[key]!;
        expect(entry.kind).toBe("application");
        expect(Buffer.byteLength(entry.value, "utf8")).toBeLessThanOrEqual(4_000);
        // Ensure no lone UTF-16 surrogates were created when splitting around 4-byte emoji.
        expect(Buffer.from(entry.value, "utf8").toString("utf8")).toBe(entry.value);
      }
      expect(splitKeys.map((key) => additionalContext[key]!.value).join("")).toBe(largeText);
    }),
  );

  it.effect("aggregates reasoning deltas, caches MCP notices with session-independent noticeId, and normalizes tool calls", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness({
        handlers: {
          "thread/read": () =>
            Effect.succeed({
              kind: "result",
              value: {
                thread: makeWireThread({
                  id: "prov-thread-1",
                  name: "V2 features",
                  turns: [
                    {
                      id: "prov-turn-1",
                      status: "completed",
                      error: null,
                      items: [
                        {
                          id: "r-1",
                          type: "reasoning",
                          summary: ["Checked files"],
                          content: ["Verified git status"],
                        },
                        {
                          id: "fc-1",
                          type: "fileChange",
                          status: "completed",
                          changes: [
                            {
                              path: "src/app.ts",
                              kind: { type: "update", move_path: null },
                              diff: "+line1\n+line2\n-old",
                            },
                          ],
                        },
                      ],
                    },
                  ],
                }),
              },
            } satisfies RpcHandlerResult),
        },
      });
      const runtime = yield* openReadySession(harness);
      const { providerThreadId, providerTurnId } = yield* startTestTurn(harness, runtime, {
        threadId: "thread-v2",
        runId: "run-v2",
        attemptId: "att-v2",
        prompt: "inspect",
      });

      const sub = yield* runtime.subscribeEvents();
      const eventsFiber = yield* collectEventsUntil(
        sub.events,
        (items) =>
          items.some((e) => e.type === "session.notice") &&
          items.some((e) => e.type === "reasoning.updated" && !e.reasoning.streaming) &&
          items.some((e) => e.type === "tool_call.updated" && e.toolCall.actionKind === "edit"),
      ).pipe(Effect.forkChild);

      yield* harness.sendJsonl({
        method: "mcpServer/startupStatus/updated",
        params: {
          threadId: providerThreadId,
          name: "pencil",
          status: "failed",
          error: "No such file",
        },
      });
      yield* harness.sendJsonl({
        method: "item/reasoning/summaryTextDelta",
        params: { threadId: providerThreadId, turnId: providerTurnId, itemId: "r-1", summaryIndex: 0, delta: "Checked " },
      });
      yield* harness.sendJsonl({
        method: "item/reasoning/textDelta",
        params: { threadId: providerThreadId, turnId: providerTurnId, itemId: "r-1", contentIndex: 0, delta: "files" },
      });
      yield* harness.sendJsonl({
        method: "item/completed",
        params: {
          threadId: providerThreadId,
          turnId: providerTurnId,
          completedAtMs: WIRE_TS_MS,
          item: { id: "r-1", type: "reasoning", summary: ["Checked "], content: ["files"] },
        },
      });
      yield* harness.sendJsonl({
        method: "item/completed",
        params: {
          threadId: providerThreadId,
          turnId: providerTurnId,
          completedAtMs: WIRE_TS_MS,
          item: {
            id: "fc-1",
            type: "fileChange",
            status: "completed",
            changes: [
              { path: "src/app.ts", kind: { type: "update", move_path: null }, diff: "+a\n+b\n-c" },
            ],
          },
        },
      });

      const collected = yield* withLiveTimeout(Fiber.join(eventsFiber), "v2 events");
      const noticeEvent = collected.find((e) => e.type === "session.notice");
      assert(noticeEvent?.type === "session.notice");
      expect(noticeEvent.notice.source).toBe("mcp");
      // noticeId must NOT embed providerSessionId so reopening a session deduplicates cleanly.
      expect(noticeEvent.notice.noticeId).not.toContain(runtime.providerSessionId);

      // Late subscriber receives startup ready + replayed MCP notice immediately.
      const lateSub = yield* runtime.subscribeEvents();
      const replayed = yield* withLiveTimeout(
        lateSub.events.pipe(Stream.take(2), Stream.runCollect),
        "replayed notice",
      );
      expect(replayed[0]).toMatchObject({ type: "session.updated", status: "ready" });
      expect(replayed[1]).toMatchObject({ type: "session.notice", notice: noticeEvent.notice });

      const finalReasoning = collected.find(
        (e) => e.type === "reasoning.updated" && !e.reasoning.streaming,
      );
      assert(finalReasoning?.type === "reasoning.updated");
      expect(finalReasoning.reasoning.text).toBe("Checked \n\nfiles");

      const toolEvent = collected.find((e) => e.type === "tool_call.updated");
      assert(toolEvent?.type === "tool_call.updated");
      expect(toolEvent.toolCall).toMatchObject({
        toolCallId: "fc-1",
        actionKind: "edit",
        title: "已编辑 src/app.ts",
        target: "src/app.ts",
        detail: { additions: 2, deletions: 1 },
      });

      const snapshot = yield* runtime.readThreadSnapshot({
        threadId: "thread-v2",
        providerThreadId,
      });
      expect(snapshot.reasonings).toStrictEqual([
        {
          reasoningId: "r-1",
          providerTurnId: "prov-turn-1",
          text: "Checked files\n\nVerified git status",
          streaming: false,
        },
      ]);
      expect(snapshot.toolCalls[0]).toMatchObject({
        actionKind: "edit",
        detail: { additions: 2, deletions: 1 },
      });
    }),
  );

  it.effect("drops malformed known notifications with warning diagnostic while preserving unknown methods and subsequent valid turns", () =>
    Effect.gen(function* () {
      const warnings: Array<string> = [];
      const captureLogger = Logger.layer([
        Logger.make(({ logLevel, message }) => {
          if (logLevel === "Warn") {
            warnings.push(
              Array.isArray(message) ? message.map(String).join(" ") : String(message),
            );
          }
        }),
      ]);

      yield* Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        const { providerThreadId, providerTurnId } = yield* startTestTurn(harness, runtime, {
          threadId: "thread-malformed-notif",
          runId: "run-malformed-notif",
          attemptId: "att-malformed-notif",
          prompt: "malformed notif test",
        });

        const sub = yield* runtime.subscribeEvents();
        const eventsFiber = yield* collectEventsUntil(sub.events, (items) =>
          items.some((e) => e.type === "turn.terminal"),
        ).pipe(Effect.forkChild);

        // Known notification with malformed empty params must be dropped with a warning, not crash downstream.
        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {},
        });
        yield* harness.sendJsonl({
          method: "item/agentMessage/delta",
          params: { threadId: providerThreadId },
        });
        // Unknown notification takes the independent unknown path without triggering decode warnings.
        yield* harness.sendJsonl({
          method: "experimental/unknownFutureNotification",
          params: { arbitrary: 123 },
        });
        // Subsequent valid turn completion still arrives intact.
        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: providerThreadId,
            turn: { id: providerTurnId, status: "completed", items: [], error: null },
          },
        });

        const events = yield* withLiveTimeout(Fiber.join(eventsFiber), "valid turn after malformed");
        const terminals = events.filter((e) => e.type === "turn.terminal");
        expect(terminals).toHaveLength(1);
        expect(terminals[0]?.status).toBe("completed");
        expect(warnings.length).toBe(2);
        expect(warnings.every((entry) => entry.includes("Dropped malformed Codex server notification"))).toBe(true);
      }).pipe(Effect.provide(captureLogger));
    }),
  );

  it.effect("rejects malformed known RPC response payloads and responses missing both result and error", () =>
    Effect.gen(function* () {
      const badPayloadHarness = yield* makeFakeCodexHarness({
        handlers: {
          "turn/start": () =>
            Effect.succeed({
              kind: "result",
              value: { turn: { id: 42 } },
            } satisfies RpcHandlerResult),
        },
      });
      const runtime1 = yield* openReadySession(badPayloadHarness);
      const provThreadId1 = yield* runtime1.ensureThread({ threadId: "thread-bad-resp" });
      yield* takeOutgoingRequest(badPayloadHarness, "thread/start");

      const decodeErr = yield* Effect.flip(
        runtime1.startTurn({
          threadId: "thread-bad-resp",
          providerThreadId: provThreadId1,
          runId: "run-bad-resp",
          attemptId: "att-bad-resp",
          prompt: "bad response payload",
        }),
      );
      expect(decodeErr.code).toBe("codex.protocol.decode-response-payload");

      const missingFieldHarness = yield* makeFakeCodexHarness({
        handlers: {
          "turn/start": () => Effect.succeed({ kind: "ignore" } satisfies RpcHandlerResult),
        },
      });
      const runtime2 = yield* openReadySession(missingFieldHarness);
      const provThreadId2 = yield* runtime2.ensureThread({ threadId: "thread-empty-resp" });
      yield* takeOutgoingRequest(missingFieldHarness, "thread/start");

      const turnFiber = yield* Effect.flip(
        runtime2.startTurn({
          threadId: "thread-empty-resp",
          providerThreadId: provThreadId2,
          runId: "run-empty-resp",
          attemptId: "att-empty-resp",
          prompt: "empty response frame",
        }),
      ).pipe(Effect.forkChild);
      const turnReq = yield* takeOutgoingRequest(missingFieldHarness, "turn/start");

      // Protocol decision: a frame with id and neither result nor error fails route-wire-message.
      yield* missingFieldHarness.sendJsonl({ id: turnReq.id });
      yield* Effect.yieldNow;
      yield* TestClock.adjust("300 millis");

      const routeErr = yield* withLiveTimeout(Fiber.join(turnFiber), "missing result/error frame");
      expect(routeErr.code).toBe("codex.protocol.route-wire-message");
    }),
  );

  it.effect("accumulates no backlog when unsubscribed and never drops terminal events for active or late subscribers", () =>
    Effect.gen(function* () {
      let turnSeq = 0;
      const harness = yield* makeFakeCodexHarness({
        handlers: {
          "turn/start": () =>
            Effect.sync(() => {
              turnSeq += 1;
              return {
                kind: "result",
                value: {
                  turn: { id: `prov-turn-${turnSeq}`, status: "inProgress", items: [], error: null },
                },
              } satisfies RpcHandlerResult;
            }),
        },
      });

      const sessionScope = yield* Scope.make();
      yield* Effect.addFinalizer(() => Scope.close(sessionScope, Exit.void));
      const runtime = yield* openReadySession(harness).pipe(Scope.provide(sessionScope));
      const provThreadId = yield* runtime.ensureThread({ threadId: "thread-unsub" });
      yield* takeOutgoingRequest(harness, "thread/start");

      const turn1 = yield* runtime.startTurn({
        threadId: "thread-unsub",
        providerThreadId: provThreadId,
        runId: "run-1",
        attemptId: "att-1",
        prompt: "unsubscribed turn",
      });
      yield* takeOutgoingRequest(harness, "turn/start");

      // Seed a pending request and confirm registration, then close the temporary subscriber so
      // zero subscribers remain while Turn 1 deltas + completion + resolved fence drain in FIFO order.
      const seedScope = yield* Scope.make();
      const seedSub = yield* runtime.subscribeEvents().pipe(Scope.provide(seedScope));
      const seededFiber = yield* collectEventsUntil(
        seedSub.events,
        (items) => items.some((e) => e.type === "runtime_request.updated" && e.request.id === "fence-turn1"),
      ).pipe(Effect.forkChild);
      yield* harness.sendJsonl({
        id: "fence-turn1",
        method: "item/commandExecution/requestApproval",
        params: {
          threadId: provThreadId,
          turnId: turn1,
          itemId: "cmd-fence-1",
          command: "echo fence",
          startedAtMs: WIRE_TS_MS,
        },
      });
      yield* withLiveTimeout(Fiber.join(seededFiber), "seed fence request");
      yield* Scope.close(seedScope, Exit.void);

      // Turn 1 runs completely with zero active subscribers; deltas must not be buffered in any default queue.
      for (let i = 0; i < 20; i += 1) {
        yield* harness.sendJsonl({
          method: "item/agentMessage/delta",
          params: { threadId: provThreadId, turnId: turn1, itemId: "msg-1", delta: `chunk-${i} ` },
        });
      }
      yield* harness.sendJsonl({
        method: "turn/completed",
        params: {
          threadId: provThreadId,
          turn: { id: turn1, status: "completed", items: [], error: null },
        },
      });
      yield* harness.sendJsonl({
        method: "serverRequest/resolved",
        params: { threadId: provThreadId, requestId: "fence-turn1" },
      });

      // Wait deterministically until the FIFO notification handler processes serverRequest/resolved.
      while (
        (yield* runtime.readThreadSnapshot({
          threadId: "thread-unsub",
          providerThreadId: provThreadId,
        })).pendingRequests.length > 0
      ) {
        yield* takeOutgoingRequest(harness, "thread/read");
        yield* Effect.yieldNow;
      }
      yield* takeOutgoingRequest(harness, "thread/read");

      // Turn 2: attach two subscribers, unsubscribe sub1 mid-turn, verify zero stale backlog and intact terminal for sub2.
      const sub1Scope = yield* Scope.make();
      yield* Effect.addFinalizer(() => Scope.close(sub1Scope, Exit.void));
      const sub1 = yield* runtime.subscribeEvents().pipe(Scope.provide(sub1Scope));
      const sub2 = yield* runtime.subscribeEvents();

      const turn2Started = yield* Deferred.make<void>();
      const turn2Terminal = yield* Deferred.make<void>();
      const sub1AllFiber = yield* sub1.events.pipe(Stream.runCollect, Effect.forkChild);
      const sub2AllFiber = yield* sub2.events.pipe(
        Stream.tap((event) =>
          event.type === "turn.started"
            ? Deferred.succeed(turn2Started, undefined).pipe(Effect.ignore)
            : event.type === "turn.terminal"
              ? Deferred.succeed(turn2Terminal, undefined).pipe(Effect.ignore)
              : Effect.void,
        ),
        Stream.runCollect,
        Effect.forkChild,
      );

      const turn2 = yield* runtime.startTurn({
        threadId: "thread-unsub",
        providerThreadId: provThreadId,
        runId: "run-2",
        attemptId: "att-2",
        prompt: "active subscriber turn",
      });
      yield* takeOutgoingRequest(harness, "turn/start");

      yield* harness.sendJsonl({
        method: "turn/started",
        params: {
          threadId: provThreadId,
          turn: { id: turn2, status: "inProgress", items: [], error: null },
        },
      });
      yield* withLiveTimeout(Deferred.await(turn2Started), "turn2 started");
      yield* Scope.close(sub1Scope, Exit.void);

      yield* harness.sendJsonl({
        method: "turn/completed",
        params: {
          threadId: provThreadId,
          turn: { id: turn2, status: "completed", items: [], error: null },
        },
      });
      yield* withLiveTimeout(Deferred.await(turn2Terminal), "turn2 terminal");
      yield* Scope.close(sessionScope, Exit.void);

      const sub1Events = yield* withLiveTimeout(Fiber.join(sub1AllFiber), "unsubscribed sub1 drain");
      const sub2Events = yield* withLiveTimeout(Fiber.join(sub2AllFiber), "active sub2 terminal drain");

      // Neither subscriber saw stale events from Turn 1.
      expect(sub1Events.some((e) => e.type === "message.updated")).toBe(false);
      expect(sub2Events.some((e) => e.type === "message.updated")).toBe(false);
      // Active subscriber received startup ready, turn.started, turn.terminal, and session closing.
      expect(sub2Events.map((e) => (e.type === "session.updated" ? e.status : e.type))).toStrictEqual([
        "ready",
        "turn.started",
        "turn.terminal",
        "closing",
      ]);
    }),
  );
});
