import type { delegationScenario } from "./delegation-story-fixtures";
import { reviewDiff } from "./review-diffs";
import { footerDetails, footerHistory, footerInputs, type FooterScene } from "./reply-footer-fixtures";
import { STORY_PROVIDERS, INITIAL_PRESETS, INITIAL_CREWS, validateCatalogSnapshot, validateSavePreset, validateSaveCrew } from "@/components/workbench/execution-presets-fixtures";
import { attachmentRefSchema, presetsContract, runDetailsContract } from "@workloom/contracts";
import { projectResponses, type WorkspaceFixture } from "./story-projects";
import { themeStorageKey } from "@/stores/theme-key";
import { THREAD_INDEX_STREAM_PATH, defaultServerSettings, settingsContract, workspaceFileReadResponseSchema, LOCAL_COMMAND_SCOPE, deriveThreadTitle, errorEnvelopeSchema, healthContract, projectsContract, providersContract, threadsContract, threadStreamEventSchema, threadIndexStreamEventSchema,
  type RuntimeRequestDecisionRecord, type RespondRuntimeRequestBody, type PromptFragment, type ThreadInput, type Attempt, type PendingRequest, type ServerProvider, type ThreadLiveSnapshot, type ThreadStreamEvent, type ThreadIndexStreamEvent, type ThreadSnapshotWithHistory, type ThreadSummary } from "@workloom/contracts";
import { threadViews } from "@/features/thread/thread-store";
import { useDraftStore } from "@/features/thread/draft-store";
import { useUiStore } from "@/stores/ui-store";
import { approval, at, binding, busy, context, earlier, project, provider, question, row, slot, storyReply, storyRunError } from "./story-data";

function storyReceipt(request: PendingRequest, answer: RespondRuntimeRequestBody, runId: string): RuntimeRequestDecisionRecord {
  const prompt = request.kind === "approval" ? request.prompt
    : request.questions.some(question => question.isSecret) ? undefined
    : request.questions[0]?.header || request.questions[0]?.prompt;
  const promptSummary = prompt?.replace(/\s+/g, " ").trim().slice(0, 240);
  return {
    requestId: request.id, attemptId: answer.attemptId, runId, kind: request.kind,
    outcome: answer.kind === "user_input" ? "answered" : answer.decision === "decline" ? "declined"
      : answer.decision === "cancel" ? "cancelled" : "allowed",
    ...(answer.kind === "approval" && { approvalDecision: answer.decision }),
    ...(promptSummary && { promptSummary }), decidedBy: "user", decidedAt: at,
  };
}

const scenes = ["draft", "sidebar", "conversation", "approval", "question", "failure", "healthy", "degraded", "offline", "reconnect"] as const;
export type Scene = typeof scenes[number];
import { useRightPanelStore } from "@/stores/right-panel-store";

type Fault = "invalidInput" | "outcomeUnknown" | "providerUnavailable" | "http500" | "unknownCode" | "missingCode" | "AlreadyExists" | "commandConflict" | "wrongReceipt";
interface Options {
  workspace?: WorkspaceFixture;
  teamReview?: ReturnType<typeof delegationScenario>;
  pagedReview?: boolean;
  jointReview?: boolean;
  settledReview?: boolean;
  replyFooter?: FooterScene;
  recoveredCalls?: boolean;
  rejectPromotion?: boolean;
  plan?: ThreadLiveSnapshot["plan"];
  calls?: ThreadLiveSnapshot["toolCalls"];
  projectInput?: boolean;
  loseQueueReceipt?: boolean;
  bindingOnVerify?: Pick<ThreadSummary, "projectId" | "worktreeId">;
  refreshedProvider?: ServerProvider;
  team?: boolean;
  preflight?: boolean;
  workspaceCatalog?: boolean;
  reviewTitle?: string;
  composerReview?: "ready" | "waiting" | "missing" | "switch";
  surface?: boolean;
  inspectorFile?: boolean;
  replyText?: string;
  reviewFiles?: Record<string, string>;
  exchange?: { prompt: string; promptFragments?: readonly PromptFragment[]; followUp: string; answer: string };
  settings?: boolean;
  providers?: readonly ServerProvider[];
  history?: boolean;
  restartContinuation?: boolean;
  loadingProviders?: boolean;
  pendingClaim?: boolean;
  queuedRun?: boolean;
  liveClock?: boolean;
  awaitingReply?: boolean;
  sendOutcomes?: readonly ("queuedInput" | "failedRun")[];
  attempts?: readonly (readonly Attempt[])[];
  fault?: { path: string; kind: Fault };
}
interface WorkbenchFixture {
  readonly requests: readonly { method: string; path: string; status: number | null; payload: unknown }[];
  setAppearance(theme: "dark" | "light", localePreference: "zh-Hans" | "en"): void;
  reconnectIndex(): void;
  disconnect(threadId: string): void;
  failNext(path: string, kind: Fault): void;
  pushEvent(threadId: string, event: ThreadStreamEvent | ThreadIndexStreamEvent): void;
}
declare global { interface Window { workbenchFixture?: WorkbenchFixture } }

type Output = { safeParse(value: unknown): { success: true; data: unknown } | { success: false; error: Error } };
function checked(schema: Output | undefined, value: unknown, where: string) {
  const result = schema?.safeParse(value);
  if (!result?.success) throw new Error(`${where}: ${result?.error.message ?? "Missing output schema"}`);
  return result.data;
}
export function storyTransport(id: string, scene: Scene, options: Options = {}) {
  if (options.team) options = { ...options, providers: STORY_PROVIDERS };
  const liveStartedAt = new Date(Date.now() - 8000).toISOString();
  if (!scenes.includes(scene)) throw new Error(`Unsupported workbench scene: ${scene}`);
  if (window.workbenchFixture) return; // Storybook runs beforeEach again on toolbar changes.
  const originalFetch = window.fetch;
  const nativeSource = window.EventSource;
  const previousViews = threadViews.getQueriesData({});
  threadViews.clear();
  const ui = useUiStore.getState();
  const panels = useRightPanelStore.getState().byThreadId;
  const storageKeys = ["workloom:right-panel:v1", "workloom:draft-sessions:v1", "workloom:thread-visited:v1", "workloom:pinned-threads:v1", "workloom:collapsed-projects:v1", "workloom:pinned-projects:v1", themeStorageKey];
  const backupKey = "workloom-story:" + id;
  const backup = sessionStorage.getItem(backupKey);
  const storage: (string | null)[] = backup ? JSON.parse(backup) : storageKeys.map(key => localStorage.getItem(key));
  if (!backup) {
    sessionStorage.setItem(backupKey, JSON.stringify(storage));
    useDraftStore.setState({ ...useDraftStore.getInitialState(), drafts: options.pendingClaim ? {
      claim: { id: "claim", binding: row, reservedThreadId: row.id, isolateInWorktree: false, isolateBaseBranch: null, phase: "editing", prompt: row.title,
        pending: { commandId: "launch-refund", threadId: row.id, binding: { projectId: project.id, worktreeId: slot.id }, prompt: row.title } },
    } : scene === "sidebar" ? {
      note: { id: "note", binding: row, reservedThreadId: "reserved", isolateInWorktree: false, isolateBaseBranch: null, phase: "editing", prompt: "整理下一轮验收清单" },
    } : {}, threadInputs: options.queuedRun && !options.liveClock ? {
      refund: { prompt: "", acceptedRun: busy.runId, pendingMessage: { runId: busy.runId, text: "Already accepted" } },
    } : scene === "failure" ? { refund: { prompt: "重新核对退款上限" } } : {} });
  }
  let presets = options.team ? [...INITIAL_PRESETS] : [];
  let crews = options.team ? [...INITIAL_CREWS] : [];
  const team = options.teamReview;
  const members = team?.members.map(member => ({ ...member, ...(options.jointReview && member.childThreadId !== "member-review" && { displayName: "凭证复核" }), parentThreadId: row.id,
    tasks: member.tasks.map(task => ({ ...task, parentRunId: busy.runId })) }));
  const delegations = team && { notDispatched: [], items: team.tasks.map(task => ({
    ...task, parentThreadId: row.id, parentRunId: busy.runId,
    requestDecisions: team.snapshots[task.childThreadId]?.requestDecisions ?? [],
    pendingRequests: team.snapshots[task.childThreadId]?.pendingRequests ?? [],
  })) };
  const workspace = options.workspace;
  const readProject = workspace && projectResponses(workspace);
  useUiStore.setState({ pinnedThreadIds: ["pinned"], threadLastVisitedAt: backup ? ui.threadLastVisitedAt : {}, rightSurfaceWidth: 400, settingsOpen: !!options.settings || !!workspace?.settingsProject,
    ...(workspace && { pinnedThreadIds: [], collapsedProjectIds: workspace.collapsed ?? [], pinnedProjectIds: [], threadLastVisitedAt: workspace.visits ?? {},
      settingsTarget: workspace.settingsProject ? { section: "workspace", projectId: workspace.settingsProject } : null }) });
  let defaults = { ...structuredClone(defaultServerSettings), defaultRuntimeMode: "auto" as const, workbench: { ...defaultServerSettings.workbench,
    theme: ui.theme, localePreference: ui.localePreference, ...(workspace && { sidebarRunningGroup: false }) } };
  let settings = structuredClone(defaults);
  const panel = { open: !!options.surface, tabs: [], activeTabId: null };
  useRightPanelStore.setState({ byThreadId: { __draft__: panel, [row.id]: panel } });
  let throughSeq = 2;
  const decisions: RuntimeRequestDecisionRecord[] = [];
  let pending: PendingRequest[] = scene === "question" ? [question] : scene === "approval" ? [approval] : [];
  let activeId: string | undefined = ["conversation", "approval", "question"].includes(scene) ? row.id : undefined;
  const sendOutcomes = [...options.sendOutcomes ?? []];
  let queuedRun = !!options.queuedRun;
  let cancelled = options.replyFooter === "cancelled";
  let footerReadFailed = false;
  let failed = scene === "failure";
  let healthChecks = 0;
  let attemptStep = 0;
  const rows: ThreadSummary[] = workspace ? [...workspace.rows] : scene === "draft" ? [] : [{ ...row, title: options.reviewTitle ?? options.exchange?.prompt ?? row.title, activeRun: activeId ? busy : null },
    { ...row, id: "pinned", title: "订单状态变更的验收清单", createdAt: earlier, updatedAt: earlier },
    { ...row, id: "worker", title: "排查重复记账", createdAt: "2026-11-29T08:00:00Z", updatedAt: "2026-11-29T08:00:00Z", activeRun: busy },
    { ...row, id: "done", title: "核对历史凭证", settledAt: earlier, createdAt: earlier, updatedAt: earlier }];
  function indexRow(thread: ThreadSummary, activeRun = thread.activeRun, isFailed = false): ThreadSummary {
    const snapshot = workspace?.snapshots?.[thread.id];
    const runs = snapshot?.runs ?? [];
    const latest = runs.at(-1);
    const primary = thread.id === row.id;
    const fallback = !workspace && (activeRun || primary && (options.history || options.restartContinuation))
      ? context(activeRun || options.restartContinuation ? "gpt-5.4" : "gpt-5.3") : null;
    const location = runs.findLast(run => run.firstContext && run.firstContext.projectId === thread.projectId &&
      run.firstContext.worktreeId === thread.worktreeId)?.firstContext ?? (fallback?.projectId === thread.projectId && fallback.worktreeId === thread.worktreeId ? fallback : null);
    return { ...thread, activeRun, pendingRequestCount: snapshot?.pendingRequests.length ?? (thread.id === activeId ? pending.length : 0),
      sidebarMeta: { completedAt: isFailed ? at : latest?.status === "succeeded" || latest?.status === "failed" ? latest.finishedAt : null,
        failure: isFailed ? { code: "Provider:Unavailable", message: storyRunError } : latest?.status === "failed" ? latest.error : null,
        model: runs.findLast(run => run.firstContext)?.firstContext?.selection.model ?? fallback?.selection.model ?? null,
        branch: location?.checkout?.branch ?? null, path: location?.checkout?.root ?? location?.policy.cwd ?? null } };
  }
  rows.forEach((thread, i) => { rows[i] = indexRow(thread, queuedRun && thread.id === row.id ? { ...busy, status: "queued" } : thread.activeRun, failed && thread.id === row.id); });
  function upsert(thread: ThreadSummary) {
    const index = rows.findIndex(item => item.id === thread.id);
    if (index < 0) rows.unshift(thread);
    else rows[index] = thread;
    sources.get("threads")?.send({ type: "thread.upserted", thread });
  }
  function live(threadId: string): ThreadLiveSnapshot {
    return { threadId, runId: "run-2", attemptId: "attempt-2", providerId: "codex", startedAt: liveStartedAt, phase: pending.length ? "waiting_request" : "responding",
      reasonings: [{ providerTurnId: "turn-2", reasoningId: "step", text: "核对凭证与规则中的退款上限", streaming: false }],
      ...(options.plan && { plan: options.plan }),
      toolCalls: options.calls ?? [{ providerTurnId: "turn-2", toolCallId: "read", name: "read_file", actionKind: "read", target: "rules/refund.md", status: "completed", detail: { output: "退款不得超过实付金额。" } }],
      streamingMessages: options.awaitingReply ? [] : [{ providerTurnId: "turn-2", role: "assistant", messageId: "reply", text: options.jointReview ? "已核对退款上限，正在检查导出凭证。" : team ? "正在验证跨日样本。" : storyReply }], pendingRequests: pending };
  }

  type Mutable<T> = { -readonly [K in keyof T]: T[K] };
  const inputs: Mutable<ThreadInput>[] = [];
  if (options.replyFooter) inputs.push(...footerInputs(row.id).filter(input => input.id === "input-1" || !queuedRun));
  if (options.preflight || options.rejectPromotion || options.jointReview) {
    const current = rows.find(item => item.id === row.id);
    if (current && options.preflight) rows[rows.indexOf(current)] = { ...current, queueState: "paused", queuePauseReason: "preflight_failed" };
    inputs.push({ id: "review-head", threadId: row.id, prompt: options.jointReview ? "B · 核对退款凭证" : "核对退款凭证", deliveryMode: "queue", createdAt: at, updatedAt: at,
      targetRunId: null, position: 0, sourceKind: "user", continuation: null,
      policy: context("gpt-5.4").policy, selection: context("gpt-5.4").selection, attachments: [],
      lastPreflightError: options.preflight ? { code: "Provider:Unavailable", message: "所选模型不可用，请编辑队首消息。" } : null, status: "queued" });
  }
  if (options.jointReview) inputs.push({ ...inputs[0]!, id: "review-next", position: 1, prompt: "C · 导出明细" });
  if (options.exchange?.promptFragments?.length) {
    inputs.push({
      id: "input-1", threadId: row.id, prompt: options.exchange.prompt, promptFragments: options.exchange.promptFragments,
      deliveryMode: "auto", createdAt: earlier, updatedAt: earlier, targetRunId: null, position: 0,
      sourceKind: "user", continuation: null, policy: context("gpt-5.4").policy, selection: context("gpt-5.4").selection,
      attachments: [], lastPreflightError: null, status: "dispatched",
    });
    if (options.history) {
      inputs.push({
        id: "input-2", threadId: row.id, prompt: options.exchange.followUp,
        deliveryMode: "auto", createdAt: at, updatedAt: at, targetRunId: null, position: 0,
        sourceKind: "user", continuation: null, policy: context("gpt-5.4").policy, selection: context("gpt-5.4").selection,
        attachments: [], lastPreflightError: null, status: "dispatched",
      });
    }
  }
  if (options.pagedReview) inputs.push({
    id: "input-1", threadId: row.id, prompt: "部分退款的金额如何校验？", deliveryMode: "auto",
    createdAt: earlier, updatedAt: earlier, targetRunId: null, position: 0, sourceKind: "user", continuation: null,
    policy: context("gpt-5.3").policy, selection: context("gpt-5.3").selection, attachments: [],
    lastPreflightError: null, status: "dispatched",
  });
  const branches = new Set<string>();
  const cursors = new Map<string, number>();
  const sources = new Map<string, FixtureSource>();
  class FixtureSource extends EventTarget {
    readonly threadId: string;
    closed = false;
    onerror: (() => void) | null = null;
    readonly url: string;
    constructor(url: string) {
      super(); this.url = url;
      this.threadId = decodeURIComponent(url.split("/").at(-2)!);
      sources.set(this.threadId, this);
      queueMicrotask(() => this.publish());
    }
    send(event: ThreadStreamEvent | ThreadIndexStreamEvent) {
      const data = checked(event.type.startsWith("threads.") || event.type === "thread.upserted" ? threadIndexStreamEventSchema : threadStreamEventSchema, event, `${scene} GET ${this.url}`);
      this.dispatchEvent(new MessageEvent(event.type, { data: JSON.stringify(data) }));
    }
    publish() {
      if (this.closed) return;
      if (this.url === THREAD_INDEX_STREAM_PATH) { this.send({ type: "threads.snapshot", threads: rows }); return; }
      this.send({ type: "sync.ready", throughSeq: cursors.get(this.threadId) ?? 2 });
      this.send({ type: "live.snapshot", snapshot: this.threadId === activeId ? live(this.threadId) : null });
    }
    close() { this.closed = true; } // Retain the last source so a story can deliver a queued late frame.
  }
  function publishInput(input: ThreadInput) {
    const threadId = input.threadId;
    const seq = (cursors.get(threadId) ?? 2) + 1;
    cursors.set(threadId, seq);
    sources.get(threadId)?.send({ type: "sync.event", entry: { threadId, seq, at, change: { kind: "inputUpdated", input } } });
  }
  let lost: { commandId: string; inputId: string; threadId: string; acceptedAt: string } | undefined;
  const faults = new Map<string, Fault>();
  if (options.fault && !sessionStorage.getItem(backupKey + ":fault")) faults.set(options.fault.path, options.fault.kind);
  const requests: WorkbenchFixture["requests"][number][] = [];
  window.workbenchFixture = {
    setAppearance(theme, localePreference) {
      defaults = { ...defaults, workbench: { ...defaults.workbench, theme, localePreference } };
      settings = { ...settings, workbench: { ...settings.workbench, theme, localePreference } };
    },
    disconnect(threadId) { sources.get(threadId)?.onerror?.(); },
    reconnectIndex() { sources.get("threads")?.onerror?.(); },
    get requests() { return structuredClone(requests); },
    failNext(path, kind) { faults.set(path, kind); },
    pushEvent(threadId, event) {
      const source = sources.get(threadId);
      if (!source) throw new Error(`${scene} GET /api/threads/${threadId}/stream: no subscription`);
      if (queuedRun && event.type === "live.terminal") { queuedRun = false; failed = true; activeId = undefined; pending = []; throughSeq++;
        upsert(indexRow(rows.find(item => item.id === threadId)!, null, true)); }
      if (event.type === "thread.upserted") upsert(event.thread);
      else source.send(event);
    },
  };
  Object.defineProperty(window, "EventSource", { configurable: true, writable: true, value: FixtureSource });
  const NativeRequest = window.XMLHttpRequest;
  if (options.jointReview) {
    window.XMLHttpRequest = class extends NativeRequest {
      private attachment = false;
      override open(method: string, url: string | URL, async = true, username?: string | null, password?: string | null) {
        this.attachment = method === "POST" && url === "/api/attachments";
        super.open(method, url, async, username, password);
      }
      override send(body?: Document | XMLHttpRequestBodyInit | null) {
        if (!this.attachment || !(body instanceof File)) return super.send(body);
        const ref = attachmentRefSchema.parse({
          id: "pending-" + crypto.randomUUID(), name: body.name, mimeType: body.type || "application/octet-stream",
          kind: body.type.startsWith("image/") ? "image" : "file", sizeBytes: body.size, sha256: "0".repeat(64),
        });
        queueMicrotask(() => {
          if (this.readyState !== this.OPENED) return;
          requests.push({ method: "POST", path: "/api/attachments", status: 201, payload: ref });
          Object.defineProperties(this, { status: { value: 201 }, response: { value: ref } });
          this.dispatchEvent(new ProgressEvent("load"));
          this.dispatchEvent(new ProgressEvent("loadend"));
        });
      }
    };
  }
  window.fetch = async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(input.toString(), location.href), init);
    const { origin, pathname: path, search } = new URL(request.url);
    const { method } = request;
    const where = `${scene} ${method} ${path}`;
    if (origin !== location.origin) throw new Error(`${where}: external request blocked`);
    if (path !== "/healthz" && !path.startsWith("/api/")) return originalFetch(request);
    const body = request.body ? await request.json() : null;
    const entry = { method, path: path + search, status: null as number | null, payload: body };
    requests.push(entry);
    function json(schema: Output | undefined, value: unknown, status = 200) {
      const data = checked(schema, value, where);
      entry.status = status;
      return Response.json(data, { status });
    }
    if (options.reviewFiles && method === "GET" && (path === "/api/threads/refund/workspace-file" || (options.jointReview && path === "/api/threads/member-suffix/workspace-file"))) {
      const file = new URLSearchParams(search).get("path") ?? "";
      const content = options.jointReview && path.includes("/refund/") ? "<h1>父会话报告</h1>" : options.reviewFiles[file];
      if (typeof content === "string") return json(workspaceFileReadResponseSchema, {
        path: file, content, sizeBytes: new TextEncoder().encode(content).length, mimeType: file.endsWith(".html") ? "text/html" : "text/plain",
      });
    }
    if (options.inspectorFile && method === "GET" && path === "/api/threads/refund/workspace-file" && new URLSearchParams(search).get("path") === "./refund.md") {
      const content = options.bindingOnVerify
        ? "# " + (rows.find(item => item.id === row.id)?.worktreeId ? slot.checkoutPath : project.workspaceRoot)
        : options.replyText ? "# 退款规则\n\n## 第 4 条 · 部分退款与在途金额\n\n可退金额以实付金额为限，扣除已退金额和处理中金额。失败后释放预留金额。" : "# 预览中的退款说明";
      return json(workspaceFileReadResponseSchema, { path: "./refund.md", content, sizeBytes: new TextEncoder().encode(content).length, mimeType: "text/markdown" });
    }
    const fault = faults.get(path);
    if (fault) {
      faults.delete(path);
      if (options.fault?.path === path) sessionStorage.setItem(backupKey + ":fault", "used");
      if (fault !== "commandConflict" && fault !== "wrongReceipt") {
        const code = { invalidInput: "Http:InvalidInput", outcomeUnknown: "Runtime:OutcomeUnknown", providerUnavailable: "Provider:Unavailable", http500: "Server:InternalError", unknownCode: "Story:Unknown", AlreadyExists: "Thread:AlreadyExists", missingCode: undefined }[fault];
        return json(errorEnvelopeSchema, { error: { ...(code && { code }), message: fault === "providerUnavailable" ? "检测服务暂不可用，请重试。" : "Fixture diagnostic" } }, fault === "invalidInput" ? 400 : fault === "AlreadyExists" || fault === "outcomeUnknown" ? 409 : fault === "providerUnavailable" ? 503 : 500);
      }
      if (method !== "POST" || !(path.endsWith("/send") || path.endsWith("/launch"))) throw new Error(`${where}: unsupported ${fault}`);
    }
    if (path === "/api/settings" || path.startsWith("/api/settings/")) {
      if (method === "PATCH") settings = { ...settings, ...body, workbench: { ...settings.workbench, ...body.workbench } };
      if (path.endsWith("/reset-workbench")) settings.workbench = structuredClone(defaults.workbench);
      if (path.endsWith("/overwrite-defaults")) settings = structuredClone(defaults);
      return json(settingsContract.get["~orpc"].outputSchema, { settings, diagnostics: [], storage: [], meta: { settingsPath: "/fixture/settings.json", schemaVersion: 1, envLocks: {} } });
    }
    if (method === "GET" && path === "/healthz") {
      if (scene === "offline" || (scene === "reconnect" && healthChecks++ === 0)) throw new Error(`${where}: offline`);
      return json(healthContract["~orpc"].outputSchema, { status: scene === "degraded" ? "degraded" : "ok" });
    }
    if (options.loadingProviders && method === "GET" && path === "/api/providers") return new Promise((_resolve, reject) => {
      request.signal.throwIfAborted();
      request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true });
    });
    if (options.refreshedProvider && method === "POST" && path === "/api/providers/refresh-instance" && body.instanceId === options.refreshedProvider.instanceId) {
      const refreshed = options.refreshedProvider;
      const providers = options.providers?.map(item => item.instanceId === refreshed.instanceId ? refreshed : item) ?? [];
      options = { ...options, providers };
      return json(providersContract.refreshInstance["~orpc"].outputSchema, { providers });
    }
    if ((method === "GET" && path === "/api/providers") || (method === "POST" && path === "/api/providers/refresh"))
      return json(providersContract[method === "GET" ? "list" : "refresh"]["~orpc"].outputSchema,
        { providers: options.providers ?? [{ ...provider, supportsSteer: true, status: scene === "degraded" ? "warning" : "ready" }] });
    if (options.composerReview && method === "POST" && path === "/api/providers/workspace") {
      const review = options.composerReview;
      const missing = (body.files as string[]).filter(path => path.startsWith("archive/"));
      if (review === "waiting" || (review === "switch" && body.cwd === project.workspaceRoot && missing.length))
        await new Promise(resolve => setTimeout(resolve, review === "waiting" ? 4500 : 5500));
      return json(providersContract.workspace["~orpc"].outputSchema, {
        cwd: body.cwd, instanceId: body.instanceId, checkedAt: at, slashCommands: [],
        skills: [{ name: "build", path: ".agents/skills/build/SKILL.md", enabled: true, scope: "project" }],
        invalidFiles: review === "ready" || body.cwd === "/workspace/notes" ? [] : missing, invalidReferences: [],
      });
    }
    if (options.workspaceCatalog && method === "POST" && path === "/api/providers/workspace")
      return json(providersContract.workspace["~orpc"].outputSchema, {
        cwd: body.cwd, instanceId: body.instanceId, checkedAt: at, skills: [], slashCommands: [], invalidFiles: [], invalidReferences: [],
      });
    if (options.projectInput) {
      if (method === "DELETE" && path.startsWith("/api/attachments/pending-")) {
        entry.status = 204;
        return new Response(null, { status: 204 });
      }
      if ((options.jointReview || options.settledReview || options.replyFooter) && path.startsWith("/api/threads/refund/diff/")) {
        const patch = path.endsWith("/patch");
        const query = new URLSearchParams(search);
        if (options.replyFooter === "read-error" && !patch && query.get("runId") === "run-1" && !footerReadFailed) {
          footerReadFailed = true;
          await new Promise(resolve => setTimeout(resolve, 650));
          return json(errorEnvelopeSchema, { error: { code: "Server:InternalError", message: "暂时无法读取本轮变更。" } }, 500);
        }
        if (patch && options.settledReview && new URLSearchParams(search).get("path") === "src/balance.ts") {
          await new Promise(resolve => setTimeout(resolve, 900));
        }
        return json(threadsContract[patch ? "gitDiffPatch" : "gitDiffSummary"]["~orpc"].outputSchema,
          reviewDiff(search, patch, options.replyFooter === "failed" || options.replyFooter === "cancelled" ? "partial" : options.replyFooter ? "empty" : undefined));
      }
      if (options.composerReview && options.history && options.exchange?.promptFragments?.length && path.endsWith("/diff/summary"))
        return json(threadsContract.gitDiffSummary["~orpc"].outputSchema, { kind: "not_git" });
      if (path.endsWith("/diff/summary")) return json(threadsContract.gitDiffSummary["~orpc"].outputSchema, { kind: "unavailable" });
      if (path.endsWith("/board")) return json(threadsContract.board["~orpc"].outputSchema,
        { cursor: 0, blocks: [], removedBlockIds: [] });
      if (options.replyFooter && path === "/api/run-details/insights") return json(runDetailsContract.insights["~orpc"].outputSchema,
        { entries: [], nextBefore: null, latestWindow: null, latestAttempt: null, gaps: [] });
      if (options.replyFooter && path === "/api/run-details/query") return json(runDetailsContract.query["~orpc"].outputSchema, footerDetails(body, options.replyFooter));
      if (path === "/api/run-details/query") return json(runDetailsContract.query["~orpc"].outputSchema,
        { mode: "replace", throughSeq: 0, cursor: "empty", hasMore: false, gaps: [], entries: lost && body.by === "command" && body.id === lost.commandId ? [
          { key: "command:" + lost.commandId, fact: { command_id: lost.commandId, input_id: lost.inputId, run_id: null, created_at: lost.acceptedAt } },
          { key: "input:" + lost.inputId, fact: { id: lost.inputId, status: "queued", delivery: "queued", delivery_mode: "queue" } },
        ] : [], timings: [], clickToVisible: [], firstToken: [] });
      if (method === "GET" && path.endsWith("/files")) {
        const query = new URLSearchParams(search).get("query") ?? "";
        return json(projectsContract.searchFiles["~orpc"].outputSchema, { items: ["rules/refund.md", "summary.md"].filter(name => name.includes(query)).map(path => ({ path })) });
      }
      if (path === "/api/presets/catalog" || path.startsWith("/api/crews/")) {
        const data = validateCatalogSnapshot(presets, crews, options.providers ?? [provider], new URLSearchParams(search).get("projectId"));
        if (path.startsWith("/api/crews/")) return json(presetsContract.getCrew["~orpc"].outputSchema, data.crewDetails[path.split("/").at(-1)!]);
        return json(presetsContract.getCatalog["~orpc"].outputSchema, { presets, presetSummaries: data.presetSummaries, crews: data.crewSummaries });
      }
      if (method === "PUT" && path === "/api/presets") {
        const saved = validateSavePreset(body, presets);
        presets = [...presets.filter(item => item.id !== saved.id), saved];
        return json(presetsContract.savePreset["~orpc"].outputSchema, saved);
      }
      if (method === "PUT" && path === "/api/crews") {
        const saved = validateSaveCrew(body, crews);
        crews = [...crews.filter(item => item.id !== saved.id), saved];
        return json(presetsContract.saveCrew["~orpc"].outputSchema, saved);
      }
    }
    if (readProject && (path.startsWith("/api/projects") || path.startsWith("/api/filesystem/"))) {
      const response = await readProject(request, body);
      if (response) { entry.status = response.status; return response; }
    }
    if (method === "GET" && path === "/api/projects") return json(projectsContract.list["~orpc"].outputSchema, [project]);
    if (method === "GET" && path === `/api/projects/${project.id}/git-overview`) return json(projectsContract.gitOverview["~orpc"].outputSchema, { isGit: false, branch: null, head: null, dirty: false });
    if (method === "GET" && path === `/api/projects/${project.id}/worktree-slots`) return json(projectsContract.listWorktreeSlots["~orpc"].outputSchema, [slot]);
    if (method === "GET" && path === "/api/threads") return json(threadsContract.list["~orpc"].outputSchema, rows);
    if (method === "GET" && path.endsWith("/changes")) return json(threadsContract.changes["~orpc"].outputSchema, { resyncRequired: Number(new URLSearchParams(search).get("afterSeq")) < throughSeq, events: [], nextAfterSeq: throughSeq });
    if (options.pagedReview && method === "POST" && path === "/api/threads/refund/runs/run-1/fork") {
      const thread = { ...row, id: body.targetThreadId, title: "退款规则 · 分支", activeRun: null };
      branches.add(thread.id);
      upsert(thread);
      return json(threadsContract.forkFromRun["~orpc"].outputSchema, { kind: "created", thread });
    }
    if (method === "POST" && path.endsWith("/respond")) {
      const [, , , thread, , id] = path.split("/");
      const child = team?.snapshots[thread!];
      const requestId = decodeURIComponent(id!);
      const memberRequest = child?.pendingRequests.find(item => item.id === requestId && item.attemptId === body.attemptId);
      if (child?.thread.activeRun && memberRequest && team) {
        const decision = storyReceipt(memberRequest, body, child.thread.activeRun.runId);
        const requestDecisions = [...(child.requestDecisions ?? []), decision];
        const pendingRequests = child.pendingRequests.filter(item => item !== memberRequest);
        team.snapshots[thread!] = { ...child, pendingRequests, requestDecisions };
        const task = delegations?.items.find(item => item.childThreadId === thread);
        if (task) Object.assign(task, { pendingRequests, requestDecisions });
        sources.get(thread!)?.onerror?.();
        sources.get(row.id)?.onerror?.();
        return json(threadsContract.respondRequest["~orpc"].outputSchema, { status: "resolved", decision });
      }
      const match = pending.find(item => item.attemptId === body.attemptId && item.id === requestId);
      if (decodeURIComponent(thread!) !== activeId || !match) return json(errorEnvelopeSchema,
        { error: { code: "Runtime:RequestExpired", message: "Request expired" } }, 409);
      const decision = storyReceipt(match, body, busy.runId);
      decisions.push(decision);
      pending = pending.filter(item => item !== match);
      upsert(indexRow(rows.find(item => item.id === activeId)!));
      sources.get(row.id)?.publish();
      return json(threadsContract.respondRequest["~orpc"].outputSchema, { status: "resolved", decision });
    }
    const threadId = decodeURIComponent(path.split("/")[3] ?? "");
    if (method === "POST" && path === `/api/threads/${activeId}/runs/${busy.runId}/cancel`) {
      if (options.jointReview || options.replyFooter) {
        cancelled = true;
        activeId = undefined;
        pending = [];
        const seq = (cursors.get(threadId) ?? 2) + 1;
        cursors.set(threadId, seq);
        const source = sources.get(threadId);
        source?.send({ type: "sync.event", entry: { threadId, seq, at, change: { kind: "runUpdated",
          run: { id: busy.runId, inputId: "input-2", threadId, status: "cancelled", createdAt: at, startedAt: liveStartedAt,
            finishedAt: new Date().toISOString(), firstContext: context("gpt-5.4") } } } });
        upsert(indexRow(rows.find(item => item.id === threadId)!, null));
        source?.send({ type: "live.terminal", threadId, runId: busy.runId, attemptId: "attempt-2" });
      }
      return json(threadsContract.cancelRun["~orpc"].outputSchema, { runId: busy.runId, status: "requested" });
    }
    if (team && members && threadId === row.id) {
      if (path.endsWith("/members")) return json(threadsContract.listMembers["~orpc"].outputSchema, { parentThreadId: threadId, members });
      if (path.endsWith("/delegations")) return json(threadsContract.listDelegations["~orpc"].outputSchema, delegations);
      if (path.endsWith("/result")) {
        const result = team.results[path.split("/").at(-2)!];
        const task = delegations?.items.find(item => item.id === result?.delegationId);
        return json(threadsContract.readDelegationResult["~orpc"].outputSchema,
          options.jointReview && result?.handle === "export-suffix" && task?.boundRunId
            ? {
                ...result,
                deliverables: [
                  ...(result.deliverables ?? []),
                  {
                    kind: "file" as const,
                    ref: "report.html",
                    source: "checkpoint" as const,
                    delegationId: task.id,
                    childThreadId: task.childThreadId,
                    boundRunId: task.boundRunId,
                    boundAttemptId: task.boundAttemptId,
                    status: "added" as const,
                  },
                ],
              }
            : result);
      }
      if (path.includes("/members/")) return json(threadsContract.readMemberDetail["~orpc"].outputSchema, {
        member: members.find(item => item.childThreadId === path.split("/").at(-1)), runs: [], readable: true,
      });
      if (method === "POST" && path.endsWith("/follow-up")) {
        const child = members.find(item => item.childThreadId === body.childThreadId);
        if (!child?.reuse.canFollowUp) return json(errorEnvelopeSchema, { error: { code: "Runtime:QueueConflict", message: "只读成员" } }, 409);
        const id = crypto.randomUUID();
        const target = child.childThreadId;
        const runId = team.snapshots[target]?.thread.activeRun?.runId;
        const steer = body.deliveryMode === "steer";
        if (steer && (!runId || runId !== body.expectedRunId)) return json(errorEnvelopeSchema, { error: { code: "Runtime:QueueConflict", message: "轮次已变化" } }, 409);
        inputs.push({ id, threadId: target, prompt: body.prompt, deliveryMode: steer ? "steer" : "queue",
          createdAt: liveStartedAt, updatedAt: liveStartedAt, targetRunId: steer ? runId! : null,
          position: inputs.filter(input => input.threadId === target).length, sourceKind: "user", continuation: null,
          selection: body.selection ?? null, policy: null, attachments: body.attachments ?? [], lastPreflightError: null, status: steer ? "dispatched" : "queued" });
        publishInput(inputs.at(-1)!);
        if (options.jointReview && !pending.length) {
          pending = [approval];
          upsert(indexRow(rows.find(item => item.id === row.id)!));
          sources.get(row.id)?.publish();
        }
        return json(threadsContract.sendFollowUp["~orpc"].outputSchema, { kind: "accepted", receipt: {
          scope: LOCAL_COMMAND_SCOPE, commandId: body.commandId, threadId: target, inputId: id, runId: steer ? runId : null, acceptedAt: liveStartedAt,
        } });
      }
    }
    const child = team?.snapshots[threadId];
    if (child && method === "GET" && path === "/api/threads/" + threadId) {
      const throughSeq = cursors.get(threadId) ?? child.throughSeq;
      cursors.set(threadId, throughSeq);
      return json(threadsContract.snapshot["~orpc"].outputSchema, { ...child, throughSeq,
        thread: { ...child.thread, parentThreadId: row.id },
        inputs: [...child.inputs ?? [], ...inputs.filter(item => item.threadId === threadId)] });
    }
    const targetIndex = rows.findIndex(item => item.id === threadId);
    const target = rows[targetIndex];
    const action = path.split("/")[4];
    if (target && ((method === "PATCH" && action === "title") ||
      (method === "POST" && (action === "settle" || action === "unsettle" || action === "archive" || action === "restore")))) {
      const updated = { ...target, ...(action === "title" ? { title: body.title } : action === "archive" || action === "restore"
        ? { archivedAt: action === "archive" ? at : null } : { settledAt: action === "settle" ? at : null }) };
      upsert(updated);
      return json(threadsContract[action === "title" ? "rename" : action]["~orpc"].outputSchema, updated);
    }
    const threadInputs = inputs.filter(item => item.threadId === threadId);
    const queue = threadInputs.filter(item => item.status === "queued").sort((a, b) => a.position - b.position);
    if (method === "POST" && path.includes("/inputs/")) {
      const item = queue.find(input => input.id === decodeURIComponent(path.split("/").at(-1)!));
      if (!item) return json(errorEnvelopeSchema, { error: { code: "Runtime:QueueConflict", message: "Not queued" } }, 409);
      if (body.kind === "edit") item.prompt = body.prompt;
      if (body.kind === "cancel") item.status = "cancelled";
      if (body.kind === "promote_to_steer" && options.rejectPromotion) {
        options.rejectPromotion = false;
        return json(errorEnvelopeSchema, { error: { code: "Runtime:QueueConflict", message: "插话未接受，消息保留在队列中。" } }, 409);
      }
      if (body.kind === "promote_to_steer") { item.status = "dispatched"; item.targetRunId = busy.runId; }
      if (body.kind === "reorder") {
        queue.splice(queue.indexOf(item), 1);
        queue.splice(body.position, 0, item);
        queue.forEach((input, index) => { input.position = index; });
      }
      if (body.kind === "reorder") queue.forEach(publishInput);
      else publishInput(item);
      return json(threadsContract.queueAction["~orpc"].outputSchema, { inputId: item.id });
    }
    if (method === "POST" && path.endsWith("/resume")) {
      const head = queue[0];
      if (activeId === threadId || (!head && !failed)) return json(threadsContract.resumeThread["~orpc"].outputSchema,
        { kind: "blocked", reason: activeId === threadId ? "busy" : "no_interrupted_run" });
      if (head) { head.status = "dispatched"; publishInput(head); }
      activeId = threadId; failed = false;
      upsert(indexRow(target!, busy));
      const seq = (cursors.get(threadId) ?? 2) + 1;
      cursors.set(threadId, seq);
      sources.get(threadId)?.send({ type: "sync.event", entry: { threadId, seq, at, change: { kind: "runUpdated",
        run: { id: busy.runId, inputId: head?.id ?? "input-2", threadId, status: "running", createdAt: at, startedAt: at, firstContext: context("gpt-5.4") } } } });
      sources.get(threadId)?.send({ type: "live.snapshot", snapshot: live(threadId) });
      return json(threadsContract.resumeThread["~orpc"].outputSchema, head ? { kind: "resumed_queue", inputId: head.id }
        : { kind: "manual_resume", inputId: "input-2" });
    }
    const sending = method === "POST" && path.endsWith("/send");
    const outcome = sending ? sendOutcomes.shift() : undefined;
    if (sending && (outcome === "queuedInput" || ((options.pagedReview || options.replyFooter) && body.retryOfInputId) || (body.deliveryMode && body.deliveryMode !== "auto"))) {
      if (lost && lost.commandId === body.commandId && lost.threadId === threadId) {
        return json(threadsContract.send["~orpc"].outputSchema, { kind: "accepted", receipt: { ...lost, scope: "local", runId: null } });
      }
      const id = crypto.randomUUID();
      const steer = body.deliveryMode === "steer";
      inputs.push({ id, threadId, prompt: body.prompt, deliveryMode: body.deliveryMode ?? "queue", createdAt: at, updatedAt: at,
        targetRunId: steer ? busy.runId : null, position: queue.length, sourceKind: "user", continuation: null,
        policy: body.policy ?? null, selection: body.selection ?? null, attachments: body.attachments ?? [], lastPreflightError: null,
        status: steer ? "dispatched" : "queued",
        ...(options.replyFooter && body.retryOfInputId && { retryOfInputId: body.retryOfInputId }) });
      publishInput(inputs.at(-1)!);
      if (options.loseQueueReceipt && !lost && !steer) {
        lost = { commandId: body.commandId, inputId: id, threadId, acceptedAt: liveStartedAt };
        return json(errorEnvelopeSchema, { error: { code: "Runtime:OutcomeUnknown", message: "Receipt unavailable" } }, 409);
      }
      return json(threadsContract.send["~orpc"].outputSchema, { kind: "accepted", receipt: {
        scope: "local", commandId: body.commandId, threadId, inputId: id, runId: steer ? busy.runId : null, acceptedAt: at,
      } });
    }
    if (method === "POST" && (path.endsWith("/send") || path === "/api/threads/launch")) {
      const launch = path.endsWith("/launch");
      const schema = threadsContract[launch ? "launch" : "send"]["~orpc"].outputSchema;
      if (fault === "commandConflict") return json(schema, { kind: "commandConflict" });
      const threadId = launch ? body.threadId : decodeURIComponent(path.split("/")[3]!);
      const thread = { ...(options.projectInput ? rows.find(item => item.id === threadId) ?? row : row), ...body.binding, id: threadId, title: deriveThreadTitle(body.prompt, body.promptFragments), activeRun: busy };
      const receipt = { scope: LOCAL_COMMAND_SCOPE, commandId: fault === "wrongReceipt" ? body.commandId + "-other" : body.commandId, threadId, inputId: "input-2", runId: "run-2", acceptedAt: at };
      if (fault !== "wrongReceipt") {
        throughSeq++;
        failed = outcome === "failedRun"; activeId = failed ? undefined : threadId;
        const seq = (cursors.get(threadId) ?? 2) + 1;
        cursors.set(threadId, seq);
        sources.get(threadId)?.send({ type: "sync.event", entry: { threadId, seq, at, change: { kind: "runUpdated",
          run: failed
            ? { id: receipt.runId, inputId: receipt.inputId, threadId, status: "failed", createdAt: at, startedAt: at, finishedAt: at, error: { code: "Provider:Unavailable", message: storyRunError } }
            : { id: receipt.runId, inputId: receipt.inputId, threadId, status: "running", createdAt: at, startedAt: at } } } });
        sources.get(threadId)?.send({ type: "live.snapshot", snapshot: failed ? null : live(threadId) });
      }
      if (fault !== "wrongReceipt") upsert(indexRow(thread, outcome === "failedRun" ? null : busy, outcome === "failedRun"));
      return json(schema, { kind: "accepted", ...(launch && { thread }), receipt });
    }
    const thread = rows.find(item => path === "/api/threads/" + item.id);
    if (thread && options.bindingOnVerify && new URLSearchParams(search).get("includeHistory") === "false" &&
        requests.some(item => item.path === path + "/send" && item.status === 409)) {
      Object.assign(thread, options.bindingOnVerify);
    }
    if (method === "GET" && thread) {
      const running = thread.id === activeId;
      const resumed = options.restartContinuation && thread.id === row.id;
      const extended = (resumed || options.history) && thread.id === row.id;
      const run = { inputId: "input-2", id: "run-2", threadId: thread.id, createdAt: at, startedAt: (options.liveClock || options.projectInput || options.plan) && running ? liveStartedAt : at, ...((extended || running) && { firstContext: context("gpt-5.4") }) };
      const hasRecordedExchange = Boolean(options.exchange?.promptFragments?.length && thread.id === row.id);
      const hasRecordedFollowUp = Boolean(hasRecordedExchange && options.history && !resumed);
      const steps = options.attempts ?? (hasRecordedExchange ? [[
        {
          ...binding, id: "attempt-1", runId: "run-1", dispatchedAt: earlier,
          dispatch: { kind: "possiblyDelivered" as const, loss: null },
          native: { kind: "terminal" as const, turnId: "turn-1", startedAt: earlier, endedAt: earlier, observedAt: earlier, outcome: "completed" as const },
        },
        ...(hasRecordedFollowUp ? [{
          ...binding, id: "attempt-2", runId: "run-2", dispatchedAt: at,
          dispatch: { kind: "possiblyDelivered" as const, loss: null },
          native: { kind: "terminal" as const, turnId: "turn-2", startedAt: at, endedAt: at, observedAt: at, outcome: "completed" as const },
        }] : []),
      ]] : []);
      const queued = queuedRun && thread.id === row.id;
      const snapshot: ThreadSnapshotWithHistory = { ...(delegations && thread.id === row.id && { delegations }), inputs: threadInputs, thread: { ...thread, activeRun: queued ? { ...busy, status: "queued" } : running ? busy : thread.activeRun }, throughSeq: cursors.get(thread.id) ?? 2,
        ...(thread.id === row.id && { requestDecisions: decisions }),
        pendingRequests: running ? pending : [], bindings: [binding], attempts: thread.id === row.id ? steps[Math.min(attemptStep++, steps.length - 1)] ?? [] : [],
        ...(resumed && { systemMarkers: [{ seq: 2, marker: { markerKind: "continuation_notice", inputId: "input-2", continuation: { kind: "restart_auto", sourceRunId: "run-1" } } }] }),
        runs: [...(extended ? [{ inputId: "input-1", id: "run-1", threadId: thread.id, ...(resumed ? { status: "cancelled" as const } : { status: "succeeded" as const, result: null }), createdAt: earlier, startedAt: earlier, finishedAt: earlier, firstContext: context(resumed || options.pagedReview || options.composerReview ? "gpt-5.4" : "gpt-5.3") }] : []),
          ...(cancelled && thread.id === row.id ? [{ ...run, status: "cancelled" as const, finishedAt: at }] : failed && thread.id === row.id ? [{ ...run, status: "failed" as const, finishedAt: at, error: { code: "Provider:Unavailable", message: storyRunError } }]
            : queued ? [{ id: run.id, inputId: run.inputId, threadId: run.threadId, createdAt: at, status: "queued" as const }] : options.settledReview && thread.id === row.id ? [{ ...run, status: "succeeded" as const, result: null, finishedAt: at }] : running ? [{ ...run, status: "running" as const }] : hasRecordedFollowUp ? [{ ...run, status: "succeeded" as const, result: null, finishedAt: at }] : [])],
        history: [{ status: "available", binding, value: { threadId: thread.id, providerThreadId: binding.providerThreadId, capturedAt: at,
          title: thread.title, latestTurn: null, pendingRequests: [], toolCalls: [], messages: thread.id === row.id ? [
            { providerTurnId: "turn-1", messageId: hasRecordedExchange ? "input-1" : "u1", ...(hasRecordedExchange && { attemptId: "attempt-1" }), role: "user", text: options.exchange?.prompt ?? "部分退款的金额如何校验？" },
            { providerTurnId: "turn-1", messageId: "a1", role: "assistant", text: options.replyText ?? (options.inspectorFile ? "[退款规则文件](./refund.md)" : "**退款规则**以分为单位，不能超过实际支付额。\n\n```ts\nconst remaining = paid - refunded;\n```") },
            { providerTurnId: "turn-2", messageId: hasRecordedFollowUp ? "input-2" : "u2", ...(hasRecordedFollowUp && { attemptId: "attempt-2" }), role: "user", text: resumed ? "Continue where you left off. Check the previous action before repeating it." : options.exchange?.followUp ?? "请对照入账凭证复核这条规则。" },
            ...(options.exchange ? [{ providerTurnId: "turn-2", messageId: "a2", role: "assistant" as const, text: options.exchange.answer }] : []),
          ] : [] } }] };
      if (options.pagedReview && (thread.id === row.id || branches.has(thread.id))) {
        const params = new URLSearchParams(search);
        const base = snapshot.runs[0] ?? { id: "run-1", inputId: "input-1", threadId: thread.id, createdAt: earlier,
          startedAt: earlier, finishedAt: earlier, status: "succeeded" as const, result: null };
        const previous = Array.from({ length: 24 }, (_, i) => {
          const createdAt = new Date(Date.parse(earlier) - (24 - i) * 60000).toISOString();
          return { ...base, id: "older-" + i, inputId: "prior-" + i, createdAt, startedAt: createdAt, finishedAt: createdAt };
        });
        const runs = [...previous, base, ...snapshot.runs.slice(1)];
        const limit = Number(params.get("runsLimit") ?? runs.length);
        const offset = Number(params.get("runsOffset") ?? Math.max(0, runs.length - limit));
        const page = runs.slice(offset, offset + limit);
        const attempts = page.map(run => ({ ...binding, id: "attempt-" + run.id, runId: run.id, dispatchedAt: run.createdAt,
          dispatch: { kind: "possiblyDelivered", loss: null }, native: { kind: "terminal", turnId: "turn-" + run.id,
            startedAt: run.createdAt, endedAt: run.createdAt, observedAt: run.createdAt, outcome: "completed" } }));
        const messages = page.flatMap(run => [
          { providerTurnId: "turn-" + run.id, messageId: "u-" + run.id, role: "user", text: run.id === "run-1" ? inputs[0]!.prompt : "核对凭证 " + run.id },
          { providerTurnId: "turn-" + run.id, messageId: "a-" + run.id, role: "assistant", text: run.id === "run-1" ? "已退款金额从实付金额中扣除。" : "已核对 " + run.id },
        ]);
        return json(threadsContract.snapshot["~orpc"].outputSchema, { ...snapshot, runs: page, attempts, totalRuns: runs.length, runsOffset: offset,
          history: [{ status: "available", binding, value: { threadId: thread.id, providerThreadId: binding.providerThreadId,
            capturedAt: at, title: thread.title, latestTurn: null, pendingRequests: [], toolCalls: [], messages } }] });
      }
      const footer = options.replyFooter && thread.id === row.id ? footerHistory(snapshot, options.replyFooter, options.recoveredCalls) : snapshot;
      return json(threadsContract.snapshot["~orpc"].outputSchema, { ...footer, ...workspace?.snapshots?.[thread.id] });
    }
    if (method === "GET" && /^\/api\/threads\/[^/]+$/.test(path)) return json(errorEnvelopeSchema, { error: { code: "Thread:NotFound", message: "Conversation not found" } }, 404);
    return json(errorEnvelopeSchema, { error: { code: "Story:Unsupported", message: where } }, 409);
  };
  return () => {
    delete window.workbenchFixture;
    if (options.jointReview) window.XMLHttpRequest = NativeRequest;
    window.fetch = originalFetch; window.EventSource = nativeSource;
    useRightPanelStore.setState({ byThreadId: panels });
    useUiStore.setState(ui);
    threadViews.clear();
    for (const [key, view] of previousViews) threadViews.setQueryData(key, view);
    useDraftStore.setState(useDraftStore.getInitialState(), true);
    storageKeys.forEach((key, i) => { const value = storage[i]; if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); });
    void useDraftStore.persist.rehydrate();
    sessionStorage.removeItem(backupKey);
    sessionStorage.removeItem(backupKey + ":fault");
  };
}
