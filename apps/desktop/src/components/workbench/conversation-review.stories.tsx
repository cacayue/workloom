import { executionTargetKey, threadsContract } from "@workloom/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { binding, row } from "@/stories/workbench/story-data";
import type { Meta } from "@storybook/react-vite";
import { delegationScenario } from "@/stories/workbench/delegation-story-fixtures";
import { accounts, summary } from "@/features/usage/usage-fixtures";
import { TooltipProvider } from "@/components/ui/tooltip";
import { STORY_PROVIDERS, STORY_PROJECTS, INITIAL_PRESETS, INITIAL_CREWS } from "./execution-presets-fixtures";
import { ConversationReview } from "./conversation-review";

function scene(state: string, followUpBehavior: "steer" | "queue" = "steer", supportsSteer = true) {
  const at = new Date(Date.now() - 18000).toISOString();
  const waiting = state === "questions";
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
  const parentRequests =
    state === "questions"
      ? [
          {
            kind: "approval",
            id: "check-orders",
            attemptId: "attempt-2",
            providerSessionId: "review",
            providerTurnId: "turn-2",
            status: "pending",
            prompt: "允许读取订单导出样本吗？",
            allowedDecisions: ["accept", "decline"],
          },
        ]
      : [];
  const parentSnapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
    thread: {
      ...row,
      id: "export",
      title: "导出文件名修复",
      projectId: "orders",
      worktreeId: null,
      createdAt: at,
      updatedAt: at,
      activeRun: waiting ? { runId: "run-2", status: "running" } : null,
    },
    throughSeq: 10,
    bindings: [binding],
    pendingRequests: parentRequests,
    attempts: [
      {
        ...binding,
        id: "attempt-2",
        runId: "run-2",
        dispatchedAt: at,
        dispatch: { kind: "possiblyDelivered", loss: null },
        native: waiting
          ? { kind: "identified", turnId: "turn-2", startedAt: at }
          : { kind: "terminal", turnId: "turn-2", startedAt: at, endedAt: at, observedAt: at, outcome: "completed" },
      },
    ],
    runs: [
      {
        id: "run-2",
        threadId: "export",
        inputId: "input-2",
        createdAt: at,
        startedAt: at,
        ...(waiting ? { status: "running" } : { status: "succeeded", finishedAt: at, result: null }),
      },
    ],
    history: [
      {
        status: "available",
        binding,
        value: {
          threadId: "export",
          providerThreadId: binding.providerThreadId,
          capturedAt: at,
          title: "导出文件名修复",
          latestTurn: null,
          pendingRequests: parentRequests,
          toolCalls: [],
          messages: [
            "修复订单导出的文件名。超长店名不能丢扩展名，日期按门店时区计算。",
            "我把文件名和日期拆开处理，再用跨日样本检查两项改动。",
          ].map((text, i) => ({
            messageId: "export-" + i,
            providerTurnId: "turn-2",
            role: i ? "assistant" : "user",
            text,
          })),
        },
      },
    ],
  });
  const base = delegationScenario(state === "empty" ? "empty" : state === "long" ? "issues" : "default");
  const decisions = delegationScenario("decisions");
  const members = base.tasks.map((original, index) => {
    const data = (state === "questions" ? index === 0 : index === 1 && state !== "long") ? decisions : base;
    const task = data.tasks[index] ?? original;
    const originalSnapshot = data.snapshots[task.childThreadId]!;
    const snapshot = originalSnapshot.pendingRequests.length
      ? threadsContract.snapshot["~orpc"].outputSchema!.parse({
          ...originalSnapshot,
          history: originalSnapshot.history?.map((entry) =>
            entry.status !== "available"
              ? entry
              : {
                  ...entry,
                  value: {
                    ...entry.value,
                    messages: entry.value.messages.filter((message) => message.role !== "assistant"),
                  },
                },
          ),
        })
      : originalSnapshot;
    const stoppedSnapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
      ...snapshot,
      thread: { ...snapshot.thread, activeRun: null },
      pendingRequests: [],
      runs: snapshot.runs.map((run) =>
        run.status === "running" ? { ...run, status: "cancelled", finishedAt: new Date().toISOString() } : run,
      ),
    });
    const active = snapshot.thread.activeRun;
    const context = snapshot.runs.find((run) => run.id === active?.runId)?.firstContext;
    const selection = task.actualTarget ?? task.requestedTarget;
    const history = originalSnapshot.history?.[0];
    const edit =
      history?.status === "available"
        ? history.value.toolCalls.find((call) => call.actionKind === "edit")
        : undefined;
    const request = snapshot.pendingRequests[0];
    return {
      task,
      delivery: {
        runState: active?.status,
        steerCompatible:
          supportsSteer &&
          active?.status === "running" &&
          active.runId === task.boundRunId &&
          snapshot.thread.queueState !== "paused" &&
          !!context &&
          executionTargetKey(context.selection) === executionTargetKey(selection) &&
          context.policy.runtimeMode === task.runtimeMode &&
          context.policy.interactionMode === "default",
      },
      snapshot,
      stoppedSnapshot,
      reply:
        history?.status === "available"
          ? (history.value.messages.find((message) => message.role === "assistant")?.text ??
            task.errorMessage ??
            "已停止。")
          : "暂无记录",
      request,
      file: "return name.slice(0, limit - ext.length) + ext; // 保留扩展名",
      diff: String(edit?.detail?.diff ?? ""),
    };
  });
  const latest = (id: string) => {
    if (id === "parent") return parentSnapshot.pendingRequests[0];
    const m = members.find((item) => item.task.id === id);
    if (!m?.request || state !== "race") return m?.request;
    const snapshot = decisions.snapshots[m.task.childThreadId]!;
    return threadsContract.snapshot["~orpc"].outputSchema!.parse({
      ...snapshot,
      pendingRequests: [{ ...m.request, id: "decision-new", prompt: "允许只读检查门店时区配置吗？" }],
    }).pendingRequests[0];
  };
  const now = Date.now();
  return {
    render: () => (
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <ConversationReview
            input={{
              providers: STORY_PROVIDERS,
              project: STORY_PROJECTS[0]!,
              selection: INITIAL_PRESETS[0]!.selection,
            }}
            parentSnapshot={parentSnapshot}
            members={members}
            followUpBehavior={followUpBehavior}
            roles={INITIAL_PRESETS.slice(0, 3)}
            teams={INITIAL_CREWS}
            state={state}
            providers={accounts}
            usage={(filter) => summary(state === "offline" ? "unknown" : "default", filter, now)}
            canReadRun={(id) => state !== "revoked" || id !== "suffix"}
            latest={latest}
            decide={(id, request, answer) => {
              const req = latest(id);
              if (!req || req.id !== request || req.attemptId !== answer.attemptId) return false;
              if (req.kind === "approval")
                return answer.kind === "approval" && req.allowedDecisions.includes(answer.decision);
              return answer.kind === "user_input" && req.questions.every((q) => !!answer.answers[q.id]);
            }}
          />
        </TooltipProvider>
      </QueryClientProvider>
    ),
  };
}
export default { title: "Workbench/Conversation Review", parameters: { layout: "fullscreen" } } satisfies Meta;
export const Parallel = scene("ready");
export const Replaced = scene("race");
export const Offline = scene("offline");
export const LongReadOnly = scene("long");
export const Empty = scene("empty");
export const Loading = scene("loading");
export const Retry = scene("error");

export const Revoked = scene("revoked");

export const PreferQueue = scene("ready", "queue");
export const NoSteer = scene("ready", "steer", false);

export const Questions = scene("questions");
