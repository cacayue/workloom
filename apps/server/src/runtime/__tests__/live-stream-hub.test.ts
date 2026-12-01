import { afterEach, assert, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import type { SessionNotice, ThreadLiveStreamEvent } from "@workloom/contracts";
import { LiveStreamHub } from "../live-stream-hub.ts";

const OWNER = {
  threadId: "thread-1",
  runId: "run-1",
  attemptId: "att-1",
} as const;

const AT = "2026-11-29T08:00:00.000Z";

describe("LiveStreamHub", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("emits null snapshot on idle subscribe and replays deduplicated session notices", () => {
    const hub = new LiveStreamHub();
    const notice: SessionNotice = {
      noticeId: "mcp:pencil",
      level: "warning",
      source: "mcp",
      title: "MCP 服务启动失败",
      message: "pencil：missing binary",
    };
    hub.onNotice("thread-1", notice);
    hub.onNotice("thread-1", notice);

    const events: ThreadLiveStreamEvent[] = [];
    const unsubscribe = hub.subscribe("thread-1", (event) => events.push(event));

    expect(events).toStrictEqual([
      { type: "live.snapshot", snapshot: null },
      { type: "live.notice", threadId: "thread-1", notice },
    ]);

    hub.onAttemptDispatched({ ...OWNER, providerId: "codex", startedAt: AT });
    const snapshotEvent = events.at(-1);
    assert(snapshotEvent?.type === "live.snapshot");
    expect(snapshotEvent.snapshot?.notices).toStrictEqual([notice]);
    expect(snapshotEvent.snapshot?.phase).toBe("preparing");

    unsubscribe();
    hub.closeAll();
  });

  it("coalesces message and reasoning deltas within 50ms and flushes pending frames before live.terminal", () => {
    const hub = new LiveStreamHub();
    const events: ThreadLiveStreamEvent[] = [];
    hub.subscribe("thread-1", (event) => events.push(event));

    hub.onAttemptDispatched({ ...OWNER, providerId: "codex", startedAt: AT });
    events.length = 0;

    hub.onSessionEvent({
      ...OWNER,
      pendingRequests: [],
      event: {
        type: "reasoning.updated",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        reasoning: { reasoningId: "r-1", providerTurnId: "pt-1", text: "step 1", streaming: true },
      },
    });
    hub.onSessionEvent({
      ...OWNER,
      pendingRequests: [],
      event: {
        type: "reasoning.updated",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        reasoning: { reasoningId: "r-1", providerTurnId: "pt-1", text: "step 1 + step 2", streaming: false },
      },
    });

    // Only phase transition emitted immediately; reasoning is throttled for 50ms.
    expect(events.map((e) => e.type)).toStrictEqual(["live.phase"]);

    vi.advanceTimersByTime(50);
    expect(events.map((e) => e.type)).toStrictEqual(["live.phase", "live.reasoning"]);
    expect(events[1]).toMatchObject({
      type: "live.reasoning",
      reasoning: { reasoningId: "r-1", text: "step 1 + step 2", streaming: false },
    });

    events.length = 0;
    hub.onSessionEvent({
      ...OWNER,
      pendingRequests: [],
      event: {
        type: "message.updated",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        message: { messageId: "m-1", providerTurnId: "pt-1", role: "assistant", text: "final text" },
      },
    });
    // Settling before 50ms flushes the queued message before emitting live.terminal.
    hub.onAttemptSettled(OWNER);
    expect(events.map((e) => e.type)).toStrictEqual(["live.phase", "live.message", "live.terminal"]);
    hub.closeAll();
  });

  it("emits tool_call immediately, throttles command_output.delta with 64KB tail cap, and pushes requests instantly", () => {
    const hub = new LiveStreamHub();
    const events: ThreadLiveStreamEvent[] = [];
    hub.subscribe("thread-1", (event) => events.push(event));
    hub.onAttemptDispatched({ ...OWNER, providerId: "codex", startedAt: AT });
    events.length = 0;

    hub.onSessionEvent({
      ...OWNER,
      pendingRequests: [],
      event: {
        type: "tool_call.updated",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        toolCall: {
          toolCallId: "cmd-1",
          providerTurnId: "pt-1",
          name: "echo hi",
          status: "running",
          actionKind: "command",
          title: "执行 echo hi",
          target: "echo hi",
        },
      },
    });
    expect(events.map((e) => e.type)).toStrictEqual(["live.tool_call", "live.phase"]);

    events.length = 0;
    const bigChunk = "a".repeat(70_000);
    hub.onSessionEvent({
      ...OWNER,
      pendingRequests: [],
      event: {
        type: "command_output.delta",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        toolCallId: "cmd-1",
        stream: "stdout",
        delta: bigChunk + "TAIL",
      },
    });
    expect(events).toHaveLength(0);
    vi.advanceTimersByTime(50);
    expect(events).toHaveLength(1);
    const toolEvent = events[0];
    assert(toolEvent?.type === "live.tool_call");
    expect(toolEvent.toolCall.detail?.output?.length).toBe(65_536);
    expect(toolEvent.toolCall.detail?.output?.endsWith("TAIL")).toBe(true);

    events.length = 0;
    const request = {
      id: "req-1",
      providerSessionId: "sess-1",
      providerTurnId: "pt-1",
      status: "pending" as const,
      kind: "approval" as const,
      prompt: "echo hi",
      allowedDecisions: ["accept", "decline"] as const,
    };
    const pendingRequests = [request];
    hub.onSessionEvent({
      ...OWNER,
      pendingRequests,
      event: {
        type: "runtime_request.updated",
        scope: "turn",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        request,
      },
    });
    expect(events).toStrictEqual([
      { type: "live.request", threadId: "thread-1", pendingRequests },
      { type: "live.phase", ...OWNER, phase: "waiting_request", startedAt: AT },
    ]);

    events.length = 0;
    hub.updateRequests(OWNER, []);
    expect(events).toStrictEqual([
      { type: "live.request", threadId: "thread-1", pendingRequests: [] },
      { type: "live.phase", ...OWNER, phase: "tool", startedAt: AT },
    ]);
    hub.closeAll();
  });

  it("caps single tool output tail by 64 KiB UTF-8 bytes without splitting multibyte Chinese or emoji characters", () => {
    const hub = new LiveStreamHub();
    const events: ThreadLiveStreamEvent[] = [];
    hub.subscribe("thread-1", (event) => events.push(event));
    hub.onAttemptDispatched({ ...OWNER, providerId: "codex", startedAt: AT });
    events.length = 0;

    // 30,000 Chinese chars = 90,000 UTF-8 bytes (> 65,536 bytes, while UTF-16 length is only 30,000).
    for (const prefix of ["", "a", "ab", "abc"]) {
      const toolCallId = `cmd-zh-${prefix.length}`;
      const payload = prefix + "中".repeat(25_000) + "文".repeat(5_000) + "🚀结尾";
      hub.onSessionEvent({
        ...OWNER,
        pendingRequests: [],
        event: {
          type: "command_output.delta",
          providerSessionId: "sess-1",
          at: AT,
          ...OWNER,
          providerThreadId: "pth-1",
          providerTurnId: "pt-1",
          toolCallId,
          stream: "stdout",
          delta: payload,
        },
      });
    }

    vi.advanceTimersByTime(50);

    const toolEvents = events.filter(
      (event): event is Extract<ThreadLiveStreamEvent, { type: "live.tool_call" }> =>
        event.type === "live.tool_call",
    );
    expect(toolEvents).toHaveLength(4);

    for (const toolEvent of toolEvents) {
      const output = toolEvent.toolCall.detail?.output;
      assert(output !== undefined);
      const byteLength = Buffer.byteLength(output, "utf8");
      expect(byteLength).toBeLessThanOrEqual(65_536);
      expect(byteLength).toBeGreaterThan(65_536 - 4);
      expect(output.includes("\uFFFD")).toBe(false);
      expect(output.endsWith("🚀结尾")).toBe(true);
      expect(output.startsWith("中")).toBe(true);
    }

    // Aggregate tool_call.updated output over 64 KiB also enforces the UTF-8 byte cap.
    events.length = 0;
    hub.onSessionEvent({
      ...OWNER,
      pendingRequests: [],
      event: {
        type: "tool_call.updated",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        toolCall: {
          toolCallId: "cmd-agg",
          providerTurnId: "pt-1",
          name: "cat zh.txt",
          status: "completed",
          actionKind: "command",
          detail: { output: "汉".repeat(30_000) + "尾" },
        },
      },
    });
    const aggEvent = events.find(
      (event): event is Extract<ThreadLiveStreamEvent, { type: "live.tool_call" }> =>
        event.type === "live.tool_call",
    );
    assert(aggEvent !== undefined);
    const aggOutput = aggEvent.toolCall.detail?.output;
    assert(aggOutput !== undefined);
    expect(Buffer.byteLength(aggOutput, "utf8")).toBe(65_535);
    expect(aggOutput.includes("\uFFFD")).toBe(false);
    expect(aggOutput.endsWith("汉尾")).toBe(true);

    // Preserves #94 timelineOrder projection and flushes queued output before live.terminal.
    events.length = 0;
    const timelineOrder = [
      { kind: "tool_call" as const, refId: "cmd-agg", seq: 1, startedAt: AT, finishedAt: AT },
    ];
    hub.updateTimeline(OWNER, timelineOrder);
    expect(events).toHaveLength(1);
    assert(events[0]?.type === "live.snapshot");
    expect(events[0].snapshot?.timelineOrder).toStrictEqual(timelineOrder);

    events.length = 0;
    hub.onSessionEvent({
      ...OWNER,
      pendingRequests: [],
      event: {
        type: "command_output.delta",
        providerSessionId: "sess-1",
        at: AT,
        ...OWNER,
        providerThreadId: "pth-1",
        providerTurnId: "pt-1",
        toolCallId: "cmd-flush",
        stream: "stdout",
        delta: "最终输出",
      },
    });
    hub.onAttemptSettled(OWNER);
    expect(events.map((event) => event.type)).toStrictEqual(["live.tool_call", "live.terminal"]);

    hub.closeAll();
  });
});
