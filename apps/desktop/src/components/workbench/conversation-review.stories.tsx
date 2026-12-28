import { executionTargetKey, threadsContract } from "@workloom/contracts";
import type { Meta } from "@storybook/react-vite";
import { delegationScenario } from "@/stories/workbench/delegation-story-fixtures";
import { accounts, summary } from "@/features/usage/usage-fixtures";
import { TooltipProvider } from "@/components/ui/tooltip";
import { STORY_PROVIDERS, STORY_PROJECTS, INITIAL_PRESETS, INITIAL_CREWS } from "./execution-presets-fixtures";
import { ConversationReview } from "./conversation-review";

function scene(state: string, followUpBehavior: "steer" | "queue" = "steer", supportsSteer = true) {
  const base = delegationScenario(state === "empty" ? "empty" : state === "long" ? "issues" : "default");
  const decisions = delegationScenario("decisions");
  const members = base.tasks.map((original, index) => {
    const data = index === 1 && state !== "long" ? decisions : base;
    const task = data.tasks[index] ?? original;
    const snapshot = data.snapshots[task.childThreadId]!;
    const active = snapshot.thread.activeRun;
    const context = snapshot.runs.find((run) => run.id === active?.runId)?.firstContext;
    const selection = task.actualTarget ?? task.requestedTarget;
    const history = snapshot.history?.[0];
    const edit =
      history?.status === "available"
        ? history.value.toolCalls.find((call) => call.actionKind === "edit")
        : undefined;
    const request = snapshot.pendingRequests[0];
    const command =
      request?.kind === "approval" && task.id === "date"
        ? /^允许运行 (.+) 吗？$/.exec(request.prompt)?.[1]
        : undefined;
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
      approval:
        command && request
          ? { id: request.id, question: "为检查跨日订单，允许执行以下命令吗？", command }
          : undefined,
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
      <TooltipProvider>
        <ConversationReview
          input={{
            providers: STORY_PROVIDERS,
            project: STORY_PROJECTS[0]!,
            selection: INITIAL_PRESETS[0]!.selection,
          }}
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
            return (
              req?.kind === "approval" &&
              req.id === request &&
              req.allowedDecisions.some((value) => value === answer)
            );
          }}
        />
      </TooltipProvider>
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
