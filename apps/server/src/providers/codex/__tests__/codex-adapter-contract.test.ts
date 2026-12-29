import { assert, describe, expect, it } from "@effect/vitest";
import type { RuntimeMode } from "@workloom/contracts";
import type { ProviderSessionError, ProviderSessionEvent } from "@workloom/provider-core";
import * as PlatformError from "effect/PlatformError";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import {
  WIRE_TS_MS,
  collectEventsUntil,
  makeFakeCodexHarness,
  makeOpenInput,
  makeWireThread,
  openReadySession,
  startTestTurn,
  takeOutgoingRequest,
  takeOutgoingResponse,
} from "./codex-adapter.testkit.ts";
import { withLiveTimeout } from "./fake-process.testkit.ts";

describe("CodexAdapter: server requests, approvals, user input, and error branches", () => {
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
        const releaseWrite = yield* Deferred.make<void>();
        const harness = yield* makeFakeCodexHarness({ writeResponse: Deferred.await(releaseWrite) });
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

        const events: Array<ProviderSessionEvent> = [];
        const pendingIds = new Set<string>();
        const bothPending = yield* Deferred.make<void>();
        const remoteResolved = yield* Deferred.make<void>();
        const fenced = yield* Deferred.make<void>();
        const allSub = yield* runtime.subscribeEvents();
        const collector = yield* allSub.events.pipe(
          Stream.runForEach((e) =>
            Effect.gen(function* () {
              events.push(e);
              if (e.type !== "runtime_request.updated") return;
              if (e.request.status === "pending") {
                pendingIds.add(e.request.id);
                if (pendingIds.has("req-race-1") && pendingIds.has("req-dup-remote")) {
                  yield* Deferred.succeed(bothPending, undefined).pipe(Effect.ignore);
                }
                if (e.request.id === "req-fence") {
                  yield* Deferred.succeed(fenced, undefined).pipe(Effect.ignore);
                }
              } else if (e.request.id === "req-race-1" && e.request.status === "resolved") {
                yield* Deferred.succeed(remoteResolved, undefined).pipe(Effect.ignore);
              }
            }),
          ),
          Effect.forkChild,
        );

        yield* harness.sendJsonl({
          id: "req-race-1",
          method: "item/commandExecution/requestApproval",
          params: { threadId: provThreadId, turnId: provTurnId, itemId: "cmd-race-1", command: "echo 1", startedAtMs: WIRE_TS_MS },
        });
        yield* harness.sendJsonl({
          id: "req-dup-remote",
          method: "item/commandExecution/requestApproval",
          params: { threadId: provThreadId, turnId: provTurnId, itemId: "cmd-dup-remote", command: "echo 2", startedAtMs: WIRE_TS_MS },
        });
        yield* withLiveTimeout(Deferred.await(bothPending), "pending requests registered");

        // Race local respond with remote serverRequest/resolved for req-race-1.
        const local = yield* runtime.respondToRuntimeRequest({
          requestId: "req-race-1",
          kind: "approval",
          decision: "accept",
        }).pipe(Effect.forkChild);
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

        yield* withLiveTimeout(Deferred.await(remoteResolved), "server resolution while local write pending");
        yield* Deferred.succeed(releaseWrite, undefined);
        yield* Fiber.join(local);

        // Single fence request ensures all prior notifications have been processed.
        yield* harness.sendJsonl({
          id: "req-fence",
          method: "item/commandExecution/requestApproval",
          params: { threadId: provThreadId, turnId: provTurnId, itemId: "cmd-fence", command: "echo fence", startedAtMs: WIRE_TS_MS },
        });
        yield* withLiveTimeout(Deferred.await(fenced), "request resolution race events");
        yield* Fiber.interrupt(collector);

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
    "keeps the approval pending when its response fails at stdin",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeFakeCodexHarness({ writeResponse: Effect.fail(PlatformError.systemError({
          _tag: "BadResource", module: "ChildProcess", method: "stdin", syscall: "write", description: "EPIPE",
        })) });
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

        const reply = { requestId: "req-send-fail", kind: "approval", decision: "accept" } as const;
        const attempted = yield* Effect.exit(runtime.respondToRuntimeRequest(reply)).pipe(Effect.forkChild);
        yield* takeOutgoingResponse(harness, reply.requestId);
        yield* harness.exitWith(19);
        const result = yield* withLiveTimeout(Fiber.join(attempted), "failed response write");
        const retry = yield* Effect.flip(runtime.respondToRuntimeRequest(reply));
        expect({ first: result._tag, retry: retry.code }).toEqual({ first: "Failure", retry: "codex.process_exited" });
      }),
  );

  it.effect("applies model and option changes in place and reopens across instances", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const plan = harness.adapter.planSelectionTransition;
      assert(plan !== undefined);

      const current = { instanceId: "codex-default", model: "a" };
      const requested = { ...current, model: "b", options: [{ id: "reasoningEffort", value: "high" }] };
      expect(yield* plan({ current, requested: { ...current, model: "b" } })).toEqual({ kind: "apply-in-place" });
      expect(yield* plan({ current, requested: { ...current, options: requested.options } })).toEqual({ kind: "apply-in-place" });
      expect(yield* plan({ current, requested: { ...current, instanceId: "another" } })).toEqual({ kind: "reopen-session" });

      const runtime = yield* openReadySession(harness, makeOpenInput({ selection: current }));
      const threadId = "thread";
      const providerThreadId = yield* runtime.ensureThread({ threadId });
      yield* takeOutgoingRequest(harness, "thread/start");
      assert(runtime.applyModelSelection !== undefined);
      yield* runtime.applyModelSelection({ threadId, providerThreadId, selection: requested });
      yield* runtime.startTurn({ threadId, providerThreadId, runId: "run", attemptId: "attempt", prompt: "continue" });
      expect((yield* takeOutgoingRequest(harness, "turn/start")).params).toMatchObject({
        model: "b", effort: "high",
        collaborationMode: { mode: "default", settings: { model: "b", reasoning_effort: "high" } },
      });
      expect(harness.commands).toHaveLength(1);
    }),
  );

  it.effect("replaces streamed plan text with one authoritative proposal in live and reopened history", () =>
    Effect.gen(function* () {
      const item = { type: "plan", id: "proposal", text: "Final proposal" };
      const turn = { id: "prov-turn-1", status: "completed", error: null, items: [item] };
      const harness = yield* makeFakeCodexHarness({ handlers: {
        "thread/read": () => Effect.succeed({ kind: "result", value: { thread: makeWireThread({ turns: [turn] }) } }),
      } });
      const runtime = yield* openReadySession(harness, makeOpenInput({
        policy: { interactionMode: "plan", runtimeMode: "read-only" },
        selection: { instanceId: "codex-default", model: "b", options: [{ id: "reasoningEffort", value: "high" }] },
      }));
      const threadId = "planning";
      const providerThreadId = yield* runtime.ensureThread({ threadId });
      yield* takeOutgoingRequest(harness, "thread/start");
      const turnId = yield* runtime.startTurn({ threadId, providerThreadId, runId: "run", attemptId: "attempt", prompt: "plan" });
      expect((yield* takeOutgoingRequest(harness, "turn/start")).params).toMatchObject({
        collaborationMode: { mode: "plan", settings: { model: "b", reasoning_effort: "high", developer_instructions: null } },
        sandboxPolicy: { type: "readOnly" }, approvalPolicy: "never",
      });
      const ids = { threadId: providerThreadId, turnId };
      const sub = yield* runtime.subscribeEvents();
      const received = yield* collectEventsUntil(sub.events,
        events => events.some(e => e.type === "turn.terminal")).pipe(Effect.forkChild);
      yield* harness.sendJsonl({ method: "item/started", params: { ...ids, startedAtMs: WIRE_TS_MS, item: { ...item, text: "" } } });
      for (const delta of ["Draft", " proposal"]) {
        yield* harness.sendJsonl({ method: "item/plan/delta", params: { ...ids, itemId: item.id, delta } });
      }
      yield* harness.sendJsonl({ method: "item/completed", params: { ...ids, completedAtMs: WIRE_TS_MS, item } });
      yield* harness.sendJsonl({ method: "turn/completed", params: { threadId: providerThreadId, turn } });
      const events = yield* withLiveTimeout(Fiber.join(received), "plan completion");
      const messages = events.filter(e => e.type === "message.updated").map(e => e.message);
      const message = { messageId: item.id, providerTurnId: turnId, role: "assistant", text: item.text };
      expect(messages).toEqual(["", "Draft", "Draft proposal", item.text].map(text => ({ ...message, text })));
      const history = yield* runtime.readThreadSnapshot({ threadId, providerThreadId });
      expect(history.messages).toEqual([message]);
      expect(history.toolCalls).toEqual([]);
    }),
  );

  it.effect("attaches the native auto-review denial only to its declined command", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeCodexHarness();
      const runtime = yield* openReadySession(harness);
      const turn = yield* startTestTurn(harness, runtime, {
        threadId: "review", runId: "run", attemptId: "attempt",
      });
      const ids = { threadId: turn.providerThreadId, turnId: turn.providerTurnId };
      const sub = yield* runtime.subscribeEvents();
      const received = yield* collectEventsUntil(sub.events,
        items => items.filter(item => item.type === "tool_call.updated").length === 2,
      ).pipe(Effect.forkChild);
      yield* harness.sendJsonl({ method: "item/autoApprovalReview/completed", params: {
        ...ids, reviewId: "r", targetItemId: "b", startedAtMs: 1, completedAtMs: 2, decisionSource: "agent",
        action: { type: "command", source: "shell", command: "git add calc.mjs", cwd: "/repo" },
        review: { status: "denied", rationale: "permission denied", riskLevel: null, userAuthorization: null },
      } });
      for (const id of ["a", "b"]) {
        yield* harness.sendJsonl({ method: "item/completed", params: { ...ids, completedAtMs: WIRE_TS_MS, item: {
          id, type: "commandExecution", command: "git add calc.mjs", cwd: "/repo", source: "agent",
          status: "declined", commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null,
          pluginId: null, scriptPath: null, processId: null,
        } } });
      }
      const events = yield* withLiveTimeout(Fiber.join(received), "declined commands");
      const calls = events.filter(event => event.type === "tool_call.updated").map(event => event.toolCall);
      expect(calls).toMatchObject([
        { toolCallId: "a", status: "failed" },
        { toolCallId: "b", status: "failed" },
      ]);
      expect(calls[0]?.detail?.output).toBeUndefined();
      expect(calls[1]?.detail?.output).toContain("permission denied");
    }),
  );

  const modeCases: ReadonlyArray<{
    readonly mode: RuntimeMode;
    readonly approvalPolicy: string;
    readonly sandbox: string;
    readonly sandboxPolicyType: string;
  }> = [
    {
      mode: "read-only", approvalPolicy: "never", sandbox: "read-only", sandboxPolicyType: "readOnly",
    },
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
          config: { "tools.update_plan.enabled": true },
          developerInstructions: expect.any(String),
          cwd: "/repo/app",
          model: "test-model-a",
          approvalsReviewer: mode === "auto" ? "auto_review" : "user",
          approvalPolicy,
          sandbox,
        });

        yield* runtime.resumeThread({
          threadId: "thread-1",
          providerThreadId: provThreadId,
        });
        const resumeReq = yield* takeOutgoingRequest(harness, "thread/resume");
        expect(resumeReq.params).toStrictEqual({
          config: { "tools.update_plan.enabled": true },
          threadId: "prov-thread-1",
          developerInstructions: expect.any(String),
          cwd: "/repo/app",
          model: "test-model-a",
          approvalsReviewer: mode === "auto" ? "auto_review" : "user",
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
          approvalsReviewer: mode === "auto" ? "auto_review" : "user",
          approvalPolicy,
          sandboxPolicy: { type: sandboxPolicyType },
          collaborationMode: {
            mode: "default",
            settings: { model: "test-model-a", reasoning_effort: "high", developer_instructions: null },
          },
          effort: "high",
        });
      }),
  );

  it.effect(
    "interrupts a streaming turn and waits for turn/completed",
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

        yield* harness.sendJsonl({ method: "item/agentMessage/delta", params: { threadId: provThreadId, turnId: provTurnId, itemId: "partial", delta: "Thinking" } });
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
        expect(received).toContainEqual(expect.objectContaining({ type: "message.updated" }));
        expect(terminal.status).toBe("interrupted");
        expect(terminal.threadId).toBe("thread-interrupt");
        expect(terminal.providerThreadId).toBe(provThreadId);
        expect(terminal.runId).toBe("run-interrupt");
        expect(terminal.attemptId).toBe("attempt-interrupt");
        expect(terminal.providerTurnId).toBe(provTurnId);
      }),
  );

  it.effect("declares the Codex session capabilities", () =>
    Effect.gen(function* () {
      const { adapter } = yield* makeFakeCodexHarness();
      expect(yield* adapter.getCapabilities()).toMatchObject({
        supportsResume: true, supportsInterrupt: true, supportsSteer: true,
        supportsFork: true, supportsModelSelection: true, supportsEventSubscription: true,
      });
    }),
  );
});
