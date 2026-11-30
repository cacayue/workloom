import type { PendingRequest, ServerProvider, ThreadLiveSnapshot, ThreadSnapshotWithHistory, ThreadSummary } from "@workloom/contracts";
import { useDraftStore } from "@/features/thread/draft-store";
import { useUiStore } from "@/stores/ui-store";

export type Scene = "draft" | "sidebar" | "conversation" | "approval" | "question" | "failure" | "healthy" | "degraded" | "offline" | "reconnect";
const at = "2026-11-30T08:00:00Z";
const project = { id: "cafe", name: "66Cafe", status: "active", workspaceRoot: "/workspace/cafe", repositoryIdentity: null };
const slot = { id: "wt-1", projectId: project.id, checkoutPath: "/workspace/refund", readonly: false,
  git: { branch: "fix/partial-refund", head: null, locked: false, prunable: false } };
const provider: ServerProvider = {
  instanceId: "codex", displayName: "Codex", driver: "codex", enabled: true, installed: true, version: "1.0",
  status: "ready", auth: { status: "authenticated" }, checkedAt: at, skills: [], slashCommands: [], supportedRuntimeModes: ["read-only", "approval-required", "auto"],
  models: [{ slug: "gpt-5.4", name: "GPT-5.4", isCustom: false, isDefault: true, capabilities: { optionDescriptors: [
    { type: "select", role: "reasoning", id: "effort", label: "推理强度", options: [{ id: "medium", label: "中", isDefault: true }, { id: "high", label: "高" }] },
  ] } }],
};
const binding = { instanceId: "codex", providerThreadId: "review" };
const busy = { kind: "threadBusy", runId: "run-2", status: "running" } as const;
const row: ThreadSummary = { id: "refund", projectId: project.id, worktreeId: slot.id, title: "核对部分退款的入账规则",
  settledAt: null, createdAt: at, updatedAt: at, latestProvider: "codex", block: null };
const requestFields = { id: "request", providerSessionId: "review", providerTurnId: "turn-2", status: "pending" } as const;
const approval: PendingRequest = { ...requestFields, kind: "approval", prompt: "允许读取退款规则与结算凭证吗？", allowedDecisions: ["accept", "acceptForSession", "decline"] };
const question: PendingRequest = { ...requestFields, kind: "user_input", questions: [
  { id: "basis", header: "结算口径", prompt: "选择对应的入账依据", options: [{ id: "paid", label: "实付金额" }, { id: "listed", label: "商品原价" }] },
  { id: "note", prompt: "请填写复核备注" },
] };

export function storyTransport(scene: Scene, theme: string, surface = false, settings = false) {
  const originalFetch = window.fetch;
  const nativeSource = window.EventSource;
  const ui = useUiStore.getState();
  const draft = useDraftStore.getState();
  const storage = ["workloom:draft-sessions:v1", "workloom:thread-visited:v1", "workloom:pinned-threads:v1", "workloom-theme"]
    .map(key => [key, localStorage.getItem(key)] as const);
  useUiStore.setState({ theme: theme === "light" ? "light" : "dark", pinnedThreadIds: ["pinned"], threadLastVisitedAt: {},
    rightSurfaceOpen: surface, rightSurfaceWidth: 400, settingsOpen: settings });
  useDraftStore.setState({ ...useDraftStore.getInitialState(), lastRuntimeMode: "auto", drafts: scene === "sidebar" ? {
    note: { id: "note", binding: row, reservedThreadId: "reserved", phase: "editing", prompt: "整理下一轮验收清单" },
  } : {}, threadInputs: scene === "failure" ? { refund: { prompt: "重新核对退款上限" } } : {} });

  let pending = scene === "question" ? [question] : scene === "approval" ? [approval] : [];
  let running = ["conversation", "approval", "question"].includes(scene);
  let failed = scene === "failure";
  let healthChecks = 0;
  const rows: ThreadSummary[] = scene === "draft" ? [] : [{ ...row, block: running ? busy : null },
    { ...row, id: "pinned", title: "订单状态变更的验收清单" },
    { ...row, id: "worker", title: "排查重复记账", block: busy }, { ...row, id: "done", title: "核对历史凭证", settledAt: at }];
  function live(threadId: string): ThreadLiveSnapshot {
    return { threadId, runId: "run-2", attemptId: "attempt-2", providerId: "codex", startedAt: at, phase: pending.length ? "waiting_request" : "responding",
      reasonings: [{ providerTurnId: "turn-2", reasoningId: "step", text: "核对凭证与规则中的退款上限", streaming: false }],
      toolCalls: [{ providerTurnId: "turn-2", toolCallId: "read", name: "read_file", actionKind: "read", target: "rules/refund.md", status: "completed", detail: { output: "退款不得超过实付金额。" } }],
      streamingMessages: [{ providerTurnId: "turn-2", role: "assistant", messageId: "reply", text: "已定位退款上限，正在比对入账凭证…" }], pendingRequests: pending };
  }
  const sources = new Set<FixtureSource>();
  class FixtureSource extends EventTarget {
    readonly url: string;
    constructor(url: string) {
      super(); this.url = url; sources.add(this); queueMicrotask(() => this.publish());
    }
    publish() {
      const id = this.url.split("/").at(-2) ?? row.id;
      this.dispatchEvent(new MessageEvent("live.snapshot", { data: JSON.stringify({ type: "live.snapshot", snapshot: running ? live(id) : null }) }));
    }
    close() { sources.delete(this); }
  }
  Object.defineProperty(window, "EventSource", { configurable: true, writable: true, value: FixtureSource });
  window.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(new URL(input.toString(), location.href), init);
    const { origin, pathname: path } = new URL(request.url);
    if (origin !== location.origin || (path !== "/healthz" && !path.startsWith("/api/"))) return originalFetch(input, init);
    const json = Response.json;
    if (path === "/healthz") {
      if (scene === "offline" || (scene === "reconnect" && healthChecks++ === 0)) throw new Error("本机连接已断开");
      return json({ status: scene === "degraded" ? "degraded" : "ok" });
    }
    if (path.startsWith("/api/providers")) return json({ providers: [{ ...provider, status: scene === "degraded" ? "warning" : "ready" }] });
    if (path === "/api/projects") return json([project]);
    if (path.endsWith("/worktree-slots")) return json([slot]);
    if (path === "/api/threads") return json(rows);
    if (path.endsWith("/changes")) return json({ resyncRequired: false, events: [], nextAfterSeq: 2 });
    if (path.endsWith("/respond")) {
      pending = []; for (const source of sources) source.publish();
      return json({ status: "resolved" });
    }
    if (path.endsWith("/send") || path.endsWith("/launch")) {
      const body = await request.json();
      const threadId = body.threadId ?? path.split("/")[3];
      const thread = { ...row, id: threadId, title: body.prompt, block: busy };
      if (path.endsWith("/launch")) rows.unshift(thread);
      failed = false; running = true;
      for (const source of sources) source.publish();
      return json({ kind: "accepted", thread, receipt: { scope: "local", commandId: body.commandId, threadId, runId: "run-2", acceptedAt: at } });
    }
    const thread = rows.find(item => path === "/api/threads/" + item.id);
    if (thread) {
      const run = { id: "run-2", threadId: thread.id, createdAt: at, startedAt: at };
      const snapshot: ThreadSnapshotWithHistory = { thread: { ...thread, block: running ? busy : thread.block }, throughSeq: 2,
        pendingRequests: pending, bindings: [binding], attempts: [], runs: failed ? [{ ...run, status: "failed", finishedAt: at, error: { code: "Provider:Unavailable", message: "读取凭证时连接中断" } }]
          : running ? [{ ...run, status: "running" }] : [],
        history: [{ status: "available", binding, value: { threadId: thread.id, providerThreadId: binding.providerThreadId, capturedAt: at,
          title: thread.title, latestTurn: null, pendingRequests: [], toolCalls: [], messages: [
            { providerTurnId: "turn-1", messageId: "u1", role: "user", text: "部分退款的金额如何校验？" },
            { providerTurnId: "turn-1", messageId: "a1", role: "assistant", text: "**退款规则**以分为单位，不能超过实际支付额。\n\n```ts\nconst remaining = paid - refunded;\n```" },
            { providerTurnId: "turn-2", messageId: "u2", role: "user", text: "请对照入账凭证复核这条规则。" },
          ] } }] };
      return json(snapshot);
    }
    return json({ error: { code: "Story:Unsupported", message: "此操作不在离线场景内。" } }, { status: 409 });
  };
  return () => {
    window.fetch = originalFetch; window.EventSource = nativeSource;
    useDraftStore.setState(draft); useUiStore.setState(ui);
    for (const [key, value] of storage) { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); }
  };
}
