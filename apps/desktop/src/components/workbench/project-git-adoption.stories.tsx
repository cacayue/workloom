import { projectsContract } from "@workloom/contracts";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TiptapComposer, type ComposerFocusHandle } from "@/features/thread/tiptap-composer";
import { ProjectRecoveryNotice } from "@/features/thread/project-recovery-notice";
import { ProjectManagementRows } from "./project-git-adoption";

const [project] = projectsContract.list["~orpc"].outputSchema!.parse([
  { id: "car", name: "Car", workspaceRoot: "/work/Projects/Game/Car", repositoryIdentity: null, status: "active" },
]);
type State = "confirm" | "waiting" | "ready" | "changed" | "refresh";
function Review({ settings = false, initial = "confirm" }: { settings?: boolean; initial?: State }) {
  const [state, setState] = useState(initial);
  const [pinned, pin] = useState(false);
  const [draft, edit] = useState("继续优化关卡生成逻辑，保留难度检查。");
  const editor = useRef<ComposerFocusHandle>(null);
  const busy = state === "confirm" || state === "waiting";
  const messages = {
    confirm: { title: "Car 已启用 Git，继续使用此目录？", detail: "任务仍在运行。确认后，项目空闲时生效。", action: "确认使用", run: () => setState("waiting") },
    waiting: { title: "等待 Car 空闲", detail: "已确认。任务结束后会重新核对目录。", action: "撤销确认", pending: true, run: () => setState("confirm") },
    changed: { title: "等待期间目录已变化", detail: "上次确认已失效，请重新核对项目位置。", action: "核对目录", run: () => setState("confirm") },
    refresh: { title: "目录已保存，分支刷新失败", detail: "无需再次确认目录。", action: "重新读取", run: () => setState("ready") },
    ready: undefined,
  };
  const message = messages[state];
  return <main className="min-h-dvh bg-surface px-4 py-8 text-primary">
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-page-title">{settings ? "Car" : "优化关卡生成逻辑"}</h1>
      {settings ? <ProjectManagementRows name={project.name} path={project.workspaceRoot} pinned={pinned} onPin={pin}
        rename={<Button size="sm">重命名</Button>} directory={<Button size="sm" variant="outline">更改…</Button>}
        recovery={message} worktrees={<div className="flex justify-between text-ui">工作树 <span>0</span></div>}
        archive={<><span className="text-meta text-secondary">{busy ? "任务结束后可归档" : "归档后可恢复"}</span><Button size="sm" variant="danger" disabled={busy}>归档项目</Button></>} />
        : <>
          {message && <ProjectRecoveryNotice message={message} path={state === "waiting" ? undefined : project.workspaceRoot} />}
          <TiptapComposer editorRef={editor} value={draft} onChange={edit} fileState={{ status: "unbound" }}
            primaryAction={<Button variant="ink" disabled={!!message}>发送</Button>} />
        </>}
      {state === "waiting" && <footer className="flex flex-wrap items-center gap-2 border-t border-hairline pt-4 text-meta text-secondary">
        模拟事件
        <Button onClick={() => setState("ready")}>任务结束</Button>
        <Button onClick={() => setState("changed")}>目录被替换</Button>
      </footer>}
    </div>
  </main>;
}

export default { title: "Features/Project Git Adoption", component: Review, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Review>;
type Story = StoryObj<typeof Review>;
export const Conversation: Story = {};
export const Settings: Story = { args: { settings: true } };
export const Saved: Story = { args: { initial: "refresh" } };
