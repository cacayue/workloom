import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import { ChildProcessSpawner } from "effect/process";
import { TestClock } from "effect/testing";
import type { ProviderInstanceId } from "@workloom/contracts";
import { makeCodexAppServerClientFromHandle } from "../app-server-client.ts";
import { createCodexAdapter } from "../codex-adapter.ts";
import { CodexAppServerProtocolError } from "../errors.ts";
import { makeInMemoryProcessHandle } from "./fake-process.testkit.ts";

const RPC_CASES = [
  { method: "initialize", params: { clientInfo: { name: "p8", version: "1.0.0" } } },
  { method: "account/read", params: {} },
  { method: "model/list", params: {} },
  { method: "thread/start", params: {} },
  { method: "thread/resume", params: { threadId: "th-1" } },
  { method: "thread/fork", params: { threadId: "th-1" } },
  { method: "thread/read", params: { threadId: "th-1" } },
  {
    method: "turn/start",
    params: {
      threadId: "th-1",
      input: [{ type: "text", text: "hi", text_elements: [] }],
    },
  },
  {
    method: "turn/steer",
    params: {
      threadId: "th-1",
      expectedTurnId: "turn-1",
      input: [{ type: "text", text: "steer", text_elements: [] }],
    },
  },
  { method: "turn/interrupt", params: { threadId: "th-1", turnId: "turn-1" } },
] as const;

describe("P8 (server): planSelectionTransition permutation invariance & CodexAppServerClient bounded RPC", () => {
  it("planSelectionTransition always returns unchanged under arbitrary option permutations and object key order swaps", async () => {
    const adapter = createCodexAdapter({
      instanceId: "codex-main" as ProviderInstanceId,
      settings: {
        enabled: true,
        binaryPath: "codex",
        homePath: "",
        shadowHomePath: "",
        launchArgs: "",
        customModels: [],
      },
      spawner: ChildProcessSpawner.make(() => Effect.die("unused")),
    });
    const plan = adapter.planSelectionTransition!;

    const optionArb = fc.record({
      id: fc.stringMatching(/^[a-zA-Z0-9_]{1,12}$/),
      value: fc.oneof(fc.string({ maxLength: 16 }), fc.boolean()),
    });

    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^[a-z0-9-]{1,12}$/),
        fc.stringMatching(/^[a-z0-9.-]{1,16}$/),
        fc.uniqueArray(optionArb, { selector: (o) => o.id, maxLength: 8 }),
        fc.infiniteStream(fc.nat()),
        async (instanceId, model, options, randStream) => {
          const permuted = [...options];
          const iter = randStream[Symbol.iterator]();
          for (let i = permuted.length - 1; i > 0; i--) {
            const j = iter.next().value % (i + 1);
            const tmp = permuted[i]!;
            permuted[i] = permuted[j]!;
            permuted[j] = tmp;
          }
          const swappedKeys = permuted.map(({ id, value }) => ({ value, id }));

          const result = await Effect.runPromise(
            plan({
              current: { instanceId, model, options },
              requested: { instanceId, model, options: swappedKeys },
            }),
          );
          expect(result).toStrictEqual({ kind: "unchanged" });
        },
      ),
      { seed: 28308, numRuns: 80 },
    );
  });

  it("times out every unresponsive RPC method deterministically under default 30s timeout and keeps client clean", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...RPC_CASES),
        async (rpcCase) => {
          const outcome = await Effect.runPromise(
            Effect.provide(
              Effect.scoped(
                Effect.gen(function* () {
                  const peer = yield* makeInMemoryProcessHandle();
                  const client = yield* makeCodexAppServerClientFromHandle(peer.handle);

                  const callEffect = (
                    client.request as (
                      method: string,
                      params: unknown,
                    ) => Effect.Effect<unknown, unknown>
                  )(rpcCase.method, rpcCase.params);

                  const timedOutFiber = yield* Effect.flip(callEffect).pipe(Effect.forkChild);
                  const sent = yield* Queue.take(peer.outgoing);

                  yield* TestClock.adjust("30 seconds");
                  const err = yield* Fiber.join(timedOutFiber);

                  // Late reply for timed-out request MUST be ignored, leaving sibling RPC intact.
                  yield* peer.sendJsonl({
                    id: sent.id,
                    result: { late: true },
                  });

                  const healthyFiber = yield* client.request("account/read", {}).pipe(Effect.forkChild);
                  const healthyReq = yield* Queue.take(peer.outgoing);
                  yield* peer.sendJsonl({
                    id: healthyReq.id,
                    result: { account: { type: "apiKey" }, requiresOpenaiAuth: false },
                  });
                  const healthyRes = yield* Fiber.join(healthyFiber);

                  return { err, sentId: sent.id, healthyRes };
                }),
              ),
              TestClock.layer(),
            ),
          );

          expect(outcome.err).toBeInstanceOf(CodexAppServerProtocolError);
          const protocolErr = outcome.err as CodexAppServerProtocolError;
          expect(protocolErr.operation).toBe("request-timeout");
          expect(protocolErr.method).toBe(rpcCase.method);
          expect(protocolErr.requestId).toBe(String(outcome.sentId));
          expect(outcome.healthyRes).toStrictEqual({
            account: { type: "apiKey" },
            requiresOpenaiAuth: false,
          });
        },
      ),
      { seed: 28308, numRuns: 20 },
    );
  });
});
