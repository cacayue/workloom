import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ArrowUp } from "lucide-react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { threadsContract, type ThreadInput } from "@workloom/contracts";
import { row, binding } from "@/stories/workbench/story-data";
import { delegationScenario } from "@/stories/workbench/delegation-story-fixtures";
import { QueueTray } from "./queue-tray";
import { TaskRows } from "./delegation-inline-card";
import { MemberNotices, useMemberNotices } from "./member-notice";
import { toQueueTrayItems } from "./composer-options";

const scenarios = ["排队", "启动", "回传", "混排", "提问", "失败", "已送达"] as const;
type Scene = typeof scenarios[number];

function Preview({ scene }: { scene: Scene }) {
  const waiting = scene === "排队" || scene === "启动";
  const state = waiting ? "running" : scene === "提问" ? "blocked" : scene === "失败" ? "failed" : "completed";
  const detail = {
    running: "正在核对新增入口与材质效果。",
    blocked: "性能验收未通过，是否保留当前模糊效果？",
    failed: "桌面构建失败，未能完成本轮验收。",
    completed: "已完成新增入口与材质调整，等待主对话核对变更。",
  }[state];
  const { t } = useTranslation("workbench");
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [createdAt] = useState(() => new Date(Date.now() - 319000).toISOString());
  const base = { threadId: "parent", deliveryMode: "queue", targetRunId: null, status: "queued", position: 0,
    createdAt, updatedAt: createdAt, selection: null, attachments: [], policy: null, lastPreflightError: null, continuation: null } as const;
  const result = { delegationId: "date", boundRunId: "run-date", boundAttemptId: "attempt-date" };
  const [items, setItems] = useState<ThreadInput[]>(() => {
    const notice: ThreadInput = { ...base, id: "notice", sourceKind: "delegation_result", delegationResult: result,
      delegationResults: [result], prompt: "[full-access] d23: completed" };
    return waiting || scene === "已送达" ? [] : scene === "混排" ? [
      { ...base, id: "first", sourceKind: "user", prompt: "请检查深色模式" }, notice,
      { ...base, id: "last", sourceKind: "user", prompt: "完成后继续验收" },
    ] : [notice];
  });
  const snapshot = threadsContract.snapshot["~orpc"].outputSchema!.parse({
    thread: { ...row, id: "parent" }, throughSeq: 42, bindings: [binding], attempts: [], runs: [], pendingRequests: [], history: [],
    delegations: { items: delegationScenario("default").tasks.filter(task => task.id === "date").map(task => ({
      ...task, parentThreadId: "parent", title: "第四批集成｜新增入口与材质收口", status: state, createdAt, elapsedMs: waiting ? 319000 : 351000,
    })), notDispatched: [] },
    inputs: waiting || items.some(item => item.id === "notice") ? items : [...items, {
      ...base, id: "notice", sourceKind: "delegation_result", delegationResult: result, delegationResults: [result],
      status: scene === "已送达" ? "dispatched" : "cancelled", prompt: "[full-access] d23: completed",
    }],
  });
  const tasks = snapshot.delegations!.items;
  const view = useMemberNotices(snapshot.inputs, tasks, items.length === 1 ? items[0] : undefined);
  const queue = <QueueTray items={toQueueTrayItems(items, undefined, t, tasks)} queueState="active" queuePauseReason={null} canSteer={false}
      onCancel={id => setItems(items.filter(item => item.id !== id))}
      onReorder={(id, index) => {
        const next = items.filter(item => item.id !== id);
        const moved = items.find(item => item.id === id);
        if (moved) next.splice(index, 0, moved);
        setItems(next);
      }} />;
  function enqueue() {
    if (!draft.trim()) return;
    setItems([...items, { ...base, id: crypto.randomUUID(), sourceKind: "user", prompt: draft.trim() }]);
    setDraft("");
  }
  return <TooltipProvider><MemberNotices value={view.scope}>
    <main className="mx-auto flex h-dvh max-w-3xl flex-col text-primary">
      <div role="log" aria-label="对话记录" className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
        <div className="flex min-h-full shrink-0 flex-col gap-5 p-4 leading-relaxed">
          <p className="max-w-full self-end rounded-xl bg-elevated px-4 py-2">第四批集成进展如何？</p>
          <p>新增入口已完成。第四批开发负责人正在核对深色模式和材质效果，我会继续检查分支状态。</p>
          <p className="self-end rounded-xl bg-elevated px-4 py-2">只更新这次重构的分支。</p>
          <p>远端出现他人新提交时我会停止推送。其他验收继续推进。</p>
          <TaskRows tasks={tasks} requests={[]} results={{}} cancellingIds={new Set()} onInspect={() => setExpanded(!expanded)} />
          {expanded && <p>{detail}</p>}
          <p className="self-end rounded-xl bg-elevated px-4 py-2">授权</p>
          {!waiting && <p>我会先核对最新集成提交和远端分支。只有远端仍是预期版本，才执行这次授权的带租约推送。</p>}
          <div className="flex justify-between text-sm text-secondary">
            <output>{t(scene === "排队" ? "queued" : waiting ? "phasePreparing" : "phaseThinking")}</output>
            <span>{waiting ? "12 秒" : "32 秒"}</span>
          </div>
        </div>
      </div>
      <footer className="max-h-[48dvh] shrink-0 overflow-y-auto px-4 pb-4 pt-2">
        {view.slot ? createPortal(queue, view.slot) : queue}
        <form className="flex items-end gap-2 rounded-composer border border-hairline bg-surface p-3 shadow-composer focus-within:border-strong"
          onSubmit={event => { event.preventDefault(); enqueue(); }}>
          <textarea rows={2} aria-label="输入消息" placeholder="输入开发指令或问题…" value={draft}
            className="min-w-0 flex-1 resize-none bg-transparent text-sm outline-none"
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                enqueue();
              }
            }} />
          <button type="submit" aria-label="加入待发队列" disabled={!draft.trim()}
            className="rounded-full bg-primary p-2 text-surface disabled:opacity-40"><ArrowUp className="size-4" /></button>
        </form>
      </footer>
    </main>
  </MemberNotices></TooltipProvider>;
}

const meta = { title: "Features/Member Delivery", component: Preview, parameters: { layout: "fullscreen" },
  render: ({ scene }) => <Preview key={scene} scene={scene} />,
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Conversation: Story = { name: "回传", args: { scene: "回传" } };
export const Mixed: Story = { name: "混排", args: { scene: "混排" } };
export const Queued: Story = { name: "排队", args: { scene: "排队" } };
export const Starting: Story = { name: "启动", args: { scene: "启动" } };
export const Question: Story = { name: "提问", args: { scene: "提问" } };
export const Failed: Story = { name: "失败", args: { scene: "失败" } };
export const Delivered: Story = { name: "已送达", args: { scene: "已送达" } };
