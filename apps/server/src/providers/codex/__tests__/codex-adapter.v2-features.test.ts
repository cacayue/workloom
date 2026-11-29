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
                  value: { thread: { id: "prov-thread-1", turns: [] } },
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
