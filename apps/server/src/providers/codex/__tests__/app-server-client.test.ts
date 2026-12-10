import { assert, describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Logger from "effect/Logger";
import * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import {
  makeCodexAppServerClientFromHandle,
  type CodexAppServerClientOptions,
} from "../app-server-client.ts";
import {
  CodexAppServerProcessExitedError,
  CodexAppServerProtocolError,
  CodexAppServerRequestError,
} from "../errors.ts";
import {
  makeInMemoryProcessHandle,
  withLiveTimeout,
  type InMemoryProcessHandleOptions,
} from "./fake-process.testkit.ts";
import type { JsonRpcId } from "../protocol.ts";

const textEncoder = new TextEncoder();

const makeInMemoryClient = (
  options: Pick<CodexAppServerClientOptions, "maxIncomingMessageBytes" | "onServerRequest"> = {},
  handleOptions: InMemoryProcessHandleOptions = {},
) =>
  Effect.gen(function* () {
    const { handle, ...peer } = yield* makeInMemoryProcessHandle(handleOptions);
    const client = yield* makeCodexAppServerClientFromHandle(handle, options);
    return { ...peer, client };
  });

const buildSizedDeltaLine = (targetBytes: number): string => {
  const probe = JSON.stringify({
    method: "item/agentMessage/delta",
    params: { delta: "汉", itemId: "i", threadId: "t", turnId: "u" },
  });
  const baseBytes = Buffer.byteLength(probe, "utf8") - Buffer.byteLength("汉", "utf8");
  const remaining = targetBytes - baseBytes;
  expect(
    remaining,
    `Target byte length ${targetBytes} is too small for probe frame`,
  ).toBeGreaterThanOrEqual(3);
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
  expect(Buffer.byteLength(line, "utf8")).toBe(targetBytes);
  return line;
};

describe("CodexAppServerClient", () => {
  it.effect("resolves concurrent RPC requests out of order", () =>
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

      expect(reqA.method).toBe("initialize");
      expect(reqB.method).toBe("account/read");
      expect(reqA.id).not.toBe(reqB.id);

      yield* fixture.sendJsonl({
        id: reqB.id,
        result: {
          account: { type: "apiKey" },
          requiresOpenaiAuth: false,
        },
      });

      const resultB = yield* withLiveTimeout(Fiber.join(fiberB), "out-of-order response B");
      expect(resultB).toStrictEqual({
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
      expect(resultA).toStrictEqual({
        userAgent: "mock-codex",
        codexHome: "/tmp/codex",
        platformFamily: "unix",
        platformOs: "linux",
      });
    }),
  );

  it.effect("isolates JSON-RPC errors to the failing request while siblings succeed", () =>
    Effect.gen(function* () {
      const fixture = yield* makeInMemoryClient();

      const fiberA = yield* fixture.client
        .request("initialize", {
          clientInfo: { name: "workloom-test", version: "0.0.1" },
        })
        .pipe(Effect.forkChild);
      const fiberB = yield* fixture.client.request("model/list", {}).pipe(Effect.forkChild);

      const sentFirst = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #1");
      const sentSecond = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #2");

      const reqA = sentFirst.method === "initialize" ? sentFirst : sentSecond;
      const reqB = sentFirst.method === "model/list" ? sentFirst : sentSecond;

      yield* fixture.sendJsonl({
        id: reqA.id,
        error: {
          code: -32602,
          message: "Invalid clientInfo",
          data: { field: "clientInfo" },
        },
      });

      const errorA = yield* withLiveTimeout(Effect.flip(Fiber.join(fiberA)), "error response A");
      assert.instanceOf(errorA, CodexAppServerRequestError);
      expect(errorA.code).toBe(-32602);
      expect(errorA.errorMessage).toBe("Invalid clientInfo");
      expect(errorA.method).toBe("initialize");
      expect(errorA.requestId).toBe(String(reqA.id));
      expect(errorA.data).toStrictEqual({ field: "clientInfo" });

      const modelsPayload = { data: [], nextCursor: null };
      yield* fixture.sendJsonl({
        id: reqB.id,
        result: modelsPayload,
      });

      const resultB = yield* withLiveTimeout(Fiber.join(fiberB), "sibling response B");
      expect(resultB).toStrictEqual(modelsPayload);
    }),
  );

  it.effect("reassembles split UTF-8 byte chunks and coalesced notification frames", () =>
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
      const secondKnownNotification = {
        method: "mcpServer/startupStatus/updated",
        params: {
          name: "第二条服务",
          status: "ready",
        },
      } as const;
      const prunedNotification = {
        method: "item/plan/delta",
        params: {
          delta: "未消费计划增量",
          itemId: "item-2",
          threadId: "thread-1",
          turnId: "turn-1",
        },
      } as const;

      const wireBytes = textEncoder.encode(
        `${JSON.stringify(firstNotification)}\n${JSON.stringify(secondKnownNotification)}\n${JSON.stringify(prunedNotification)}\n`,
      );
      const firstHanOffset = Buffer.from(wireBytes).indexOf(Buffer.from("中", "utf8"));
      expect(firstHanOffset).toBeGreaterThan(0);
      const splitAt = firstHanOffset + 1;

      const collectedFiber = yield* fixture.client.notifications.pipe(
        Stream.take(3),
        Stream.runCollect,
        Effect.forkChild,
      );

      yield* fixture.sendRaw(wireBytes.subarray(0, splitAt));
      yield* fixture.sendRaw(wireBytes.subarray(splitAt));

      const received = yield* withLiveTimeout(Fiber.join(collectedFiber), "three notifications");
      expect(received.length).toBe(3);
      expect(received[0]).toStrictEqual(firstNotification);
      expect(received[1]).toStrictEqual(secondKnownNotification);
      expect(received[2]).toStrictEqual({ ...prunedNotification, unknown: true });
    }),
  );

  it.effect(
    "keeps receiving notifications while approval is pending and responds with result",
    () =>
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
        expect(serverRequests.length).toBe(1);
        const approvalRequest = serverRequests[0];
        assert(approvalRequest !== undefined);
        expect(approvalRequest.id).toBe(serverRequestId);
        expect(approvalRequest.method).toBe("item/tool/requestUserInput");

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
        expect([...notifications]).toStrictEqual([deltaNotification]);

        const approvalResult = {
          answers: {
            approved: { answers: ["yes"] },
          },
        };
        yield* fixture.client.respond(approvalRequest.id, approvalResult);

        const writtenReply = yield* withLiveTimeout(
          Queue.take(fixture.outgoing),
          "respond payload",
        );
        expect(writtenReply).toStrictEqual({
          id: serverRequestId,
          result: approvalResult,
        });
      }),
  );

  describe("framing and cancellation boundaries", () => {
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

        yield* fixture.sendRaw(payload);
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

        assert.instanceOf(terminationError, CodexAppServerProtocolError);
        if (valid) {
          expect([...notifications]).toStrictEqual([validNotification]);
          expect(terminationError.operation).toBe("input-stream-ended");
        } else {
          expect(notifications.length).toBe(0);
          expect(terminationError.operation).toBe("decode-wire-message");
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
          yield* fixture.sendRaw(`${targetLine}\n`);
          const collected = yield* withLiveTimeout(
            Fiber.join(collectedFiber),
            "exact-limit notification",
          );
          expect(collected.length).toBe(1);
          expect(collected[0]?.method).toBe("item/agentMessage/delta");
          return;
        }

        const precedingNotification = {
          method: "mcpServer/startupStatus/updated",
          params: { name: "before-oversized-frame", status: "ready" },
        } as const;
        const collectedFiber = yield* fixture.client.notifications.pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );
        const terminationFiber = yield* Effect.flip(fixture.client.awaitTermination).pipe(
          Effect.forkChild,
        );

        yield* fixture.sendRaw(`${JSON.stringify(precedingNotification)}\n${targetLine}\n`);

        const delivered = yield* withLiveTimeout(
          Fiber.join(collectedFiber),
          "preceding frame before oversized line",
        );
        expect([...delivered]).toStrictEqual([precedingNotification]);

        yield* Effect.yieldNow;
        yield* TestClock.adjust("300 millis");

        const terminationError = yield* withLiveTimeout(
          Fiber.join(terminationFiber),
          "oversized line failure",
        );
        assert.instanceOf(terminationError, CodexAppServerProtocolError);
        expect(terminationError.operation).toBe("read-input-stream");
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
          expect(exitA._tag).toBe("Failure");

          const fiberB = yield* fixture.client.request("account/read", {}).pipe(Effect.forkChild);
          const reqB = yield* withLiveTimeout(Queue.take(fixture.outgoing), "subsequent request B");
          expect(reqA.id).not.toBe(reqB.id);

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
          expect(resultB).toStrictEqual(expectedB);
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

          const requestFiber = yield* Effect.flip(fixture.client.request("account/read", {})).pipe(
            Effect.forkChild,
          );

          yield* Effect.yieldNow;
          yield* TestClock.adjust("300 millis");

          const requestError = yield* withLiveTimeout(
            Fiber.join(requestFiber),
            "stdin write failure error",
          );
          assert.instanceOf(requestError, CodexAppServerProtocolError);
          expect(requestError.operation).toBe("write-output-stream");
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
            Effect.flip(fixture.client.request("model/list", {})),
            "post-exit request error",
          );

          for (const err of [errorA, errorB, afterCloseError]) {
            assert.instanceOf(err, CodexAppServerProcessExitedError);
            expect(err.code).toBe(42);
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
              startedAtMs: 1_700_000_000_000,
            },
          });

          const observed = yield* withLiveTimeout(
            Fiber.join(observedFiber),
            "published server request",
          );
          expect(observed.length).toBe(1);
          expect(observed[0]?.id).toBe("srv-auto-1");

          const reply = yield* withLiveTimeout(
            Queue.take(fixture.outgoing),
            "auto-replied outgoing message",
          );
          expect(reply).toStrictEqual(expectedReply);
        }),
    );

    it.effect(
      "drops malformed known notifications with warning while routing unknown notifications independently",
      () =>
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
            const fixture = yield* makeInMemoryClient();
            const collectedFiber = yield* fixture.client.notifications.pipe(
              Stream.take(3),
              Stream.runCollect,
              Effect.forkChild,
            );

            // Malformed known notification: missing required fields in `turn/completed`.
            yield* fixture.sendJsonl({
              method: "turn/completed",
              params: {},
            });
            // Unknown notification: must pass through on the independent unknown path.
            yield* fixture.sendJsonl({
              method: "custom/unknownEvent",
              params: { ok: true },
            });
            // Pruned notification (`warning`): passes through with `unknown: true`.
            yield* fixture.sendJsonl({
              method: "warning",
              params: { message: "pruned-passthrough" },
            });
            // Valid known notification: still delivered after dropping the malformed frame.
            yield* fixture.sendJsonl({
              method: "mcpServer/startupStatus/updated",
              params: { name: "still-healthy", status: "ready" },
            });

            const received = yield* withLiveTimeout(
              Fiber.join(collectedFiber),
              "unknown + valid notifications",
            );
            expect(received).toStrictEqual([
              { method: "custom/unknownEvent", params: { ok: true }, unknown: true },
              { method: "warning", params: { message: "pruned-passthrough" }, unknown: true },
              {
                method: "mcpServer/startupStatus/updated",
                params: { name: "still-healthy", status: "ready" },
              },
            ]);
            expect(warnings).toHaveLength(1);
            expect(warnings[0]).toContain("Dropped malformed Codex server notification");
          }).pipe(Effect.provide(captureLogger));
        }),
    );

    it.effect(
      "rejects malformed known server requests with -32602 while routing unknown requests to serverRequests",
      () =>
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
            const fixture = yield* makeInMemoryClient();
            const reqFiber = yield* fixture.client.serverRequests.pipe(
              Stream.take(1),
              Stream.runCollect,
              Effect.forkChild,
            );

            // Known server request with missing required params -> -32602 and not queued.
            yield* fixture.sendJsonl({
              id: "srv-bad-params",
              method: "item/commandExecution/requestApproval",
              params: { threadId: "t-only" },
            });
            const errReply = yield* withLiveTimeout(
              Queue.take(fixture.outgoing),
              "malformed server request error reply",
            );
            expect(errReply).toStrictEqual({
              id: "srv-bad-params",
              error: {
                code: -32602,
                message: "Invalid params for item/commandExecution/requestApproval",
              },
            });

            // Unknown server request -> routed with unknown: true.
            yield* fixture.sendJsonl({
              id: "srv-unknown-1",
              method: "custom/unknownRequest",
              params: { x: 1 },
            });
            const observed = yield* withLiveTimeout(
              Fiber.join(reqFiber),
              "unknown server request",
            );
            expect(observed).toStrictEqual([
              {
                id: "srv-unknown-1",
                method: "custom/unknownRequest",
                params: { x: 1 },
                unknown: true,
              },
            ]);
            expect(warnings).toHaveLength(1);
            expect(warnings[0]).toContain("Rejected malformed Codex server request");
          }).pipe(Effect.provide(captureLogger));
        }),
    );

    it.effect(
      "isolates malformed known response payloads to the failing request and rejects frames missing both result and error",
      () =>
        Effect.gen(function* () {
          const fixture = yield* makeInMemoryClient();
          const badFiber = yield* Effect.flip(
            fixture.client.request("initialize", {
              clientInfo: { name: "workloom-test", version: "0.0.1" },
            }),
          ).pipe(Effect.forkChild);
          const goodFiber = yield* fixture.client.request("account/read", {}).pipe(
            Effect.forkChild,
          );

          const sentFirst = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #1");
          const sentSecond = yield* withLiveTimeout(Queue.take(fixture.outgoing), "outgoing #2");
          const reqInit = sentFirst.method === "initialize" ? sentFirst : sentSecond;
          const reqAccount = sentFirst.method === "account/read" ? sentFirst : sentSecond;

          // Malformed initialize result fails only reqInit with decode-response-payload.
          yield* fixture.sendJsonl({
            id: reqInit.id,
            result: { unexpected: true },
          });
          const decodeError = yield* withLiveTimeout(
            Fiber.join(badFiber),
            "malformed response error",
          );
          assert.instanceOf(decodeError, CodexAppServerProtocolError);
          expect(decodeError.operation).toBe("decode-response-payload");
          expect(decodeError.method).toBe("initialize");

          // Sibling request still succeeds normally.
          yield* fixture.sendJsonl({
            id: reqAccount.id,
            result: { account: { type: "apiKey" }, requiresOpenaiAuth: false },
          });
          const accountRes = yield* withLiveTimeout(Fiber.join(goodFiber), "healthy sibling");
          expect(accountRes).toStrictEqual({
            account: { type: "apiKey" },
            requiresOpenaiAuth: false,
          });

          // Frame omitting both result and error terminates via route-wire-message.
          const emptyRespFiber = yield* Effect.flip(
            fixture.client.request("model/list", {}),
          ).pipe(Effect.forkChild);
          const reqModels = yield* withLiveTimeout(Queue.take(fixture.outgoing), "model/list req");
          yield* fixture.sendJsonl({ id: reqModels.id });
          yield* Effect.yieldNow;
          yield* TestClock.adjust("300 millis");

          const routeErr = yield* withLiveTimeout(
            Fiber.join(emptyRespFiber),
            "missing result/error failure",
          );
          assert.instanceOf(routeErr, CodexAppServerProtocolError);
          expect(routeErr.operation).toBe("route-wire-message");
        }),
    );
  });
});
