import type { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo, useRef, useState } from "react";
import { projectsContract } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { insightFixtures } from "@/stories/workbench/conversation-insight-fixtures";
import { ConversationInsightPanel, type InsightView } from "./conversation-insight-panel";
import { projectRunReview } from "./run-review-model";
import { TiptapComposer, type ComposerFocusHandle } from "./tiptap-composer";
import { useConversationInsights } from "./use-conversation-insights";
import { WorkspacePicker } from "./workspace-picker";
import type { RecoveryTarget } from "./workspace-recovery";

const workspaces = projectsContract.list["~orpc"].outputSchema!.parse([
  { id: "docs", name: "Workloom", status: "active", workspaceRoot: "/work/loom", repositoryIdentity: "/work/loom/.git" },
  { id: "notes", name: "Notes", status: "active", workspaceRoot: "/work/notes", repositoryIdentity: null },
]);
const targets: RecoveryTarget[] = workspaces.map(project => ({
  id: project.id, project: project.name, branch: project.repositoryIdentity ? "main" : null, path: project.workspaceRoot,
}));

const branches = ["fix/issue-907-composer-inline-recovery", "wl/20270102-96c9bd", "fix/issue-904-composer-instant-start",
  "feat/issue-911-thread-close-jobs", "feat/issue-575-schedule-host", "main", "main", "release", "docs", "review", "dev"];
const checkouts = projectsContract.list["~orpc"].outputSchema!.parse(branches.map((_, index) => ({
  id: String(index), name: "MyAgent", status: "active", workspaceRoot: "/work/checkouts/MyAgent/tree-" + index,
  repositoryIdentity: "/work/MyAgent/.git",
}))).map((project, index) => ({ id: project.id, project: project.name, branch: branches[index]!, path: project.workspaceRoot }));

function Candidate({ longList = false, loading = false, unknown = false, noTargets = false, bindingFailed = false }: { longList?: boolean; loading?: boolean; unknown?: boolean; noTargets?: boolean; bindingFailed?: boolean }) {
  const [draft, setDraft] = useState("继续补充导出说明，先检查相关文件。");
  const [target, setTarget] = useState<RecoveryTarget>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(() => matchMedia("(min-width: 1024px)").matches);
  const data = useMemo(() => insightFixtures("overview", "export-main"), []);
  const composer = useRef<ComposerFocusHandle>(null);
  return <main className="flex h-dvh flex-col bg-surface text-primary">
    <header className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-3">
      <div className="min-w-0">
        <h1 className="text-page-title">{data.snapshot.thread.title}</h1>
        <p className="break-all text-meta text-secondary">{target ? [target.project, target.branch, target.path].filter(Boolean).join(" · ") : "/work/loom-checkouts/export"}</p>
      </div>
      <Button size="xs" aria-expanded={insightsOpen} onClick={() => setInsightsOpen(open => !open)}>对话洞察</Button>
    </header>
    <div className="flex min-h-0 flex-1">
      <div className={(insightsOpen ? "hidden lg:flex " : "flex ") + "min-w-0 flex-1 flex-col"}>
        <section aria-label="对话消息" className="min-h-0 flex-1 overflow-auto px-4 py-6">
          <div className="mx-auto max-w-[760px] space-y-5 text-body">
            {data.records.map((record, i) => <article key={record.attempt.id} className="space-y-3">
              {data.prompts[i] && <p className="ml-auto w-fit rounded-xl bg-subtle px-4 py-2">{data.prompts[i]}</p>}
              {record.messages.map(message => <p key={message.messageId} className="whitespace-pre-wrap break-words">{message.text}</p>)}
            </article>)}
          </div>
        </section>
        <section aria-label="草稿" className="mx-auto w-full max-w-[792px] space-y-2 px-4 pb-4">
          {target ? <output className="block text-meta text-secondary">已切换至 {target.project}；原目录的文件引用需要复查。</output>
            : <Button size="xs" variant="outline" onClick={() => unknown ? setReceipt(true) : setOpen(true)}>
              {unknown ? "核对回执" : "选择工作区"}
            </Button>}
          <WorkspacePicker open={open} onOpenChange={setOpen} targetsLoading={loading}
            targets={noTargets || loading ? [] : longList ? checkouts : targets} pending={false} error={error}
              onConfirm={async next => {
                if (bindingFailed) { setError("目标工作区已不可用，草稿已保留。"); return false; }
                setTarget(next);
                requestAnimationFrame(() => composer.current?.focus());
                return true;
              }} />
          <TiptapComposer editorRef={composer} value={draft} onChange={setDraft} fileState={{ status: "unbound" }}
            primaryAction={<Button variant="ink" disabled>发送</Button>} />
        </section>
      </div>
      {insightsOpen && <div className="flex min-w-0 flex-1 border-l border-hairline lg:w-[390px] lg:flex-none">
        <RecoveryInsights data={data} onClose={() => setInsightsOpen(false)} />
      </div>}
    </div>
    <Dialog open={receipt} onOpenChange={setReceipt} title="原发送请求" description="受理状态尚未确认。"
      closeLabel="返回草稿">
      <p className="text-xs text-secondary">原目标：/work/loom-checkouts/export</p>
      <p className="text-xs">核对请求不会发送，也不会改变工作区。</p>
    </Dialog>
  </main>;
}

function RecoveryInsights({ data, onClose }: { data: ReturnType<typeof insightFixtures>; onClose: () => void }) {
  const { snapshot, read, readRun, providers } = data;
  const [view, setView] = useState<InsightView>({ scope: "thread" });
  const owner = { threadId: snapshot.thread.id, projectId: snapshot.thread.projectId };
  const reader = useConversationInsights(owner, read, String(snapshot.throughSeq), false);
  const records = useMemo(() => projectRunReview(snapshot), [snapshot]);
  const runId = view.scope === "run" ? view.runId : undefined;
  const round = records.rounds.find(item => item.executions.some(execution => execution.run.id === runId));
  const execution = round?.executions.find(item => item.run.id === runId);
  return <ConversationInsightPanel owner={owner} providers={providers} reader={reader} read={read} readRun={readRun}
    view={view} progress={records} overview={records} execution={execution} round={round}
    latestRunId={snapshot.runs.findLast(run => run.status !== "queued")?.id} onViewChange={setView} onReturn={onClose} onRequest={() => false} />;
}

export default { title: "Design Only/Workspace Recovery", component: Candidate, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Candidate>;
type Story = StoryObj<typeof Candidate>;
export const MissingWorktree: Story = {};
export const UnconfirmedSend: Story = { args: { unknown: true } };
export const NoWorkspace: Story = { args: { noTargets: true } };
export const BindingFailed: Story = { args: { bindingFailed: true } };
export const LongList: Story = { args: { longList: true } };
export const Loading: Story = { args: { loading: true } };
