import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { delegationSummarySchema, threadLiveStreamEventSchema, threadsContract, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import { useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DelegationWorkbench } from "@/components/workbench/delegation-workbench";
import type { MemberView } from "@/features/thread/delegation-member";
import { provider } from "./story-data";
import { delegationScenario, parentMessage, STORY_AGENTS, STORY_FILES, type DelegationScene } from "./delegation-story-fixtures";
import { StoryDelegationParent } from "./story-delegation-parent";

const providers = STORY_AGENTS.filter(agent => agent.availability === "ready").map(agent => ({
  ...provider, driver: agent.driver, instanceId: agent.selection.instanceId, displayName: agent.instanceLabel,
  models: [{ ...(agent.driver === "codex" ? provider.models[0]! : { isCustom: false, isDefault: true, capabilities: {} }),
    slug: agent.selection.model, name: agent.modelLabel }],
}));

interface Props {
  scene: DelegationScene;
  selected?: string;
  initialText?: string;
  load?: "loading" | "error";
}

function DelegationStory({ scene, selected, initialText, load }: Props) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
  const [scenario] = useState(() => delegationScenario(scene));
  const [tasks, setTasks] = useState(scenario.tasks);
  const [events, setEvents] = useState(scenario.events);
  const [snapshots, setSnapshots] = useState(scenario.snapshots);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState(load);
  const conversations: Record<string, MemberView> = {};
  for (const task of tasks) {
    const snapshot = snapshots[task.childThreadId]!;
    const run = snapshot.runs.find(item => item.id === task.boundRunId);
    const event = threadLiveStreamEventSchema.parse({
      type: "live.snapshot",
      snapshot: run?.status === "running" ? {
        runId: run.id, threadId: task.childThreadId, attemptId: task.boundAttemptId, providerId: snapshot.thread.latestProvider,
        startedAt: run.startedAt, phase: snapshot.pendingRequests.length ? "waiting_request" : "responding",
        pendingRequests: snapshot.pendingRequests, toolCalls: [], streamingMessages: [],
      } : null,
    });
    if (event.type !== "live.snapshot") throw new Error("Expected a live snapshot");
    conversations[task.childThreadId] = task.id === selected && failure
      ? failure === "error" ? { status: "error", message: "成员会话读取超时。" } : { status: "loading" }
      : { status: "ready", snapshot, live: event.snapshot };
  }
  function updateSnapshot(threadId: string, update: (snapshot: ThreadSnapshotWithHistory) => unknown) {
    setSnapshots(previous => ({
      ...previous, [threadId]: threadsContract.snapshot["~orpc"].outputSchema!.parse(update(previous[threadId]!)),
    }));
  }

  const project = { id: "orders", name: "Orders", workspaceRoot: "/workspace/exports", status: "active" as const, repositoryIdentity: null };
  const requests = tasks.flatMap(task => snapshots[task.childThreadId]!.pendingRequests
    .filter(request => request.attemptId && request.attemptId === task.boundAttemptId)
    .map(request => ({ task, request })));
  function cancelTask(id: string) {
    const task = tasks.find(item => item.id === id);
    if (!task || busy.has(id)) return;
    setBusy(previous => new Set(previous).add(id));
    window.setTimeout(() => {
      const settledAt = new Date().toISOString();
      const result = threadsContract.cancelDelegation["~orpc"].outputSchema!.parse({
        delegationId: id, handle: task.handle, status: "cancelled", alreadyTerminal: false,
        requestedTarget: task.requestedTarget, actualTarget: task.actualTarget,
      });
      setTasks(previous => previous.map(row => row.id === id
        ? delegationSummarySchema.parse({ ...row, status: result.status, blockedReason: null, settledAt, updatedAt: settledAt, elapsedMs: Date.parse(settledAt) - Date.parse(row.createdAt) }) : row));
      updateSnapshot(task.childThreadId, snapshot => ({
        ...snapshot, thread: { ...snapshot.thread, activeRun: null }, pendingRequests: [],
        runs: snapshot.runs.map(run => run.id === task.boundRunId ? { ...run, status: "cancelled", finishedAt: settledAt } : run),
      }));
      setBusy(previous => new Set([...previous].filter(value => value !== id)));
    }, 320);
  }

  return <QueryClientProvider client={client}>
    <TooltipProvider>
      <main className="h-full">
      <DelegationWorkbench title="订单导出 · 文件命名" providers={providers} project={project}
        showHeader fullViewport
        requests={requests}
        initialTask={selected}
        tasks={tasks} members={scenario.members} conversations={conversations} results={scenario.results} cancellingIds={busy}
        onRetry={() => setFailure(undefined)}
        renderParent={(dock, onInspect) => (
          <StoryDelegationParent
            project={project}
            providers={providers}
            model={STORY_AGENTS[1]!.selection}
            tasks={tasks}
            events={events}
            results={scenario.results}
            cancellingIds={busy}
            requests={requests}
            agents={STORY_AGENTS}
            fileState={{ status: "ready", items: STORY_FILES }}
            initialText={initialText}
            dock={dock}
            onInspect={onInspect}
            onCancel={cancelTask}
            onSend={(prompt, promptFragments, selection) => {
              const { body } = threadsContract.send["~orpc"].inputSchema!.parse({
                params: { threadId: "export" }, body: { commandId: crypto.randomUUID(), prompt, selection, ...(promptFragments?.length && { promptFragments }) },
              });
              setEvents(previous => [...previous, parentMessage("user", body.prompt)]);
            }}
          />
        )}
        onFollowUp={async command => {
          const { body } = threadsContract.sendFollowUp["~orpc"].inputSchema!.parse({ params: { threadId: "export" }, body: command });
          const at = new Date().toISOString();
          updateSnapshot(body.childThreadId, snapshot => ({
            ...snapshot,
            inputs: [...snapshot.inputs ?? [], {
              id: body.commandId, sourceKind: "user", status: body.deliveryMode === "steer" ? "dispatched" : "queued",
              targetRunId: body.deliveryMode === "steer" ? snapshot.thread.activeRun?.runId : null, deliveryMode: body.deliveryMode,
              position: snapshot.inputs?.length ?? 0, threadId: body.childThreadId, prompt: body.prompt, continuation: null,
              attachments: [], selection: null, policy: null, lastPreflightError: null, createdAt: at, updatedAt: at,
            }],
          }));
          return { inputId: body.commandId };
        }}
        onRespond={async (threadId, requestId, body) => {
          threadsContract.respondRequest["~orpc"].inputSchema!.parse({ params: { threadId, requestId }, body });
          const task = tasks.find(item => item.childThreadId === threadId && item.boundAttemptId === body.attemptId);
          const request = snapshots[threadId]?.pendingRequests.find(item => item.id === requestId && item.attemptId === body.attemptId);
          if (!task || !request || request.kind !== body.kind) throw new Error("请求已失效");
          let summary: string;
          if (request.kind === "user_input" && body.kind === "user_input") {
            summary = request.questions.map(question => {
              if (question.isSecret) return question.prompt + " · 已回答";
              const answer = body.answers[question.id];
              const values = typeof answer === "string" ? [answer] : answer ?? [];
              const labels = values.map(value => question.options?.find(option => option.id === value)?.label ?? value);
              return question.prompt + " · " + labels.join("、");
            }).join("\n");
          } else if (request.kind === "approval" && body.kind === "approval" && request.allowedDecisions.includes(body.decision)) {
            const decisions = { decline: "已拒绝", accept: "已允许本次", cancel: "已取消", acceptAlways: "始终允许", acceptForSession: "此会话允许" };
            summary = request.prompt + " · " + decisions[body.decision];
          } else {
            throw new Error("回复与请求不匹配");
          }
          setEvents(previous => [...previous, { kind: "decision", id: JSON.stringify([threadId, body.attemptId, requestId]),
            source: task.title ?? task.handle, summary }]);
          threadsContract.respondRequest["~orpc"].outputSchema!.parse({ status: "resolved" });
          updateSnapshot(threadId, snapshot => ({
            ...snapshot, pendingRequests: snapshot.pendingRequests.filter(request => request.id !== requestId || request.attemptId !== body.attemptId),
          }));
          const stillWaiting = snapshots[threadId]!.pendingRequests.some(item =>
            item.attemptId === body.attemptId && item.id !== requestId);
          if (!stillWaiting) setTasks(previous => previous.map(task =>
            task.childThreadId === threadId && task.boundAttemptId === body.attemptId
              ? delegationSummarySchema.parse({ ...task, status: "running", blockedReason: null }) : task));
        }} />
      </main>
    </TooltipProvider>
  </QueryClientProvider>;
}

const meta = {
  title: "Thread/DelegationSurface",
  component: DelegationStory,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof DelegationStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DefaultWorkbench: Story = { args: { scene: "default" } };
export const ComposerAgentPicker: Story = { args: { scene: "default", initialText: "请检查导出规则 @" } };
export const ActiveMember: Story = { args: { scene: "default", selected: "review" } };
export const PendingDecisions: Story = { args: { scene: "decisions" } };
export const ProcessingAndReread: Story = { args: { scene: "lifecycle", selected: "suffix" } };
export const FailureViolationAndNotDispatched: Story = { name: "Failure and not dispatched", args: { scene: "issues" } };
export const ObserveOnly: Story = { args: { scene: "observe", selected: "review" } };
export const LoadingMember: Story = { args: { scene: "default", selected: "date", load: "loading" } };
export const RetryMember: Story = { args: { scene: "default", selected: "date", load: "error" } };
export const LoadingAndEmptyStates: Story = { args: { scene: "empty" } };
export const NarrowViewport: Story = {
  globals: { viewport: { value: "panel" } },
  args: { scene: "default", selected: "date" },
};
