import type { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo } from "react";
import { aggregateAttemptUsages, attemptUsageSchema, runDetailsPageSchema, runDetailsQuerySchema, threadsContract, diffPatchResponseSchema, runDiffSummarySchema } from "@workloom/contracts";
import { row, binding, approval } from "@/stories/workbench/story-data";
import { inspectionFixture, type Scene } from "./run-inspection-fixtures";
import { RunReviewPreview, type PreviewTurn } from "./run-review-preview";

const historyRows = [
  ["梳理 M1.10 的交付范围", "本轮先核对安装、性能和人工验收三项。", 3240, 460, 5400],
  ["核对安装包与当前版本", "安装包和当前分支还需要按同一份构建记录核对。", 6920, 1080, 8100],
  ["请复查长会话的性能记录", "耗时需要按阶段读，审批等待与工具执行有重叠。", 16500, 2500, 16400],
  ["压缩后还剩哪些验收项？", "保留安装验证和原消息定位两项，其他记录见前一轮。", 5100, 780, 6200],
] as const;

// Illustrative request snapshots, independent of billed usage. No Host capture implied.
const snapshots = [
  { instructions: 1400, history: 0, results: 800, digest: 0, prompt: 120 },
  { instructions: 1400, history: 1250, results: 2950, digest: 0, prompt: 150 },
  { instructions: 1400, history: 4300, results: 8350, digest: 0, prompt: 180 },
  { instructions: 1400, history: 640, results: 510, digest: 1320, prompt: 110 },
  { instructions: 1400, history: 2030, results: 2910, digest: 1320, prompt: 190 },
];

function sample(scene: Scene, changed: boolean, index: number = historyRows.length): PreviewTurn {
  const fixture = inspectionFixture(scene);
  const previous = historyRows[index];
  const target = previous ? runDetailsQuerySchema.parse({ by: "run", id: "review-" + index }) : fixture.target;
  const offset = (index - historyRows.length) * 60000;
  const read: PreviewTurn["read"] = async query => {
    if (!previous) {
      const response = await fixture.read(query);
      if (scene !== "members" || response === "unavailable") return response;
      return runDetailsPageSchema.parse({ ...response, entries: response.entries.map(entry => {
        if (!("fact" in entry)) return entry;
        if (entry.key.startsWith("delegation:")) return { ...entry, fact: { ...entry.fact,
          title: entry.fact.id === "task-B" ? "安装版本核对" : "性能记录复查" } };
        if (entry.key === "collaborationRun:run-A") return { ...entry, fact: { ...entry.fact, total_tokens: 10400 } };
        return entry;
      }) });
    }
    if (runDetailsQuerySchema.parse(query).id !== target.id) return "unavailable";
    const page = await fixture.read(fixture.target);
    if (page === "unavailable") return page;
    if (index !== 2) {
      const stages = index === 3
        ? [["session_resume", 0, 350], ["compaction", 350, 1550], ["compose", 1550, 1900], ["dispatch", 1900, 2200],
          ["generate", 2200, 5950], ["settlement", 5950, 6200]] as const
        : [["compose", 0, 400], ["dispatch", 400, 700], ["tool", 700, previous[4] - 2400],
          ["generate", previous[4] - 2400, previous[4] - 200], ["settlement", previous[4] - 200, previous[4]]] as const;
      const generation = crypto.randomUUID();
      const requestId = crypto.randomUUID();
      const entries = stages.flatMap(([stage, start, end]) => {
        const spanId = crypto.randomUUID();
        return [start, end].map(ms => {
          const eventId = crypto.randomUUID();
          const at = Date.parse(startedAt) + ms;
          return { key: "point:" + eventId, evidence: "measured", ...(ms === end && { durationMs: end - start }),
            point: { stage, generation, requestId, spanId, eventId, eventVersion: 1, runId: target.id,
              edge: ms === start ? "start" : "end", source: stage === "tool" || stage === "generate" ? "provider" : "runtime",
              sourceAtMs: at, receivedAtMs: at, monotonicMs: ms } };
        });
      });
      return runDetailsPageSchema.parse({ ...page, gaps: [], entries: [
        { key: "run:" + target.id, fact: { id: target.id, status: "succeeded", input_id: "input" } },
        { key: "input:input", fact: { id: "input", delivery: "delivered" } },
        ...(index === 3 ? [{ key: "continuity:4", fact: { run_id: target.id, marker_kind: "context_compaction", phase: "completed" } }] : []),
        ...entries,
      ] });
    }
    return runDetailsPageSchema.parse({ ...page, timings: [], clickToVisible: [],
      entries: page.entries.map(entry => {
        if ("point" in entry) {
          const point = entry.point;
          return { ...entry, point: { ...point, runId: target.id, receivedAtMs: point.receivedAtMs + offset,
            sourceAtMs: point.sourceAtMs === undefined ? undefined : point.sourceAtMs + offset } };
        }
        const fact = Object.fromEntries(Object.entries(entry.fact).map(([key, value]) =>
          [key, value === fixture.target.id ? target.id : value]));
        return { key: entry.key.replace(fixture.target.id, target.id), fact };
      }) });
  };
  const active = scene === "running" || scene === "approval";
  const startedAt = new Date(Date.parse("2026-12-22T02:24:00.000Z") + offset).toISOString();
  const finishedAt = previous ? new Date(Date.parse(startedAt) + previous[4]).toISOString() : scene === "failed" ? "2026-12-22T02:24:03.110Z" : "2026-12-22T02:24:16.400Z";
  const question = previous?.[0] ?? "当前 M1.10 还有哪些内容需要开发，里程碑是否完善？" + (scene === "long" ? "请核对每项验收记录和实际交付结果。".repeat(15) : "");
  const answer = previous ? previous[1] : active ? "正在核对里程碑的验收记录。" : scene === "failed" ? "未能启动本轮检查。" :
    "建议先完成安装版验证，再决定是否冻结 M1.10。\n\n优先检查对话卡住时能否找到原因，以及切回原消息时能否保留阅读位置。";
  const snapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
    thread: { ...row, id: "parent" }, throughSeq: 37, bindings: [binding], attempts: [],
    runs: [{ id: target.id, threadId: "parent", inputId: "input", createdAt: startedAt, startedAt,
      ...(active ? { status: "running" } : scene === "failed" ? { status: "failed", finishedAt,
        error: { message: "执行器拒绝了请求。请检查模型是否可用，再从原消息重试。" } } : { status: "succeeded", finishedAt, result: {} }) }],
    pendingRequests: scene === "approval" ? [{ ...approval, prompt: "允许读取安装版验收日志吗？" }] : [],
    history: [{ binding, status: "available", value: { threadId: "parent", providerThreadId: binding.providerThreadId,
      capturedAt: row.updatedAt, title: null, latestTurn: null, pendingRequests: [], toolCalls: [],
      messages: [{ messageId: "q", role: "user", providerTurnId: "turn", text: question },
        { messageId: "a", role: "assistant", providerTurnId: "turn", text: answer }] } }],
  });
  const history = snapshot.history?.[0];
  if (history?.status !== "available" || !snapshot.runs[0]) throw new Error("Missing conversation");
  const patches = new Map<string, string>();
  const files = ["review.md", "install.md", "performance.md", "acceptance.md"].map((name, index) => {
    const path = "m110-review/" + name;
    const line = ["暂停扩展功能", "核对安装版本", "检查响应耗时", "返回原消息"][index];
    const item = diffPatchResponseSchema.parse({ path, patch: "@@ -1 +1 @@\n-待整理\n+" + line });
    if (item.patch) patches.set(path, item.patch);
    return { path, status: "modified", additions: 1, deletions: 1 };
  });
  const inputTokens = previous?.[2] ?? 9020;
  const usage = active || scene === "failed" || scene === "empty" ? undefined : aggregateAttemptUsages([{
    attemptId: target.id, usage: attemptUsageSchema.parse({ status: "known", inputTokens,
      outputTokens: previous?.[3] ?? 1380, cachedReadTokens: Math.floor(inputTokens / 2), cacheIncludedInInput: true,
      costUsd: null, costSource: "unknown", updatedAt: finishedAt }),
  }]);
  const measured = scene === "done" || scene === "members";
  return { target, read, usage, tools: measured ? 2 : undefined, members: scene === "members" ? 2 : undefined,
    context: index === 3 || measured ? "上下文压缩" : undefined, run: snapshot.runs[0], question: history.value.messages[0]!.text, answer: history.value.messages[1]!.text,
    approval: snapshot.pendingRequests[0]?.kind === "approval" ? snapshot.pendingRequests[0].prompt : undefined, model: "GPT-6.3-Astra", patches,
    changes: changed ? runDiffSummarySchema.parse({ source: "checkpoint", runId: target.id, files,
      total: { fileCount: 4, additions: 4, deletions: 4, truncated: false } }) : undefined };
}

function Candidate({ scene, changed, open }: { scene: Scene; changed: boolean; open: boolean }) {
  const props = useMemo(() => sample(scene, changed), [scene, changed]);
  return <RunReviewPreview turns={[props]} title="M1.10 里程碑审查" initial={open ? "run" : null} />;
}

export default { title: "Design Only/RunReviewTab", component: RunReviewPreview, parameters: { layout: "fullscreen" } } satisfies Meta<typeof RunReviewPreview>;
const story = (scene: Scene, changed = false, open = true): StoryObj => ({
  render: () => <Candidate scene={scene} changed={changed} open={open} />,
});
export const Summary = story("done", true, false);
export const Files = story("done", true);
export const Discussion = story("disabled");
export const Working = story("running");
export const Approval = story("approval");
export const Failed = story("failed");
export const Loading = story("loading");
export const Empty = story("empty");
export const Retry = story("offline");
export const Long = story("long");
export const Members = story("members");

function Conversation({ initial }: { initial: "thread" | "run" | null }) {
  const turns = useMemo(() => [
    ...historyRows.map((_, index) => ({ ...sample(index === 2 ? "done" : "disabled", false, index),
      tools: [1, 1, 2, 0][index], context: index === 3 ? "压缩摘要" : index === 2 ? "上下文压缩" : undefined })) ,
    sample("members", true),
  ].map((turn, index) => ({ ...turn, capacity: 32000, composition: snapshots[index] })), []);
  return <RunReviewPreview turns={turns} initialIndex={3} title="M1.10 里程碑审查" initial={initial} />;
}

export const Insights: StoryObj = { render: () => <Conversation initial="thread" /> };
export const ConversationEntry: StoryObj = { render: () => <Conversation initial={null} /> };

export const FourthRun: StoryObj = { render: () => <Conversation initial="run" /> };
