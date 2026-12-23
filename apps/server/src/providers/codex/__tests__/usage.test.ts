import { expect, it } from "@effect/vitest";
import { Effect, Fiber, Queue } from "effect";
import type { ServerProviderUsageLimits } from "@workloom/contracts";
import { makeCodexAppServerClientFromHandle } from "../app-server-client.ts";
import { readLimits } from "../_internal/usage-limits.ts";
import { collectEventsUntil, makeFakeCodexHarness, openReadySession, startTestTurn } from "./codex-adapter.testkit.ts";
import { makeInMemoryProcessHandle } from "./fake-process.testkit.ts";

const rateLimits = { primary: { usedPercent: 23, windowDurationMins: 300, resetsAt: 1800000000 },
  secondary: { usedPercent: 80, windowDurationMins: 10080 } };

it.effect("reads account windows, deduplicates the default and tolerates unsupported RPCs", () => Effect.gen(function* () {
  const peer = yield* makeInMemoryProcessHandle();
  const client = yield* makeCodexAppServerClientFromHandle(peer.handle);
  const read = yield* readLimits(client).pipe(Effect.forkChild);
  const request = yield* Queue.take(peer.outgoing);
  expect(request.method).toBe("account/rateLimits/read");
  yield* peer.sendJsonl({ id: request.id, result: { rateLimits, rateLimitsByLimitId: { codex: rateLimits,
    other: { primary: { usedPercent: 4 } } } } });
  expect((yield* Fiber.join(read)).windows).toMatchObject([{ kind: "session", resetsAt: "2027-01-15T08:00:00.000Z" },
    { kind: "weekly" }, { id: "other:primary" }]);
  const failure = yield* readLimits(client).pipe(Effect.forkChild);
  yield* peer.sendJsonl({ id: (yield* Queue.take(peer.outgoing)).id, error: { code: -32601, message: "unsupported" } });
  expect(yield* Fiber.join(failure)).toMatchObject({ windows: [], unavailable: { reason: "unsupported" } });
}));

it.effect("routes account updates separately and emits only last-turn counters", () => Effect.gen(function* () {
  const updates: ServerProviderUsageLimits[] = [];
  const harness = yield* makeFakeCodexHarness({ applyUsageLimits: limits => Effect.sync(() => { updates.push(limits); }) });
  const runtime = yield* openReadySession(harness);
  const turn = yield* startTestTurn(harness, runtime, { threadId: "t", runId: "r", attemptId: "a", prompt: "hello" });
  const sub = yield* runtime.subscribeEvents();
  const fiber = yield* collectEventsUntil(sub.events, events => events.some(e => e.type === "turn.terminal")).pipe(Effect.forkChild);
  yield* harness.sendJsonl({ method: "account/rateLimits/updated", params: { rateLimits } });
  yield* harness.sendJsonl({ method: "thread/tokenUsage/updated", params: { threadId: turn.providerThreadId, turnId: turn.providerTurnId,
    tokenUsage: { total: { inputTokens: 990 }, last: { inputTokens: 80, cachedInputTokens: 30, outputTokens: 14 } } } });
  yield* harness.sendJsonl({ method: "turn/completed", params: { threadId: turn.providerThreadId,
    turn: { id: turn.providerTurnId, status: "completed", error: null, items: [] } } });
  expect((yield* Fiber.join(fiber)).filter(e => e.type === "turn.usage")).toMatchObject([{
    attemptId: "a", usage: { inputTokens: 80, cachedReadTokens: 30, outputTokens: 14, cacheIncludedInInput: true, costUsd: null } }]);
  expect(updates).toMatchObject([{ windows: [{ kind: "session" }, { kind: "weekly" }] }]);
}));
