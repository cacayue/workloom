import type { LaunchThreadBody, LaunchThreadResult, ThreadSummary } from "@workloom/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/api/orpc-client";

const storageMap = new Map<string, string>();
const memoryStorage: Storage = {
  get length() { return storageMap.size; },
  clear() { storageMap.clear(); },
  getItem(key: string) { return storageMap.get(key) ?? null; },
  key(index: number) { return [...storageMap.keys()][index] ?? null; },
  removeItem(key: string) { storageMap.delete(key); },
  setItem(key: string, value: string) { storageMap.set(key, value); },
};

vi.stubGlobal("localStorage", memoryStorage);

const launchMock = vi.fn<(body: LaunchThreadBody) => Promise<LaunchThreadResult>>();
vi.mock("../api", () => ({
  threads: { launch: launchMock },
}));

const {
  discardDraft,
  editDraft,
  generalBinding,
  openOrReuseDraft,
  promoteDraft,
  reconcilePromotedDrafts,
  rememberModelOptions,
  restoreModelOptions,
  updateThreadInput,
  useDraftStore,
} = await import("../draft-store");

function makeThreadSummary(id: string, title = "已创建对话"): ThreadSummary {
  return {
    id,
    projectId: null,
    worktreeId: null,
    title,
    settledAt: null,
    createdAt: "2026-11-29T10:00:00.000Z",
    updatedAt: "2026-11-29T10:00:00.000Z",
    latestProvider: "codex-default",
    block: null,
  };
}

function resetStore() {
  storageMap.clear();
  useDraftStore.setState({
    optionsByModel: {},
    lastRuntimeMode: "auto",
    drafts: {},
    threadInputs: {},
    lastWorktreeByProject: {},
    lastUsedProjectId: null,
  });
}

describe("draft-store unsent content protection and promotion retries", () => {
  beforeEach(() => {
    resetStore();
    launchMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps storage key workloom:draft-sessions:v1 and persists optionsByModel", () => {
    expect(useDraftStore.persist.getOptions().name).toBe("workloom:draft-sessions:v1");

    rememberModelOptions({
      instanceId: "codex-default",
      model: "gpt-5.4",
      options: [{ id: "reasoningEffort", value: "high" }],
    });

    expect(restoreModelOptions({ instanceId: "codex-default", model: "gpt-5.4" })).toEqual({
      instanceId: "codex-default",
      model: "gpt-5.4",
      options: [{ id: "reasoningEffort", value: "high" }],
    });
    expect(storageMap.has("workloom:draft-sessions:v1")).toBe(true);
  });

  it("never overwrites or removes a draft containing user content when opening another draft", () => {
    const first = openOrReuseDraft(generalBinding);
    editDraft(first.id, { prompt: "我的未发送草稿" });

    // Opening a new draft in the same scope creates a separate draft instead of reusing the dirty one.
    const second = openOrReuseDraft(generalBinding, first.id);
    expect(second.id).not.toBe(first.id);
    expect(second.removed).toBeUndefined();
    expect(useDraftStore.getState().drafts[first.id]?.prompt).toBe("我的未发送草稿");

    // Reusing an empty draft in the same scope succeeds without touching the dirty draft.
    const third = openOrReuseDraft(generalBinding);
    expect(third.id).toBe(second.id);
    expect(useDraftStore.getState().drafts[first.id]?.prompt).toBe("我的未发送草稿");
  });

  it("preserves user prompt and frozen commandId across transient failure retries, and preserves existing threadInput on promotion", async () => {
    const { id } = openOrReuseDraft(generalBinding);
    const selection = { instanceId: "codex-default", model: "gpt-5.4" };
    editDraft(id, { prompt: "首条未发送消息", selection });

    const onPromoted = vi.fn<(draftId: string, thread: ThreadSummary) => void>();
    launchMock.mockRejectedValueOnce(new Error("network down"));

    await promoteDraft(id, onPromoted, selection, "auto");

    const afterFailure = useDraftStore.getState().drafts[id];
    expect(afterFailure?.phase).toBe("editing");
    expect(afterFailure?.prompt).toBe("首条未发送消息");
    expect(afterFailure?.pending).toBeDefined();
    const frozenCommandId = afterFailure!.pending!.commandId;
    const frozenThreadId = afterFailure!.pending!.threadId;

    // Editing or discarding a frozen pending draft is blocked so the in-flight payload stays intact.
    expect(editDraft(id, { prompt: "尝试覆盖" })).toEqual([]);
    expect(discardDraft(id)).toBe(false);
    expect(useDraftStore.getState().drafts[id]?.prompt).toBe("首条未发送消息");

    // Pre-existing unsent text on the target threadId (if any) must not be clobbered on finalize.
    updateThreadInput(frozenThreadId, current => ({ ...current, prompt: "已预填内容" }));

    const thread = makeThreadSummary(frozenThreadId, "首条未发送消息");
    launchMock.mockResolvedValueOnce({
      kind: "accepted",
      receipt: {
        scope: "local",
        commandId: frozenCommandId,
        threadId: frozenThreadId,
        runId: "run-1",
        acceptedAt: "2026-11-29T10:00:00.000Z",
      },
      thread,
    });

    await promoteDraft(id, onPromoted, selection, "auto");

    expect(launchMock).toHaveBeenCalledTimes(2);
    expect(launchMock.mock.calls[1]?.[0].commandId).toBe(frozenCommandId);
    expect(launchMock.mock.calls[1]?.[0].threadId).toBe(frozenThreadId);
    expect(useDraftStore.getState().drafts[id]).toBeUndefined();
    expect(useDraftStore.getState().threadInputs[frozenThreadId]).toEqual({
      prompt: "已预填内容",
      selection,
      pendingMessage: { runId: "run-1", text: "首条未发送消息" },
    });
    expect(onPromoted).toHaveBeenCalledWith(id, thread);
  });

  it("retains user prompt on rejection, conflict, and receipt mismatch without losing draft text", async () => {
    const { id } = openOrReuseDraft(generalBinding);
    editDraft(id, { prompt: "保留我的输入" });
    const initialThreadId = useDraftStore.getState().drafts[id]!.reservedThreadId;

    // Thread:AlreadyExists clears frozen pending and rotates reservedThreadId while keeping prompt.
    launchMock.mockRejectedValueOnce(new ApiClientError({ code: "Thread:AlreadyExists", message: "exists" }, 409));
    await promoteDraft(id, vi.fn<(draftId: string, thread: ThreadSummary) => void>());
    const afterCollision = useDraftStore.getState().drafts[id]!;
    expect(afterCollision.prompt).toBe("保留我的输入");
    expect(afterCollision.pending).toBeUndefined();
    expect(afterCollision.reservedThreadId).not.toBe(initialThreadId);

    // commandConflict also preserves prompt and rotates reservedThreadId.
    const secondThreadId = afterCollision.reservedThreadId;
    launchMock.mockResolvedValueOnce({ kind: "commandConflict" });
    await promoteDraft(id, vi.fn<(draftId: string, thread: ThreadSummary) => void>());
    const afterConflict = useDraftStore.getState().drafts[id]!;
    expect(afterConflict.prompt).toBe("保留我的输入");
    expect(afterConflict.pending).toBeUndefined();
    expect(afterConflict.reservedThreadId).not.toBe(secondThreadId);

    // Receipt mismatch rolls back without dropping prompt or pending payload.
    const thirdThreadId = afterConflict.reservedThreadId;
    launchMock.mockResolvedValueOnce({
      kind: "accepted",
      receipt: {
        scope: "local",
        commandId: "wrong-command",
        threadId: thirdThreadId,
        runId: "run-bad",
        acceptedAt: "2026-11-29T10:00:00.000Z",
      },
      thread: makeThreadSummary(thirdThreadId),
    });
    await promoteDraft(id, vi.fn<(draftId: string, thread: ThreadSummary) => void>());
    const afterMismatch = useDraftStore.getState().drafts[id]!;
    expect(afterMismatch.prompt).toBe("保留我的输入");
    expect(afterMismatch.phase).toBe("editing");
    expect(afterMismatch.pending).toBeDefined();
  });

  it("resets promoting phase on rehydrate while keeping pending payload, then reconciles on thread list snapshot", async () => {
    const persisted = {
      state: {
        optionsByModel: {},
        lastRuntimeMode: "auto",
        drafts: {
          "draft-rehydrate": {
            id: "draft-rehydrate",
            reservedThreadId: "thread-rehydrated",
            binding: generalBinding,
            prompt: "刷新前正在发送",
            phase: "promoting",
            pending: {
              commandId: "cmd-rehydrate",
              threadId: "thread-rehydrated",
              binding: generalBinding,
              prompt: "刷新前正在发送",
              policy: { runtimeMode: "auto" },
            },
          },
        },
        threadInputs: {},
        lastWorktreeByProject: {},
        lastUsedProjectId: null,
      },
      version: 0,
    };
    storageMap.set("workloom:draft-sessions:v1", JSON.stringify(persisted));

    await useDraftStore.persist.rehydrate();

    const rehydrated = useDraftStore.getState().drafts["draft-rehydrate"];
    expect(rehydrated?.phase).toBe("editing");
    expect(rehydrated?.prompt).toBe("刷新前正在发送");
    expect(rehydrated?.pending?.commandId).toBe("cmd-rehydrate");

    const thread = makeThreadSummary("thread-rehydrated", "刷新前正在发送");
    launchMock.mockResolvedValueOnce({
      kind: "accepted",
      receipt: {
        scope: "local",
        commandId: "cmd-rehydrate",
        threadId: "thread-rehydrated",
        runId: "run-rehydrated",
        acceptedAt: "2026-11-29T10:00:00.000Z",
      },
      thread,
    });

    const onPromoted = vi.fn<(draftId: string, thread: ThreadSummary) => void>();
    reconcilePromotedDrafts([thread], onPromoted);
    await vi.waitFor(() => expect(onPromoted).toHaveBeenCalledWith("draft-rehydrate", thread));
    expect(useDraftStore.getState().drafts["draft-rehydrate"]).toBeUndefined();
    expect(useDraftStore.getState().threadInputs["thread-rehydrated"]?.pendingMessage).toEqual({
      runId: "run-rehydrated",
      text: "刷新前正在发送",
    });
  });
});
