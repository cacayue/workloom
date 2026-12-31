import type { LivePlan } from "@workloom/contracts";
import type { Meta } from "@storybook/react-vite";
import { useState } from "react";
import { ProcessTrace } from "@/features/thread/latest-process";
import { ProcessSummary } from "@/features/thread/process-summary";

export default { title: "Design Only/ProcessSummary" } satisfies Meta;

export function Transition() {
  const [state, setState] = useState<"running" | "succeeded" | "approval" | "failed">("running");
  const [expanded, setExpanded] = useState(false);
  const plan: LivePlan = ["核对工作项和组件", "重算差量并追查旧实现和耦合", "核对合并门禁", "确认远端结果"].map((step, index) => ({
    step, status: state === "succeeded" || index === 0 ? "completed" : index === 1 ? "inProgress" : "pending",
  }));
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-5 text-primary">
      <div className="ml-auto w-fit rounded-xl bg-hover px-3 py-2">完成合并</div>
      <ProcessTrace compact entries={[]}
        summary={<ProcessSummary state={state === "approval" ? "phaseWaitingApproval" : state} elapsed="5:09" />}
        runStatus={state === "approval" ? "running" : state} approvalPending={state === "approval"}
        expanded={expanded} onExpandedChange={setExpanded} focusStepRequest={null} onFocusStep={() => undefined}
        detailPlan={plan} />
      <p>6 项检查、434 项测试全部通过。</p>
      <p className="min-h-12">{state === "succeeded" ? "PR #834 已合并至 milestone/m1.11。" :
        state === "failed" ? "合并失败，远端状态未确认。" : state === "approval" ? "请确认是否允许合并。" : null}</p>
      <nav className="flex flex-wrap gap-3 border-t border-hairline pt-4 text-sm text-secondary">
        {(["running", "approval", "failed", "succeeded"] as const).map((value, i) => (
          <button key={value} type="button" aria-pressed={state === value} onClick={() => setState(value)}
            className="rounded-md px-3 py-1 hover:bg-hover aria-pressed:bg-hover">
            {["运行", "等待审批", "失败", "完成"][i]}
          </button>
        ))}
      </nav>
    </main>
  );
}
