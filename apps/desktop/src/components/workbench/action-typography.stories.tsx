import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "@base-ui/react/input";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { SettingsRow } from "@/components/ui/settings-layout";
import { RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { RunRow } from "@/features/thread/turn-run-details";
import { approval, at, project, row, slot } from "@/stories/workbench/story-data";
import { DraftCard, SidebarTime } from "./sidebar-items";
import "./action-typography.story.css";

const draft = {
  id: "claim", binding: row, reservedThreadId: row.id, isolateInWorktree: false, isolateBaseBranch: null,
  phase: "editing", prompt: row.title,
  pending: { commandId: "launch-refund", threadId: row.id, binding: { projectId: project.id, worktreeId: slot.id }, prompt: row.title },
} as const;
const failed = {
  id: "run-2", inputId: "input-2", threadId: row.id, status: "failed", createdAt: at, startedAt: at,
  finishedAt: "2026-11-30T08:00:08Z", error: { code: "Provider:Unavailable", message: "读取结算凭证时连接中断。请检查网络后重试。" },
} as const;
const initialPath = "workspace/worktrees";
const modes = ["前后对照", "当前", "候选"] as const;

function Comparison() {
  const [mode, setMode] = useState<typeof modes[number]>("前后对照");
  const [path, setPath] = useState(initialPath);
  const [offline, setOffline] = useState(false);
  const [decision, setDecision] = useState("");
  const [opened, setOpened] = useState(false);
  const [discarded, setDiscarded] = useState(false);
  const [time] = useState(() => new Date(Date.now() - 480000).toISOString());
  const prefix = useId();
  const error = path.trim() && !path.trim().startsWith("/");
  return <main className="min-h-screen bg-canvas px-4 pb-10 text-primary">
    <header className="sticky top-0 z-10 mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 bg-canvas py-4">
      <fieldset aria-label="对照方式" className="flex gap-1">
        {modes.map(label => <Button key={label} aria-pressed={mode === label} variant={mode === label ? "secondary" : "ghost"} onClick={() => setMode(label)}>{label}</Button>)}
      </fieldset>
      <div className="flex gap-2">
        <Button variant="outline" aria-pressed={offline} onClick={() => { setOffline(!offline); setDecision(""); }}>{offline ? "恢复在线" : "模拟离线"}</Button>
        <Button onClick={() => { setPath(initialPath); setDecision(""); setOpened(false); setDiscarded(false); setOffline(false); }}>重置样例</Button>
      </div>
    </header>
    <div className={`mx-auto grid max-w-[1280px] gap-x-10 gap-y-7 ${mode === "前后对照" ? "min-[960px]:grid-cols-2" : ""}`}>
      {(["当前", "候选"] as const).map(label => {
        if (mode !== "前后对照" && mode !== label) return null;
        const id = prefix + label;
        return <section key={label} aria-label={label} className="mx-auto grid w-full min-w-0 max-w-[760px] content-start items-start gap-y-7 min-[960px]:row-span-5 min-[960px]:grid-rows-subgrid" data-action-sample={label}>
          <h1 className="text-heading">{label}</h1>
          <section className="settings-center min-w-0 space-y-2">
            <h2 className="text-section">工作区设置</h2>
            <SettingsRow title="工作树根目录" titleFor={id} description="留空使用 ~/.workloom/worktrees。" control={
              <div className="w-full min-w-0 space-y-1">
                <Input id={id} value={path} onValueChange={setPath} aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined}
                  className="h-8 w-full rounded-md border border-hairline bg-canvas px-2.5 font-mono-code text-xs text-primary" />
                {error && <p id={id + "-error"} role="alert" className="text-action-notice text-danger">请输入绝对路径，例如 /workspace/worktrees。</p>}
              </div>} />
          </section>
          <section className="space-y-2" data-failed-run="">
            <h2 className="text-section">运行记录</h2>
            <RunRow live={null} run={failed} attempts={[]} stopping={false} hasAnswer={false} />
          </section>
          <section className="space-y-2">
            <h2 className="text-section">权限审批</h2>
            {decision ? <output className="text-ui">本地预览：{decision}</output> :
              <RuntimeRequestView request={approval} source="结算复核" sourceKind="member" offline={offline}
                onRespond={async body => {
                  if (body.kind === "approval") setDecision(body.decision === "accept" ? "允许一次" : body.decision === "acceptForSession" ? "本次会话允许" : "拒绝");
                }} />}
          </section>
          <section className="w-full max-w-[304px] space-y-2">
            <div className="flex items-center justify-between"><h2 className="text-section">未发送草稿</h2><SidebarTime value={time} /></div>
            {discarded ? <output className="text-ui text-secondary">暂无未发送草稿</output> : <DraftCard draft={draft} title={row.title} project={project.name} projectId={project.id} active={opened}
              onOpen={() => setOpened(!opened)} onDiscard={() => { setDiscarded(true); setOpened(false); }} />}
            {opened && <p className="text-ui text-secondary">{draft.prompt}</p>}
          </section>
        </section>;
      })}
    </div>
  </main>;
}

export default { title: "Design-Only/Action Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const Compare: StoryObj<typeof Comparison> = { name: "错误、审批与待处理状态" };
