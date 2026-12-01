import { assert, describe, expect, it } from "@effect/vitest";
import type { ProviderApprovalDecision } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import {
  WIRE_TS_MS,
  collectEventsUntil,
  makeFakeCodexHarness,
  openReadySession,
  startTestTurn,
  takeOutgoingRequest,
  takeOutgoingResponse,
} from "./codex-adapter.testkit.ts";
import { withLiveTimeout } from "./fake-process.testkit.ts";

describe("CodexAdapter: server requests, approvals, user input, and error branches", () => {
  const approvalCases: ReadonlyArray<{
    readonly decision: ProviderApprovalDecision;
    readonly expectedNativeDecision: "accept" | "acceptForSession" | "decline" | "cancel";
    readonly method: "item/commandExecution/requestApproval" | "item/fileChange/requestApproval";
  }> = [
    {
      decision: "accept",
      expectedNativeDecision: "accept",
      method: "item/commandExecution/requestApproval",
    },
    {
      decision: "acceptForSession",
      expectedNativeDecision: "acceptForSession",
      method: "item/fileChange/requestApproval",
    },
    {
      decision: "acceptAlways",
      expectedNativeDecision: "acceptForSession",
      method: "item/commandExecution/requestApproval",
    },
    {
      decision: "decline",
      expectedNativeDecision: "decline",
      method: "item/fileChange/requestApproval",
    },
    {
      decision: "cancel",
      expectedNativeDecision: "cancel",
      method: "item/commandExecution/requestApproval",
    },
  ];

  it.effect.each(approvalCases)(
    "maps approval decision=$decision ($method) and clears local pending request",
    ({ decision, expectedNativeDecision, method }) =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
          harness,
          runtime,
          {
            threadId: `thread-appr-${decision}`,
            runId: `run-appr-${decision}`,
            attemptId: `attempt-appr-${decision}`,
            prompt: `approval ${decision}`,
          },
        );

        const sub = yield* runtime.subscribeEvents();
        const pendingFiber = yield* collectEventsUntil(sub.events, (items) =>
          items.some(
            (e) =>
              e.type === "runtime_request.updated" &&
              e.request.id === "req-appr-1" &&
              e.request.status === "pending",
          ),
        ).pipe(Effect.forkChild);

        yield* harness.sendJsonl({
          id: "req-appr-1",
          method,
          params:
            method === "item/commandExecution/requestApproval"
              ? {
                  threadId: provThreadId,
                  turnId: provTurnId,
                  itemId: "cmd-1",
                  command: "rm -rf build",
                  startedAtMs: WIRE_TS_MS,
                }
              : {
                  threadId: provThreadId,
                  turnId: provTurnId,
                  itemId: "fc-1",
                  grantRoot: "/workspace",
                  startedAtMs: WIRE_TS_MS,
                },
        });

        const pendingEvents = yield* withLiveTimeout(
          Fiber.join(pendingFiber),
          `pending approval (${decision})`,
        );
        const pendingEvent = pendingEvents.find(
          (e) => e.type === "runtime_request.updated" && e.request.id === "req-appr-1",
        );
        assert(pendingEvent !== undefined && pendingEvent.type === "runtime_request.updated");
        expect(pendingEvent.scope).toBe("turn");
        if (pendingEvent.scope === "turn") {
          expect(pendingEvent.threadId).toBe(`thread-appr-${decision}`);
          expect(pendingEvent.runId).toBe(`run-appr-${decision}`);
          expect(pendingEvent.attemptId).toBe(`attempt-appr-${decision}`);
          expect(pendingEvent.providerTurnId).toBe(provTurnId);
        }
        expect(pendingEvent.request.kind).toBe("approval");
        expect(pendingEvent.request.status).toBe("pending");

        const resolvedFiber = yield* collectEventsUntil(sub.events, (items) =>
          items.some(
            (e) =>
              e.type === "runtime_request.updated" &&
              e.request.id === "req-appr-1" &&
              e.request.status === "resolved",
          ),
        ).pipe(Effect.forkChild);

        yield* runtime.respondToRuntimeRequest({
          requestId: "req-appr-1",
          kind: "approval",
          decision,
        });
        const reply = yield* takeOutgoingResponse(harness, "req-appr-1");
        expect(reply).toStrictEqual({
          id: "req-appr-1",
          result: { decision: expectedNativeDecision },
        });
        yield* withLiveTimeout(Fiber.join(resolvedFiber), `resolved approval (${decision})`);

        const snapshot = yield* runtime.readThreadSnapshot({
          threadId: `thread-appr-${decision}`,
          providerThreadId: provThreadId,
        });
        yield* takeOutgoingRequest(harness, "thread/read");
        expect(snapshot.pendingRequests).toStrictEqual([]);
      }),
  );

  it.effect("handles session-scoped approval and server-initiated resolution", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const provThreadId = yield* runtime.ensureThread({ threadId: "thread-session-appr" });
      yield* takeOutgoingRequest(harness, "thread/start");

      const pendingSub = yield* runtime.subscribeEvents();
      const pendingFiber = yield* collectEventsUntil(pendingSub.events, (items) =>
        items.some((e) => e.type === "runtime_request.updated"),
      ).pipe(Effect.forkChild);

      yield* harness.sendJsonl({
        id: "req-fc-session",
        method: "item/fileChange/requestApproval",
        params: {
          threadId: provThreadId,
          turnId: "unmatched-turn",
          itemId: "fc-1",
          grantRoot: "/workspace",
          startedAtMs: WIRE_TS_MS,
        },
      });

      const pendingEvents = yield* withLiveTimeout(
        Fiber.join(pendingFiber),
        "session-scoped pending approval",
      );
      const pending = pendingEvents.find((e) => e.type === "runtime_request.updated");
      assert(pending !== undefined && pending.type === "runtime_request.updated");
      expect(pending.scope).toBe("session");
      expect(pending.request.kind === "approval" ? pending.request.prompt : "").toBe(
        "Approve file change under /workspace?",
      );

      assert(runtime.subscribeEvents !== undefined);
      const sub = yield* runtime.subscribeEvents();
      const fcResolvedFiber = yield* collectEventsUntil(sub.events, (items) =>
        items.some(
          (e) => e.type === "runtime_request.updated" && e.request.id === "req-fc-session",
        ),
      ).pipe(Effect.forkChild);

      yield* harness.sendJsonl({
        method: "serverRequest/resolved",
        params: { threadId: provThreadId, requestId: "req-fc-session" },
      });

      const resolvedEvents = yield* withLiveTimeout(
        Fiber.join(fcResolvedFiber),
        "serverRequest/resolved",
      );
      const fcResolved = resolvedEvents.find(
        (e) => e.type === "runtime_request.updated" && e.request.id === "req-fc-session",
      );
      assert(fcResolved !== undefined && fcResolved.type === "runtime_request.updated");
      expect(fcResolved.scope).toBe("session");
      expect(fcResolved.request.status).toBe("resolved");

      const snapshot = yield* runtime.readThreadSnapshot({
        threadId: "thread-session-appr",
        providerThreadId: provThreadId,
      });
      yield* takeOutgoingRequest(harness, "thread/read");
      expect(snapshot.pendingRequests).toStrictEqual([]);
    }),
  );

  it.effect("preserves user input questions, encodes answers, and updates request status", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
        harness,
        runtime,
        {
          threadId: "thread-ui",
          runId: "run-ui",
          attemptId: "attempt-ui",
          prompt: "ask user",
        },
      );

      const pendingSub = yield* runtime.subscribeEvents();
      const pendingFiber = yield* collectEventsUntil(pendingSub.events, (items) =>
        items.some((e) => e.type === "runtime_request.updated"),
      ).pipe(Effect.forkChild);

      yield* harness.sendJsonl({
        id: "req-ui-1",
        method: "item/tool/requestUserInput",
        params: {
          threadId: provThreadId,
          turnId: provTurnId,
          itemId: "ui-1",
          isBlocking: true,
          questions: [
            { id: "q1", header: "Target", question: "Pick env?" },
            { id: "q2", header: "Confirm", question: "Proceed?" },
          ],
        },
      });

      const pendingEvents = yield* withLiveTimeout(
        Fiber.join(pendingFiber),
        "pending user input request",
      );
      const pendingEvent = pendingEvents.find((e) => e.type === "runtime_request.updated");
      assert(pendingEvent !== undefined && pendingEvent.type === "runtime_request.updated");
      expect(pendingEvent.scope).toBe("turn");
      expect(pendingEvent.request.kind).toBe("user_input");
      if (pendingEvent.request.kind === "user_input") {
        expect(pendingEvent.request.questions).toStrictEqual([
          { id: "q1", header: "Target", prompt: "Pick env?" },
          { id: "q2", header: "Confirm", prompt: "Proceed?" },
        ]);
      }

      const resolvedFiber = yield* collectEventsUntil(pendingSub.events, (items) =>
        items.some(
          (e) =>
            e.type === "runtime_request.updated" &&
            e.request.id === "req-ui-1" &&
            e.request.status === "resolved",
        ),
      ).pipe(Effect.forkChild);

      yield* runtime.respondToRuntimeRequest({
        requestId: "req-ui-1",
        kind: "user_input",
        answers: { q1: "staging", q2: "yes" },
      });
      const uiReply = yield* takeOutgoingResponse(harness, "req-ui-1");
      expect(uiReply).toStrictEqual({
        id: "req-ui-1",
        result: {
          answers: {
            q1: { answers: ["staging"] },
            q2: { answers: ["yes"] },
          },
        },
      });
      yield* withLiveTimeout(Fiber.join(resolvedFiber), "user input resolved event");

      const snapshot = yield* runtime.readThreadSnapshot({
        threadId: "thread-ui",
        providerThreadId: provThreadId,
      });
      yield* takeOutgoingRequest(harness, "thread/read");
      expect(snapshot.pendingRequests).toStrictEqual([]);
    }),
  );

  it.effect(
    "rejects invalid runtime request responses while preserving pending requests, and returns -32601 for unknown requests",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
          harness,
          runtime,
          {
            threadId: "thread-err-req",
            runId: "run-err-req",
            attemptId: "attempt-err-req",
            prompt: "test invalid responses",
          },
        );

        const notFoundErr = yield* Effect.flip(
          runtime.respondToRuntimeRequest({
            requestId: "missing-id",
            kind: "approval",
            decision: "accept",
          }),
        );
        expect(notFoundErr.code).toBe("codex.request_not_found");

        const sub = yield* runtime.subscribeEvents();
        const pendingFiber = yield* collectEventsUntil(
          sub.events,
          (items) => items.filter((e) => e.type === "runtime_request.updated").length === 2,
        ).pipe(Effect.forkChild);

        yield* harness.sendJsonl({
          id: "req-cmd-1",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: provThreadId,
            turnId: provTurnId,
            itemId: "cmd-1",
            command: "rm -rf build",
            startedAtMs: WIRE_TS_MS,
          },
        });
        yield* harness.sendJsonl({
          id: "req-ui-1",
          method: "item/tool/requestUserInput",
          params: {
            threadId: provThreadId,
            turnId: provTurnId,
            itemId: "ui-1",
            isBlocking: true,
            questions: [{ id: "q1", header: "Target", question: "Pick env?" }],
          },
        });
        yield* withLiveTimeout(Fiber.join(pendingFiber), "2 pending requests for error checks");

        const mismatchApprovalErr = yield* Effect.flip(
          runtime.respondToRuntimeRequest({
            requestId: "req-ui-1",
            kind: "approval",
            decision: "accept",
          }),
        );
        expect(mismatchApprovalErr.code).toBe("codex.request_kind_mismatch");

        const mismatchInputErr = yield* Effect.flip(
          runtime.respondToRuntimeRequest({
            requestId: "req-cmd-1",
            kind: "user_input",
            answers: { q1: "prod" },
          }),
        );
        expect(mismatchInputErr.code).toBe("codex.request_kind_mismatch");

        // Original requests must remain intact and still resolvable after invalid attempts
        yield* runtime.respondToRuntimeRequest({
          requestId: "req-cmd-1",
          kind: "approval",
          decision: "accept",
        });
        expect(yield* takeOutgoingResponse(harness, "req-cmd-1")).toStrictEqual({
          id: "req-cmd-1",
          result: { decision: "accept" },
        });

        yield* runtime.respondToRuntimeRequest({
          requestId: "req-ui-1",
          kind: "user_input",
          answers: { q1: "prod" },
        });
        expect(yield* takeOutgoingResponse(harness, "req-ui-1")).toStrictEqual({
          id: "req-ui-1",
          result: { answers: { q1: { answers: ["prod"] } } },
        });

        // Unknown server request gets -32601
        yield* harness.sendJsonl({
          id: "req-unknown-99",
          method: "experimental/unknownServerMethod",
          params: {},
        });
        const unknownReply = yield* takeOutgoingResponse(harness, "req-unknown-99");
        expect((unknownReply.error as { code: number }).code).toBe(-32601);
      }),
  );

  it.effect(
    "deduplicates resolved events across respondToRuntimeRequest and serverRequest/resolved",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
          harness,
          runtime,
          {
            threadId: "thread-req-race",
            runId: "run-req-race",
            attemptId: "attempt-req-race",
            prompt: "race request resolution",
          },
        );

        const allSub = yield* runtime.subscribeEvents();
        const allRequestEventsFiber = yield* collectEventsUntil(allSub.events, (items) =>
          items.some(
            (e) =>
              e.type === "runtime_request.updated" &&
              e.request.id === "req-fence" &&
              e.request.status === "pending",
          ),
        ).pipe(Effect.forkChild);

        yield* harness.sendJsonl({
          id: "req-race-1",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: provThreadId,
            turnId: provTurnId,
            itemId: "cmd-race-1",
            command: "echo 1",
            startedAtMs: WIRE_TS_MS,
          },
        });
        yield* harness.sendJsonl({
          id: "req-dup-remote",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: provThreadId,
            turnId: provTurnId,
            itemId: "cmd-dup-remote",
            command: "echo 2",
            startedAtMs: WIRE_TS_MS,
          },
        });

        // Wait until both pending requests are registered before racing resolutions.
        const sub = yield* runtime.subscribeEvents();
        yield* harness.sendJsonl({
          id: "req-sync-check",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: provThreadId,
            turnId: provTurnId,
            itemId: "cmd-sync-check",
            command: "echo sync",
            startedAtMs: WIRE_TS_MS,
          },
        });
        yield* withLiveTimeout(
          collectEventsUntil(sub.events, (items) =>
            items.some(
              (e) =>
                e.type === "runtime_request.updated" && e.request.id === "req-sync-check",
            ),
          ),
          "pending requests registered",
        );

        // Race local respond with remote serverRequest/resolved for req-race-1.
        yield* runtime.respondToRuntimeRequest({
          requestId: "req-race-1",
          kind: "approval",
          decision: "accept",
        });
        expect(yield* takeOutgoingResponse(harness, "req-race-1")).toStrictEqual({
          id: "req-race-1",
          result: { decision: "accept" },
        });
        yield* harness.sendJsonl({
          method: "serverRequest/resolved",
          params: { threadId: provThreadId, requestId: "req-race-1" },
        });

        // Duplicate serverRequest/resolved for req-dup-remote; subsequent local respond must fail.
        yield* harness.sendJsonl({
          method: "serverRequest/resolved",
          params: { threadId: provThreadId, requestId: "req-dup-remote" },
        });
        yield* harness.sendJsonl({
          method: "serverRequest/resolved",
          params: { threadId: provThreadId, requestId: "req-dup-remote" },
        });

        // Fence request ensures all prior notifications have been processed.
        yield* harness.sendJsonl({
          id: "req-fence",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: provThreadId,
            turnId: provTurnId,
            itemId: "cmd-fence",
            command: "echo fence",
            startedAtMs: WIRE_TS_MS,
          },
        });

        const events = yield* withLiveTimeout(
          Fiber.join(allRequestEventsFiber),
          "request resolution race events",
        );

        const lateErr = yield* Effect.flip(
          runtime.respondToRuntimeRequest({
            requestId: "req-dup-remote",
            kind: "approval",
            decision: "accept",
          }),
        );
        expect(lateErr.code).toBe("codex.request_not_found");

        const raceResolved = events.filter(
          (e) =>
            e.type === "runtime_request.updated" &&
            e.request.id === "req-race-1" &&
            e.request.status === "resolved",
        );
        const dupRemoteResolved = events.filter(
          (e) =>
            e.type === "runtime_request.updated" &&
            e.request.id === "req-dup-remote" &&
            e.request.status === "resolved",
        );
        expect(raceResolved).toHaveLength(1);
        expect(dupRemoteResolved).toHaveLength(1);
      }),
  );

  it.effect(
    "preserves pending state and does not emit resolved when transport fails during respond",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness();
        const runtime = yield* openReadySession(harness);
        const { providerThreadId: provThreadId, providerTurnId: provTurnId } = yield* startTestTurn(
          harness,
          runtime,
          {
            threadId: "thread-req-fail",
            runId: "run-req-fail",
            attemptId: "attempt-req-fail",
            prompt: "fail respond",
          },
        );

        const pendingSub = yield* runtime.subscribeEvents();
        const pendingFiber = yield* collectEventsUntil(pendingSub.events, (items) =>
          items.some(
            (e) =>
              e.type === "runtime_request.updated" &&
              e.request.id === "req-send-fail" &&
              e.request.status === "pending",
          ),
        ).pipe(Effect.forkChild);

        yield* harness.sendJsonl({
          id: "req-send-fail",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: provThreadId,
            turnId: provTurnId,
            itemId: "cmd-fail",
            command: "echo fail",
            startedAtMs: WIRE_TS_MS,
          },
        });
        yield* withLiveTimeout(Fiber.join(pendingFiber), "pending before exit");

        assert(runtime.subscribeEvents !== undefined);
        const sub = yield* runtime.subscribeEvents();
        const subFiber = yield* Effect.flip(sub.events.pipe(Stream.runCollect)).pipe(
          Effect.forkChild,
        );

        yield* harness.exitWith(19);
        yield* harness.endInput;
        const streamErr = yield* withLiveTimeout(Fiber.join(subFiber), "stream failure");
        expect(streamErr.code).toBe("codex.process_exited");

        const respondErr = yield* Effect.flip(
          runtime.respondToRuntimeRequest({
            requestId: "req-send-fail",
            kind: "approval",
            decision: "accept",
          }),
        );
        expect(respondErr.code).toBe("codex.process_exited");
      }),
  );
});
