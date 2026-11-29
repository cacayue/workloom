import type { Attempt, Run, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { settleDraft } from "../conversation-state";
import { editDraft, generalBinding, openOrReuseDraft, updateThreadInput, useDraftStore } from "../draft-store";

function makeSnapshot(
  threadId: string,
  runs: readonly Run[],
  options?: {
    attempts?: readonly Attempt[];
    history?: ThreadSnapshotWithHistory["history"];
  },
): ThreadSnapshotWithHistory {
  return {
    thread: {
      id: threadId,
      projectId: null,
      worktreeId: null,
      title: "正式对话",
      settledAt: null,
      createdAt: "2026-11-29T10:00:00.000Z",
      updatedAt: "2026-11-29T10:00:00.000Z",
      latestProvider: "codex-default",
      block: null,
    },
    runs,
    attempts: options?.attempts ?? [],
    bindings: [],
    pendingRequests: [],
    throughSeq: 1,
    history: options?.history ?? null,
  };
}

describe("conversation-state settleDraft snapshot takeover protection", () => {
  beforeEach(() => {
    useDraftStore.setState({
      optionsByModel: {},
      lastRuntimeMode: "auto",
      drafts: {},
      threadInputs: {},
      lastWorktreeByProject: {},
      lastUsedProjectId: null,
    });
  });

  it("never overwrites unsent prompt in formal thread or unrelated drafts when snapshots arrive", () => {
    const draft = openOrReuseDraft(generalBinding);
    editDraft(draft.id, { prompt: "草稿页未发内容" });
    updateThreadInput("thread-a", () => ({
      prompt: "正式线程 A 未发送输入",
      selection: { instanceId: "codex-default", model: "gpt-5.4" },
    }));
    updateThreadInput("thread-b", () => ({ prompt: "正式线程 B 未发送输入" }));

    const runningRun: Run = {
      id: "run-1",
      threadId: "thread-a",
      status: "running",
      createdAt: "2026-11-29T10:00:00.000Z",
      startedAt: "2026-11-29T10:00:01.000Z",
    };

    settleDraft(makeSnapshot("thread-a", [runningRun]));

    expect(useDraftStore.getState().threadInputs["thread-a"]).toEqual({
      prompt: "正式线程 A 未发送输入",
      selection: { instanceId: "codex-default", model: "gpt-5.4" },
    });
    expect(useDraftStore.getState().threadInputs["thread-b"]?.prompt).toBe("正式线程 B 未发送输入");
    expect(useDraftStore.getState().drafts[draft.id]?.prompt).toBe("草稿页未发内容");
  });

  it("clears only pendingMessage when history catches up or run ends, preserving newly typed unsent prompt", () => {
    const selection = { instanceId: "codex-default", model: "gpt-5.4" };
    updateThreadInput("thread-a", () => ({
      prompt: "下一条正在输入的草稿",
      selection,
      pendingMessage: { runId: "run-1", text: "上一条刚发出的消息" },
    }));

    // Snapshot with matching user message in history clears pendingMessage only.
    const runningRun: Run = {
      id: "run-1",
      threadId: "thread-a",
      status: "running",
      createdAt: "2026-11-29T10:00:00.000Z",
      startedAt: "2026-11-29T10:00:01.000Z",
    };
    const attempt: Attempt = {
      id: "att-1",
      runId: "run-1",
      instanceId: "codex-default",
      providerThreadId: "pt-1",
      dispatchedAt: "2026-11-29T10:00:00.500Z",
      dispatch: { kind: "possiblyDelivered", loss: null },
      native: { kind: "identified", turnId: "turn-1", startedAt: "2026-11-29T10:00:01.000Z" },
      release: null,
    };

    settleDraft(makeSnapshot("thread-a", [runningRun], {
      attempts: [attempt],
      history: [{
        binding: { instanceId: "codex-default", providerThreadId: "pt-1" },
        status: "available",
        value: {
          threadId: "thread-a",
          providerThreadId: "pt-1",
          capturedAt: "2026-11-29T10:00:02.000Z",
          title: null,
          latestTurn: null,
          messages: [{
            messageId: "m-1",
            role: "user",
            text: "上一条刚发出的消息",
            providerTurnId: "turn-1",
          }],
          toolCalls: [],
          pendingRequests: [],
        },
      }],
    }));

    expect(useDraftStore.getState().threadInputs["thread-a"]).toEqual({
      prompt: "下一条正在输入的草稿",
      selection,
    });

    // Ended run also clears pendingMessage while preserving newly typed prompt.
    updateThreadInput("thread-a", current => ({
      ...current,
      pendingMessage: { runId: "run-2", text: "第二条消息" },
    }));
    const succeededRun: Run = {
      id: "run-2",
      threadId: "thread-a",
      status: "succeeded",
      createdAt: "2026-11-29T10:01:00.000Z",
      startedAt: "2026-11-29T10:01:01.000Z",
      finishedAt: "2026-11-29T10:01:02.000Z",
      result: null,
    };

    settleDraft(makeSnapshot("thread-a", [succeededRun]));
    expect(useDraftStore.getState().threadInputs["thread-a"]).toEqual({
      prompt: "下一条正在输入的草稿",
      selection,
    });
  });

  it("handles acceptedRun transitions: preserves prompt on queued and WorktreeUnavailable failure, promotes to pendingMessage on running", () => {
    const selection = { instanceId: "codex-default", model: "gpt-5.4" };

    // 1. Queued run keeps prompt and acceptedRun intact.
    updateThreadInput("thread-q", () => ({
      prompt: "排队中的消息",
      selection,
      commandId: "cmd-q",
      acceptedRun: "run-q",
    }));
    settleDraft(makeSnapshot("thread-q", [{
      id: "run-q",
      threadId: "thread-q",
      status: "queued",
      createdAt: "2026-11-29T10:00:00.000Z",
    }]));
    expect(useDraftStore.getState().threadInputs["thread-q"]).toEqual({
      prompt: "排队中的消息",
      selection,
      commandId: "cmd-q",
      acceptedRun: "run-q",
    });

    // 2. Running run promotes prompt into pendingMessage and clears prompt/acceptedRun.
    settleDraft(makeSnapshot("thread-q", [{
      id: "run-q",
      threadId: "thread-q",
      status: "running",
      createdAt: "2026-11-29T10:00:00.000Z",
      startedAt: "2026-11-29T10:00:01.000Z",
    }]));
    expect(useDraftStore.getState().threadInputs["thread-q"]).toEqual({
      prompt: "",
      selection,
      pendingMessage: { runId: "run-q", text: "排队中的消息" },
    });

    // 3. WorktreeUnavailable failure preserves user's prompt so they can reselect worktree and resend.
    updateThreadInput("thread-wt", () => ({
      prompt: "不能丢失的长提示词",
      selection,
      commandId: "cmd-wt",
      acceptedRun: "run-wt",
    }));
    settleDraft(makeSnapshot("thread-wt", [{
      id: "run-wt",
      threadId: "thread-wt",
      status: "failed",
      createdAt: "2026-11-29T10:00:00.000Z",
      finishedAt: "2026-11-29T10:00:01.000Z",
      error: { code: "Runtime:WorktreeUnavailable", message: "slot missing" },
    }]));
    expect(useDraftStore.getState().threadInputs["thread-wt"]).toEqual({
      prompt: "不能丢失的长提示词",
      selection,
    });

    // 4. Succeeded run clears acceptedRun and prompt while preserving selection.
    updateThreadInput("thread-ok", () => ({
      prompt: "已完成消息",
      selection,
      commandId: "cmd-ok",
      acceptedRun: "run-ok",
    }));
    settleDraft(makeSnapshot("thread-ok", [{
      id: "run-ok",
      threadId: "thread-ok",
      status: "succeeded",
      createdAt: "2026-11-29T10:00:00.000Z",
      startedAt: "2026-11-29T10:00:01.000Z",
      finishedAt: "2026-11-29T10:00:02.000Z",
      result: null,
    }]));
    expect(useDraftStore.getState().threadInputs["thread-ok"]).toEqual({
      prompt: "",
      selection,
    });
  });
});
