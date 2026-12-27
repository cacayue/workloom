import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { runDetailsPageSchema, runDetailsQuerySchema, threadsContract } from "@workloom/contracts";
import { approval, binding, row } from "@/stories/workbench/story-data";
import { RunReviewPreview, type PreviewTurn } from "./run-review-preview";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { delegationScenario } from "@/stories/workbench/delegation-story-fixtures";
import { projectRunReview, reviewExcerpt, reviewHeading } from "./run-review-model";

type Scene = "queued" | "complex" | "plain" | "window" | "interrupted" | "running" | "failed" | "approval";
const start = Date.parse("2026-12-22T02:24:00Z");
const at = (ms: number) => new Date(start + ms).toISOString();

function fixture(scene: Scene, t: TFunction<"workbench">) {
  const complex = scene === "complex";
  const calls = ["agent_read_result", "agent_read_thread", "agent_read_thread", "commandExecution", "commandExecution", "read_file"].map((name, index) => ({
    name, providerTurnId: "turn", toolCallId: "tool-" + index, status: "completed",
    title: index === 3 ? '/bin/bash -lc "rtk git status -sb"' : index === 4 ? "pnpm test " + "--filter validation ".repeat(40) : name,
    ...(index === 5 && { target: "src/validation.ts" }), detail: { output: "record " + index },
  }));
  const waiting = scene === "approval";
  const running = waiting || scene === "running";
  const parallel = scene === "interrupted";
  const turns = Array.from({ length: scene === "window" ? 3 : scene === "queued" ? 2 : 1 }, (_, index) => {
    const queued = scene === "queued" && index === 1;
    const id = "run-a-" + index;
    const startedAt = at(index * 60000);
    const finishedAt = at(index * 60000 + 6400);
    const target = runDetailsQuerySchema.parse({ by: "run", id });
    const request = waiting && approval.kind === "approval" ? { ...approval, prompt: "允许读取安装版验收日志吗？" } : undefined;
    const question = [parallel ? "请并行核对安装包和性能日志。" : "这次发布还缺哪项验收？",
      "安装包核对完了吗？", "下一步应该检查什么？"][index]!;
    const answer = queued ? "" : complex ? "日期边界检查已返回，长文件名仍在验证。" : waiting ? "需要先读取安装版验收日志。" : running ? "正在核对验收记录。" : "还需要核对安装版的恢复路径。";
    const status = queued ? { status: "queued" } : running ? { status: "running", startedAt } : { status: "succeeded", startedAt, finishedAt, result: {} };
    const snapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
      thread: { ...row, id: "parent", ...(complex && { title: "核对订单导出的日期与长文件名" }) }, throughSeq: 42, bindings: [binding],
      ...(complex && {
        delegations: { items: delegationScenario("default").tasks.map(task => ({ ...task, parentThreadId: "parent", parentRunId: id })), notDispatched: [] },
        inputs: [{ id: "input-" + index, threadId: "parent", deliveryMode: "auto", targetRunId: null, status: "dispatched",
          position: 1, createdAt: startedAt, updatedAt: startedAt, selection: null, attachments: [], policy: null, lastPreflightError: null,
          prompt: "[full-access] d4 (插话送达 · H4): completed", sourceKind: "delegation_result", continuation: null,
          delegationResult: { delegationId: "date", boundRunId: "run-date", boundAttemptId: "attempt-date" },
          delegationResults: [{ delegationId: "date", boundRunId: "run-date", boundAttemptId: "attempt-date" }] }],
      }),
      attempts: parallel || complex ? [{ id: "attempt-1", runId: id, instanceId: binding.instanceId, providerThreadId: binding.providerThreadId,
        dispatchedAt: startedAt, native: { kind: "identified", startedAt, turnId: "turn" },
        dispatch: { kind: "possiblyDelivered", loss: null } }] : [],
      runs: [{ id, inputId: "input-" + index, threadId: "parent", createdAt: startedAt, ...status }],
      pendingRequests: request ? [request] : [],
      timelineByRun: { [id]: [
        ...(complex ? calls.map((call, i) => ({ seq: 30 + i, kind: "tool_call", refId: call.toolCallId, startedAt: at(500 + i * 100) })) : []),
        ...(parallel ? [
          { seq: 38, kind: "tool_call", refId: "package", startedAt: at(500), finishedAt: at(4300) },
          { seq: 39, kind: "tool_call", refId: "performance", startedAt: at(650), finishedAt: at(5200) },
        ] : []),
        ...(request ? [{ seq: 40, kind: "request", refId: request.id, startedAt: at(1200) }] : []),
        ...(running || queued ? [] : [{ seq: 41, kind: "assistant_message", refId: "answer", startedAt: at(index * 60000 + 6100) }]),
      ] },
      history: parallel || complex ? [{
      status: "available", binding, value: { threadId: "parent", providerThreadId: binding.providerThreadId,
        capturedAt: finishedAt, title: null, latestTurn: null, pendingRequests: [], messages: complex ? [{ messageId: "answer", providerTurnId: "turn", role: "assistant", text: answer }] : [], toolCalls: complex ? calls : [
          { toolCallId: "package", providerTurnId: "turn", name: "read", title: "读取安装包版本", status: "completed" },
          { toolCallId: "performance", providerTurnId: "turn", name: "read", title: "读取性能日志", status: "failed" },
        ] },
      }] : null,
    });
    const round = projectRunReview(snapshot).rounds[0]!;
    const { run, activity, busy, reply, members } = round.executions[0]!;
    const tools = activity.flatMap(item => item.kind === "tool" && item.tool ? [item.tool] : []);
    const first = runDetailsPageSchema.parse({ mode: "replace", throughSeq: 42, cursor: "first", hasMore: parallel,
      gaps: [parallel ? "sync_gap" : "measurement_disabled"], firstToken: [], timings: [], clickToVisible: [],
      entries: [{ key: "run:" + id, fact: { id, status: run.status } }],
    });
    const later = runDetailsPageSchema.parse({ ...first, mode: "upsert", throughSeq: 44, cursor: "second", hasMore: false,
      entries: [{ key: "continuity:44", fact: { run_id: id, marker_kind: "context_handoff", session_reused: 1 } }],
    });
    let failed = false;
    const read: PreviewTurn["read"] = async query => {
      const { cursor } = runDetailsQuerySchema.parse(query);
      if (scene === "failed" && !failed) {
        failed = true;
        throw new Error("Connection lost");
      }
      return cursor ? later : first;
    };
    const preview: PreviewTurn = { run, reply, topic: complex ? reviewExcerpt(snapshot.thread.title ?? "") : "", question: complex ? reviewHeading(round, t) : question, tasks: members, busy, calls: tools, tools: tools.length, answer: reply || answer, target, read, patches: new Map(), model: "GPT-6.3-Astra",
      approval: request?.prompt, activity };
    return { preview, request };
  });
  return { turns: turns.map(item => item.preview), request: turns[0]?.request };
}

function Candidate({ scene }: { scene: Scene }) {
  const { t } = useTranslation("workbench");
  const { turns, request } = useMemo(() => fixture(scene, t), [scene, t]);
  const overview = scene === "plain" || scene === "window";
  return <RunReviewPreview title={turns[0]?.topic || "发布验收"} turns={turns} initial={scene === "queued" ? null : overview ? "thread" : "run"}
    window={scene === "window" ? { round: 2, used: 8200, capacity: 32000, stale: true } : null}
    partial={scene === "interrupted"} request={request} />;
}

export default { title: "Design Only/RunReviewDegraded", component: Candidate,
  parameters: { layout: "fullscreen" } } satisfies Meta<typeof Candidate>;
const story = (scene: Scene): StoryObj<typeof Candidate> => ({ args: { scene } });
export const Complex = story("complex");
export const NoSnapshot = story("plain");
export const WindowOnly = story("window");
export const Interrupted = story("interrupted");
export const Queued = story("queued");
export const Running = story("running");
export const ReadFailed = story("failed");
export const WaitingForApproval = story("approval");
