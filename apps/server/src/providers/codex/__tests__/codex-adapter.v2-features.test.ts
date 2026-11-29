import { assert, describe, expect, it } from "@effect/vitest";
import { buildRuntimeInfoBlock } from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import {
  collectEventsUntil,
  makeFakeCodexHarness,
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

  it.effect("falls back to thread/resume.developerInstructions on -32602 and caches legacy capability", () =>
    Effect.gen(function* () {
      let turnCalls = 0;
      let resumeCalls = 0;
      const seenTurns: unknown[] = [];
      const seenResumes: unknown[] = [];
      const harness = yield* makeFakeCodexHarness({
        handlers: {
          "turn/start": (frame) =>
            Effect.sync(() => {
              turnCalls += 1;
              seenTurns.push(frame.params);
              const params = frame.params as Record<string, unknown>;
              if ("additionalContext" in params) {
                return {
                  kind: "error",
                  code: -32602,
                  message: "Unknown field: additionalContext",
                } satisfies RpcHandlerResult;
              }
              return {
                kind: "result",
                value: { turn: { id: `prov-turn-${turnCalls}` } },
              } satisfies RpcHandlerResult;
            }),
          "thread/resume": (frame) =>
            Effect.sync(() => {
              resumeCalls += 1;
              seenResumes.push(frame.params);
              return {
                kind: "result",
                value: { thread: { id: "prov-thread-1", turns: [] } },
              } satisfies RpcHandlerResult;
            }),
        },
      });
      const runtime = yield* openReadySession(harness);
      const provThreadId = yield* runtime.ensureThread({ threadId: "thread-legacy" });
      yield* takeOutgoingRequest(harness, "thread/start");

      const block = buildRuntimeInfoBlock({
        harness: "Codex",
        modelSlug: "gpt-6.2-sol",
        runtimeMode: "auto",
      });

      yield* runtime.startTurn({
        threadId: "thread-legacy",
        providerThreadId: provThreadId,
        runId: "run-1",
        attemptId: "att-1",
        prompt: "first",
        hostInstructions: [block],
      });
      // Second turn with same instructions should not probe additionalContext or re-send unchanged resume.
      yield* runtime.startTurn({
        threadId: "thread-legacy",
        providerThreadId: provThreadId,
        runId: "run-2",
        attemptId: "att-2",
        prompt: "second",
        hostInstructions: [block],
      });

      expect(resumeCalls).toBe(1);
      expect(seenResumes[0]).toMatchObject({
        threadId: provThreadId,
        developerInstructions: block.text,
      });
      expect(turnCalls).toBe(3); // 1 rejected probe + 2 clean sends
      expect("additionalContext" in (seenTurns[2] as Record<string, unknown>)).toBe(false);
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
                thread: {
                  id: "prov-thread-1",
                  name: "V2 features",
                  turns: [
                    {
                      id: "prov-turn-1",
                      status: "completed",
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
                          changes: [{ path: "src/app.ts", diff: "+line1\n+line2\n-old" }],
                        },
                      ],
                    },
                  ],
                },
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
          item: { id: "r-1", type: "reasoning", summary: ["Checked "], content: ["files"] },
        },
      });
      yield* harness.sendJsonl({
        method: "item/completed",
        params: {
          threadId: providerThreadId,
          turnId: providerTurnId,
          item: {
            id: "fc-1",
            type: "fileChange",
            status: "completed",
            changes: [{ path: "src/app.ts", diff: "+a\n+b\n-c" }],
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
});
