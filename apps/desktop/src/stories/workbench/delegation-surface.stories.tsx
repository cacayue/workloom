import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { delegationSummarySchema, threadLiveStreamEventSchema, threadsContract, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import { useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DelegationWorkbench } from "@/components/workbench/delegation-workbench";
import type { MemberView } from "@/features/thread/delegation-member";
import { delegationScenario, parentMessage, STORY_AGENTS, STORY_FILES, type DelegationScene } from "./delegation-story-fixtures";

interface Props {
  scene: DelegationScene;
  selected?: string;
  initialText?: string;
  initialAgent?: number;
  load?: "loading" | "error";
}

function DelegationStory({ scene, selected, initialText, initialAgent, load }: Props) {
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

  return <QueryClientProvider client={client}>
    <TooltipProvider>
      <DelegationWorkbench title="订单导出 · 文件命名" project="Orders" model="Pi Local · Claude Sonnet 4.5"
        agents={STORY_AGENTS} fileState={{ status: "ready", items: STORY_FILES }}
        initialText={initialText} initialAgent={initialAgent === undefined ? undefined : STORY_AGENTS[initialAgent]}
        requests={tasks.flatMap(task => snapshots[task.childThreadId]!.pendingRequests
          .filter(request => request.attemptId && request.attemptId === task.boundAttemptId)
          .map(request => ({ task, request })))}
        initialTask={selected}
        events={events} tasks={tasks} conversations={conversations} results={scenario.results} cancellingIds={busy}
        onRetry={() => setFailure(undefined)}
        onSend={(prompt, delegationTarget) => {
          const { body } = threadsContract.send["~orpc"].inputSchema!.parse({
            params: { threadId: "export" }, body: { commandId: crypto.randomUUID(), prompt, ...(delegationTarget && { delegationTarget }) },
          });
          setEvents(previous => [...previous, parentMessage("user", body.prompt)]);
        }}
        onFollowUp={command => {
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
        }}
        onCancel={id => {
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
        }}
        onRespond={async (threadId, requestId, body) => {
          threadsContract.respondRequest["~orpc"].inputSchema!.parse({ params: { threadId, requestId }, body });
          threadsContract.respondRequest["~orpc"].outputSchema!.parse({ status: "resolved" });
          updateSnapshot(threadId, snapshot => ({
            ...snapshot, pendingRequests: snapshot.pendingRequests.filter(request => request.id !== requestId || request.attemptId !== body.attemptId),
          }));
          setTasks(previous => previous.map(task =>
            task.childThreadId === threadId && task.boundAttemptId === body.attemptId
              ? delegationSummarySchema.parse({ ...task, status: "running", blockedReason: null }) : task));
        }} />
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
export const FailureViolationAndNotDispatched: Story = { args: { scene: "issues" } };
export const ObserveOnly: Story = { args: { scene: "observe", selected: "review" } };
export const LoadingMember: Story = { args: { scene: "default", selected: "date", load: "loading" } };
export const RetryMember: Story = { args: { scene: "default", selected: "date", load: "error" } };
export const LoadingAndEmptyStates: Story = { args: { scene: "empty" } };
export const NarrowViewport: Story = {
  globals: { viewport: { value: "panel" } },
  args: { scene: "default", selected: "date", initialAgent: 0 },
};
