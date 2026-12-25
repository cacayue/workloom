import {
  conversationInsightsPageSchema, conversationInsightsQuerySchema, diffPatchResponseSchema, runDetailsPageSchema, runDetailsQuerySchema,
  runDiffSummarySchema, threadsContract, type Run, type RunTimelineEntry, type ThreadToolCall,
} from "@workloom/contracts";
import { approval, binding, context, provider, row } from "./story-data";
import { delegationScenario } from "./delegation-story-fixtures";
import type { InsightsReader } from "@/features/thread/use-conversation-insights";
import type { ReviewPageReader } from "@/features/thread/use-run-review-page";

export type InsightScene = "progress" | "overview" | "cancelled" | "collaboration" | "missing" | "retry" | "approval" |
  "loading" | "empty" | "read-failed" | "revoked" | "usage-loading" | "usage-read-failed";
const startTime = Date.parse("2026-12-25T08:20:00Z");
const at = (seconds: number) => new Date(startTime + seconds * 1000).toISOString();
const error = { message: "导出日期的边界检查未通过。" };
const filename = "src/export/filename.ts";
const model = provider.models[0]!;
const request = approval.kind === "approval" ? { ...approval, prompt: "允许读取导出验收记录吗？" } : undefined;

function run(id: string, threadId: string, seconds: number, status: Run["status"]): Run {
  const startedAt = at(seconds);
  const base = { id, threadId, inputId: "input-" + id, createdAt: startedAt, firstContext: context(model.slug) };
  if (status === "queued") return { ...base, status };
  if (status === "running") return { ...base, status, startedAt };
  const timed = { ...base, startedAt, finishedAt: at(seconds + (status === "cancelled" ? 47.34 : 18.62)) };
  if (status === "failed") return { ...timed, status, error };
  if (status === "cancelled") return { ...timed, status };
  return { ...timed, status: "succeeded", result: {} };
}

function calls(failed: boolean, turnId: string): ThreadToolCall[] {
  return [
    { name: "read_file", target: filename, status: "completed", detail: { output: "已读取文件名生成逻辑。" } },
    { name: "read_file", target: filename, status: "completed", detail: { output: "已核对保留扩展名的分支。" } },
    { name: "exec_command", actionKind: "command", status: failed ? "failed" : "completed",
      detail: { command: "pnpm test --filter export-date", exitCode: failed ? 1 : 0, output: failed
        ? ["断言失败：门店时区跨日未处理。", ...Array.from({ length: 40 }, (_, i) => `    export-date.case-${i + 1}: 比较当地日期和 UTC 日期`)].join("\n")
        : "日期边界检查通过。" } },
    { name: "exec_command", actionKind: "command", status: failed ? "failed" : "completed",
      detail: { command: "export-check ./fixtures/long-filename.csv", exitCode: failed ? 127 : 0, output: failed ? "export-check: command not found" : "文件名检查通过。" } },
  ].map((call, index) => ({ ...call, providerTurnId: turnId, toolCallId: turnId + "-tool-" + index })) as ThreadToolCall[];
}

function noticeCalls(providerTurnId: string): ThreadToolCall[] {
  const names = ["agent_read_result", "agent_read_thread", "agent_read_thread", "commandExecution", "commandExecution", "read_file"];
  return names.map((name, index) => ({
    name, providerTurnId, toolCallId: providerTurnId + "-tool-" + index, status: "completed",
    title: index === 3 ? '/bin/bash -lc "rtk git status -sb"' : index === 4 ? "pnpm test " + "--filter validation ".repeat(40) : name,
    ...(index === 5 && { target: "src/validation.ts" }), detail: { output: "record " + index },
  }));
}

function input(run: Run, prompt: string) {
  return {
    id: run.inputId, threadId: run.threadId, deliveryMode: "auto", targetRunId: null, status: "dispatched",
    position: 1, createdAt: run.createdAt, updatedAt: run.createdAt, selection: null, attachments: [], policy: null,
    lastPreflightError: null, continuation: null, sourceKind: "user", prompt,
  };
}

export function insightFixtures(scene: InsightScene, threadId: string) {
  const alternate = threadId === "export-follow-up";
  const empty = scene === "empty" || alternate;
  const working = scene === "approval";
  const delegation = (scene === "collaboration" || scene === "progress") && !empty ? delegationScenario("default") : undefined;
  const first = run("date-review", threadId, 10, scene === "retry" ? "failed" : "succeeded");
  const second = run("filename-review", threadId, 87, working ? "running" : scene === "retry" ? "succeeded" : "cancelled");
  const notice = run("result-notice", threadId, 140, "succeeded");
  const queued = run("queued-input", threadId, 162, "queued");
  const runs = empty ? [] : [first, second, ...(delegation ? [notice] : []), ...(!working && scene !== "retry" ? [queued] : [])];
  const pending = working && !empty && request ? [request] : [];
  const members = delegation?.tasks.slice(1).map((member, index) => ({
    ...member, parentThreadId: threadId, parentRunId: first.id,
    taskSummary: index === 0 ? "核对跨日区间" : "核对超长店名",
  })) ?? [];
  const records = runs.filter(item => item.status !== "queued").map((item, index) => {
    const turnId = "turn-" + (index + 1);
    const tools = item === notice ? scene === "progress" ? noticeCalls(turnId) : [] : calls(item.status === "failed" || item.status === "cancelled", turnId);
    const reply = item === notice ? "收到跨日区间的核对结果，另一项仍在执行。" : item.status === "cancelled"
      ? "已保留停止前的调用和退出码。" : item.status === "failed" ? "" : "导出检查已记录。";
    const messages = reply ? [{ messageId: "reply-" + index, providerTurnId: turnId, role: "assistant", text: reply }] : [];
    const startedAt = item === first ? at(17) : item.createdAt;
    return {
      tools, messages,
      attempt: { ...binding, id: "attempt-" + (index + 1), runId: item.id, dispatchedAt: startedAt,
        native: { kind: "identified", startedAt, turnId }, dispatch: { kind: "possiblyDelivered", loss: null } },
      timeline: [
        ...tools.map((tool, step) => ({ seq: index * 20 + step + 1, kind: "tool_call" as const, refId: tool.toolCallId,
          startedAt: at((Date.parse(startedAt) - startTime) / 1000 + step * 2 + 1) })),
        ...(item === second ? pending.map(item => ({ seq: 29, kind: "request" as const, refId: item.id, startedAt: at(100) })) : []),
        ...messages.map(message => ({ seq: index * 20 + 11, kind: "assistant_message" as const, refId: message.messageId,
          startedAt: at((Date.parse(startedAt) - startTime) / 1000 + (item === first ? 10 : 16)) })),
      ] satisfies RunTimelineEntry[],
    };
  });
  const firstMember = members[0];
  const resultLink = firstMember && { delegationId: firstMember.id, boundRunId: firstMember.boundRunId, boundAttemptId: firstMember.boundAttemptId };
  const prompts = runs.map(item => item === first ? "核对订单导出的日期边界。" : item === second
    ? scene === "retry" ? "重试：核对订单导出的日期边界。" : "检查超长店名会不会吞掉扩展名。"
    : item === queued ? "最后检查导出列顺序。" : "");
  const firstAttempt = { ...binding, id: "attempt-1-initial", runId: first.id, dispatchedAt: first.createdAt,
    native: { kind: "unobserved" }, dispatch: { kind: "possiblyDelivered", loss: null } };
  const snapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
    thread: { ...row, id: threadId, title: alternate ? "复核导出列顺序" : "核对订单导出" },
    throughSeq: 100, bindings: [binding], runs, pendingRequests: pending,
    attempts: empty ? [] : [firstAttempt, ...records.map(item => item.attempt)], delegations: { items: members, notDispatched: [] },
    timelineByRun: Object.fromEntries(records.map(item => [item.attempt.runId, item.timeline])),
    inputs: runs.map((item, index) => ({
      ...input(item, item === notice && scene === "progress" ? "[full-access] d4 (插话送达 · H4): completed" : prompts[index]!),
      ...(item === second && scene === "retry" && { retryOfInputId: first.inputId }),
      ...(item === notice && resultLink && { sourceKind: "delegation_result", delegationResult: resultLink, delegationResults: [resultLink] }),
    })),
    history: empty ? null : [{ status: "available", binding, value: {
      ...binding, threadId, capturedAt: at(162), title: null, latestTurn: null, pendingRequests: pending,
      messages: records.flatMap(item => item.messages), toolCalls: records.flatMap(item => item.tools),
    } }],
  });

  const common = (seq: number, time: number, generation = "export-a") => ({
    provider: "codex", version: provider.version, model: model.name, generation, sourceSeq: seq, at: at(time),
  });
  const windowEntry = (seq: number, time: number, used: number | null, generation?: string) => ({
    seq, sample: { ...common(seq, time, generation), kind: "window", scope: "session",
      basis: "codex_active", precision: "reported", unit: "token", used, capacity: 258400 },
  });
  const latest = windowEntry(14, 156, scene === "missing" ? null : 46820, "export-b");
  const usage = {
    seq: 13, sample: { ...common(13, 136, "export-b"), kind: "usage", scope: "attempt", basis: "codex_total_delta", unit: "token",
      precision: "reported", runId: second.id, attemptId: "attempt-2", coverage: "partial", reason: "incomplete",
      counts: scene === "missing" ? null : { input: 64823, output: 1064, cacheRead: 52819, cacheWrite: null, cacheReadIncludedInInput: true } },
  };
  const head = conversationInsightsPageSchema.parse({
    entries: empty ? [] : [latest, ...(!working ? [usage] : []), windowEntry(12, 124, 34216, "export-b"), windowEntry(11, 109, 25800, "export-b"),
      { seq: 10, sample: { ...common(10, 85), kind: "compaction", scope: "session", eventKey: "compact-a", phase: "completed", basis: "codex_item" } },
      windowEntry(9, 65, 42560), windowEntry(8, 50, 35600), windowEntry(7, 35, 21940)],
    nextBefore: empty ? null : 7, latestWindow: empty ? null : latest,
    latestAttempt: empty ? null : { runId: working ? second.id : runs.filter(item => item.status !== "queued").at(-1)!.id,
      attemptId: working ? "attempt-2" : records.at(-1)!.attempt.id, generation: "export-b" },
    gaps: scene === "missing" && !empty ? ["collector_loss", "attempt_unobserved"] : [],
  });
  const earlier = conversationInsightsPageSchema.parse({
    entries: [
      { seq: 6, sample: { ...common(6, 27), kind: "usage", scope: "attempt", basis: "codex_total_delta", unit: "token",
        precision: "reported", runId: first.id, attemptId: "attempt-1", coverage: "complete", reason: null,
        counts: { input: 24130, output: 802, cacheRead: 18000, cacheWrite: null, cacheReadIncludedInInput: true } } },
      { seq: 5, sample: { ...common(5, 16), kind: "usage", scope: "attempt", basis: "codex_total_delta", unit: "token",
        precision: "reported", runId: first.id, attemptId: firstAttempt.id, coverage: "partial", reason: "incomplete",
        counts: { input: 9200, output: 135, cacheRead: null, cacheWrite: null, cacheReadIncludedInInput: true } } },
      windowEntry(4, 5, 15000),
    ], nextBefore: null,
    latestWindow: windowEntry(15, 175, 59379, "export-b"), latestAttempt: head.latestAttempt, gaps: head.gaps,
  });
  let failed = false;
  const read: InsightsReader = async (query, signal) => {
    const { before } = conversationInsightsQuerySchema.parse(query);
    if (!alternate && (scene === "loading" || (scene === "usage-loading" && before !== undefined))) return new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    if (!failed && !alternate && (scene === "read-failed" || (scene === "usage-read-failed" && before !== undefined))) {
      failed = true;
      throw new Error("Read failed");
    }
    if (scene === "revoked" && before !== undefined) return "unavailable";
    return before === undefined ? head : earlier;
  };
  const readRun: ReviewPageReader = async query => {
    const { id } = runDetailsQuerySchema.parse(query);
    if (!runs.some(item => item.id === id)) return "unavailable";
    return runDetailsPageSchema.parse({
      mode: "replace", throughSeq: 100, cursor: id, hasMore: false, gaps: ["measurement_disabled"],
      firstToken: [], timings: [], clickToVisible: [],
      entries: id === first.id ? [] : [{ key: "continuity:12", fact: { run_id: id, marker_kind: "context_handoff", session_reused: 1 } }],
    });
  };
  const diff = runDiffSummarySchema.parse({
    source: "checkpoint", runId: first.id, files: [{ path: filename, status: "modified", additions: 1, deletions: 1 }],
    total: { fileCount: 1, additions: 1, deletions: 1, truncated: false },
  });
  const patch = diffPatchResponseSchema.parse({
    path: filename, status: "modified", patch: "@@ -1 +1 @@\n- return base.slice(0, limit);\n+ return base.slice(0, limit - ext.length) + ext;",
  });
  return { snapshot, read, readRun, diff, patch, providers: [provider], prompts, records, children: delegation?.snapshots ?? {} };
}
