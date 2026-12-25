import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { conversationInsightsPageSchema, conversationInsightsQuerySchema, runDetailsPageSchema, threadsContract } from "@workloom/contracts";
import { row } from "@/stories/workbench/story-data";
import { RunReviewPreview, type PreviewTurn } from "./run-review-preview";
import { SessionInsightHistory } from "./session-insight-history";
import { useConversationInsights, type InsightsReader } from "./use-conversation-insights";

type Scene = "history" | "boundaries" | "missing" | "empty" | "loading" | "retry" | "page-failed" | "revoked" | "unknown";
const owner = { threadId: "history-preview", projectId: null };
const start = Date.parse("2026-12-25T01:00:00Z");
const at = (minute: number) => new Date(start + minute * 60000).toISOString();
const model = "GPT-6.3-Astra";
function point(seq: number, minute = seq, generation = "session-a") {
  return { provider: "codex", version: "0.180.0", model, generation, sourceSeq: seq, at: at(minute) };
}
function windowEntry(seq: number, used: number | null, { minute, generation, compaction, selectedModel = model }: {
  minute?: number; generation?: string; compaction?: boolean; selectedModel?: string;
} = {}) {
  return { seq, sample: { ...point(seq, minute, generation), model: selectedModel, kind: "window", scope: "session",
    basis: compaction ? "codex_compaction_estimate" : "codex_active", precision: compaction ? "estimated" : "reported",
    unit: "token", used, capacity: 258400 } };
}
function compact(seq: number, phase: "started" | "completed", minute?: number) {
  return { seq, sample: { ...point(seq, minute), kind: "compaction", scope: "session", eventKey: "compaction-a", phase, basis: "codex_item" } };
}
const otherModel = "GPT-6.3-Astra — deployment review model with a long workspace label";
function normalHistory() {
  const latest = windowEntry(15, 46820, { minute: 93, selectedModel: "GPT-6.3" });
  return {
    latest,
    entries: [latest, windowEntry(14, 42830, { minute: 84, selectedModel: "GPT-6.3" }),
      windowEntry(13, 30110, { minute: 77, selectedModel: "GPT-6.3" }),
      windowEntry(12, 27110, { minute: 71, selectedModel: "GPT-6.3" }),
      windowEntry(11, 23960, { minute: 62 }), windowEntry(10, 19440, { minute: 51 }),
      windowEntry(9, 12940, { minute: 43 }), compact(8, "completed", 41), compact(7, "started", 39),
      windowEntry(6, 41790, { minute: 34 }), windowEntry(5, 35800, { minute: 26 }),
      windowEntry(4, 22180, { minute: 12 }), windowEntry(3, 18140, { minute: 7 })],
    older: [windowEntry(2, 14130, { minute: -2 }), windowEntry(1, 10140, { minute: -11 })],
    pagedLatest: windowEntry(16, 50210, { minute: 102, selectedModel: "GPT-6.3" }),
  };
}
function boundaryHistory(unknown: boolean) {
  const latest = windowEntry(14, unknown ? null : 22105, { generation: "session-b", selectedModel: otherModel });
  return {
    latest,
    entries: [latest, windowEntry(13, 21400, { generation: "session-b", selectedModel: otherModel }),
      windowEntry(12, 20850, { generation: "session-b" }), windowEntry(11, 19400, { generation: "session-b" }),
      windowEntry(10, 24100), windowEntry(9, null), windowEntry(8, 22700), windowEntry(7, 21950),
      windowEntry(6, 24150, { compaction: true }), windowEntry(5, 25480, { compaction: true }), compact(4, "completed")],
    older: [compact(3, "started"), windowEntry(2, 32830), windowEntry(1, 29000)],
    pagedLatest: windowEntry(15, 24800, { generation: "session-b", selectedModel: otherModel }),
  };
}
function data(scene: Scene) {
  const discontinuous = scene === "boundaries" || scene === "missing" || scene === "unknown";
  const history = discontinuous ? boundaryHistory(scene === "unknown") : normalHistory();
  const latestAttempt = { runId: "follow-up", attemptId: "attempt-b", generation: history.latest.sample.generation };
  const head = conversationInsightsPageSchema.parse(scene === "empty" ? {
    entries: [], nextBefore: null, latestWindow: null, latestAttempt: null, gaps: [],
  } : {
    entries: history.entries, nextBefore: history.entries.at(-1)!.seq,
    latestWindow: history.latest, latestAttempt, gaps: scene === "missing" ? ["collector_loss"] : [],
  });
  const older = conversationInsightsPageSchema.parse({
    entries: history.older, nextBefore: null, latestWindow: history.pagedLatest, latestAttempt,
    gaps: scene === "missing" ? ["collector_loss", "retention"] : [],
  });
  let failed = false;
  const read: InsightsReader = async (query, signal) => {
    const { before } = conversationInsightsQuerySchema.parse(query);
    if (scene === "loading") return new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    if (scene === "retry" && !failed) { failed = true; throw new Error("Unavailable connection"); }
    if (scene === "page-failed" && before !== undefined && !failed) { failed = true; throw new Error("Unavailable connection"); }
    if (scene === "revoked" && before !== undefined) return "unavailable";
    return before === undefined ? head : older;
  };
  const turns: PreviewTurn[] = [
    ["review", "之前的发布记录里还缺哪项？", "缺安装后的故障恢复记录。"],
    ["follow-up", "现在先验证哪个步骤？", "从安装版打开原对话，再从独立记录核对恢复。"],
  ].map(([id, question, answer], index) => {
    const snapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
      thread: { ...row, id: owner.threadId, projectId: null, worktreeId: null }, throughSeq: 8,
      bindings: [], attempts: [], pendingRequests: [], history: null,
      runs: [{ id, threadId: owner.threadId, inputId: "input-" + index, status: "succeeded", createdAt: at(index * 6),
        startedAt: at(index * 6), finishedAt: at(index * 6 + 1), result: {} }],
    });
    const page = runDetailsPageSchema.parse({ mode: "replace", entries: [], throughSeq: 8, cursor: "latest",
      hasMore: false, gaps: ["measurement_disabled"], firstToken: [], timings: [], clickToVisible: [] });
    return { run: snapshot.runs[0]!, question: question!, answer: answer!, model, patches: new Map(),
      target: { by: "run", id: id! }, read: async () => page,
      activity: [{ kind: "reply", key: "reply-" + id, at: at(index * 6 + 1) }] };
  });
  return { read, turns };
}

function Candidate({ scene }: { scene: Scene }) {
  const { read, turns } = useMemo(() => data(scene), [scene]);
  const reader = useConversationInsights(owner, read, scene, false);
  return <RunReviewPreview turns={turns} initial="thread" title="发布验收"
    contextRecords={<SessionInsightHistory reader={reader} disconnected={false} />} />;
}

export default { title: "Design Only/SessionInsightHistory", component: Candidate,
  parameters: { layout: "fullscreen" } } satisfies Meta<typeof Candidate>;
const story = (scene: Scene): StoryObj<typeof Candidate> => ({ args: { scene } });
export const History = story("history");
export const Boundaries = story("boundaries");
export const MissingSamples = story("missing");
export const Empty = story("empty");
export const Loading = story("loading");
export const ReadFailed = story("retry");
export const PageFailed = story("page-failed");
export const Revoked = story("revoked");
export const UnknownOccupancy = story("unknown");
