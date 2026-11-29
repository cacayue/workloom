import { assert, describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import {
  WIRE_TS_MS,
  collectEventsUntil,
  makeFakeCodexHarness,
  makeWireThread,
  openReadySession,
  startTestTurn,
  takeOutgoingRequest,
  type RpcHandlerResult,
} from "./codex-adapter.testkit.ts";
import { withLiveTimeout } from "./fake-process.testkit.ts";

describe("CodexAdapter: thread snapshots and multi-subscriber fanout", () => {
  it.effect(
    "reads thread snapshot with user/assistant roles, tool calls, latestTurn, and thread-isolated pendingRequests",
    () =>
      Effect.gen(function* () {
        let capturedReadParams: unknown;
        const harness = yield* makeFakeCodexHarness({
          handlers: {
            "thread/read": (frame) =>
              Effect.sync(() => {
                capturedReadParams = frame.params;
                return {
                  kind: "result",
                  value: {
                    thread: makeWireThread({
                      id: "prov-thread-A",
                      name: "Fix login bug",
                      turns: [
                        {
                          id: "turn-1",
                          status: "completed",
                          error: null,
                          items: [
                            {
                              id: "u-1",
                              type: "userMessage",
                              content: [
                                { type: "text", text: "Please check ", text_elements: [] },
                                { type: "text", text: "auth.ts", text_elements: [] },
                              ],
                            },
                            {
                              id: "cmd-1",
                              type: "commandExecution",
                              command: "pnpm test",
                              cwd: "/tmp/workloom-test",
                              commandActions: [],
                              status: "completed",
                            },
                            {
                              id: "a-1",
                              type: "agentMessage",
                              text: "All tests pass.",
                            },
                          ],
                        },
                        {
                          id: "turn-2",
                          status: "inProgress",
                          error: null,
                          items: [
                            {
                              id: "fc-2",
                              type: "fileChange",
                              changes: [],
                              status: "inProgress",
                            },
                          ],
                        },
                      ],
                    }),
                  },
                } satisfies RpcHandlerResult;
              }),
          },
        });

        const runtime = yield* openReadySession(harness);
        const sub = yield* runtime.subscribeEvents();

        const twoPendingFiber = yield* collectEventsUntil(
          sub.events,
          (items) => items.filter((e) => e.type === "runtime_request.updated").length === 2,
        ).pipe(Effect.forkChild);

        yield* harness.sendJsonl({
          id: "req-thread-A",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: "prov-thread-A",
            turnId: "turn-2",
            itemId: "cmd-a",
            command: "echo A",
            startedAtMs: WIRE_TS_MS,
          },
        });
        yield* harness.sendJsonl({
          id: "req-thread-B",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: "prov-thread-B",
            turnId: "turn-99",
            itemId: "cmd-b",
            command: "echo B",
            startedAtMs: WIRE_TS_MS,
          },
        });
        yield* withLiveTimeout(Fiber.join(twoPendingFiber), "two cross-thread pending requests");

        const snapshot = yield* runtime.readThreadSnapshot({
          threadId: "app-thread-A",
          providerThreadId: "prov-thread-A",
        });
        const readReq = yield* takeOutgoingRequest(harness, "thread/read");
        expect(readReq.params).toStrictEqual({
          threadId: "prov-thread-A",
          includeTurns: true,
        });

        expect(capturedReadParams).toStrictEqual({
          threadId: "prov-thread-A",
          includeTurns: true,
        });
        expect(snapshot.threadId).toBe("app-thread-A");
        expect(snapshot.providerThreadId).toBe("prov-thread-A");
        expect(snapshot.title).toBe("Fix login bug");
        expect(snapshot.latestTurn).toStrictEqual({
          providerTurnId: "turn-2",
          status: "running",
        });
        expect(snapshot.messages).toStrictEqual([
          {
            messageId: "u-1",
            providerTurnId: "turn-1",
            role: "user",
            text: "Please check auth.ts",
          },
          {
            messageId: "a-1",
            providerTurnId: "turn-1",
            role: "assistant",
            text: "All tests pass.",
          },
        ]);
        expect(snapshot.toolCalls).toMatchObject([
          {
            toolCallId: "cmd-1",
            providerTurnId: "turn-1",
            name: "pnpm test",
            status: "completed",
            actionKind: "command",
          },
          {
            toolCallId: "fc-2",
            providerTurnId: "turn-2",
            name: "fileChange",
            status: "running",
          },
        ]);
        expect(snapshot.pendingRequests.map((req) => req.id)).toStrictEqual(["req-thread-A"]);
      }),
  );

  it.effect(
    "fans out events to multiple subscribers and isolates individual subscriber scope close",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        assert(runtime.subscribeEvents !== undefined);

        const sub1Scope = yield* Scope.make();
        yield* Effect.addFinalizer(() => Scope.close(sub1Scope, Exit.void));
        const sub1 = yield* runtime.subscribeEvents().pipe(Scope.provide(sub1Scope));
        const sub2 = yield* runtime.subscribeEvents();

        const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
          harness,
          runtime,
          {
            threadId: "thread-fanout",
            runId: "run-fanout",
            attemptId: "attempt-fanout",
            prompt: "fanout test",
          },
        );

        const sub1FirstFiber = yield* sub1.events.pipe(
          Stream.filter((e) => e.type !== "session.updated"),
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );
        const sub2TwoFiber = yield* sub2.events.pipe(
          Stream.filter((e) => e.type !== "session.updated"),
          Stream.take(2),
          Stream.runCollect,
          Effect.forkChild,
        );

        yield* harness.sendJsonl({
          method: "turn/started",
          params: {
            threadId: provThreadId,
            turn: { id: provTurnId, status: "inProgress", items: [], error: null },
          },
        });

        const sub1First = yield* withLiveTimeout(Fiber.join(sub1FirstFiber), "sub1 first event");
        expect(sub1First[0]?.type).toBe("turn.started");

        // Closing sub1Scope must NOT affect sub2
        yield* Scope.close(sub1Scope, Exit.void);

        yield* harness.sendJsonl({
          method: "turn/completed",
          params: {
            threadId: provThreadId,
            turn: { id: provTurnId, status: "completed", items: [], error: null },
          },
        });

        const sub2Two = yield* withLiveTimeout(Fiber.join(sub2TwoFiber), "sub2 two events");
        expect(sub2Two.map((e) => e.type)).toStrictEqual(["turn.started", "turn.terminal"]);
      }),
  );
});
