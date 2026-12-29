import type { Meta, StoryObj } from "@storybook/react-vite";
import { delegationSummarySchema, delegationResultViewSchema, threadsContract, RUNTIME_ERROR_CODES } from "@workloom/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StoryDelegationParent } from "@/stories/workbench/story-delegation-parent";
import { parentMessage, STORY_AGENTS } from "@/stories/workbench/delegation-story-fixtures";
import { delegationMemberSummarySchema, projectsContract } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { approval, row, provider } from "@/stories/workbench/story-data";
import { delegationScenario } from "@/stories/workbench/delegation-story-fixtures";
import { MemberDecisions, type DecisionProps } from "./member-decisions";

const [project] = projectsContract.list["~orpc"].outputSchema!.parse([{
  id: row.projectId, name: "Release notes", workspaceRoot: "/workspace/docs", status: "active", repositoryIdentity: null,
}]);

type Scene = "history" | "ready" | "error" | "loading" | "revoked" | "race" | "read" | "long" | "slow" | "mixed";
function Example({ count = 6, scene = "ready" }: { count?: number; scene?: Scene }) {
  const history = scene === "history";
  const en = useTranslation().i18n.language.startsWith("en");
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
  const [hidden, withdraw] = useState<string>();
  const [messages] = useState(() => history ? [
    parentMessage("user", "请独立验收输入框修复，核对合入版本。"),
    parentMessage("assistant", "20 组输入全部通过，空白换行不再触发命令。当前安装版尚未更新。"),
  ] : [
    parentMessage("user", en ? "Check both openings before publishing the release notes." : "请核对两份发布说明的开篇，先不要发布。"),
    parentMessage("assistant", (en ? [
      "The first draft opens with the changes readers will see. The second starts with a migration example.",
      "I would keep the first opening and put the example immediately after it. That gives returning readers a quick summary without losing the details new readers need.",
      "The release notes and the internal summary have different audiences. The public draft should not include local paths or the internal checklist.",
      "Before publishing, check which version the editor used. Reviewing a draft does not authorize the file changes.",
    ] : [
      "第一份从读者能感受到的变化写起，第二份先给迁移示例。两份用的是同一段原稿，开篇的取舍不同。",
      "我建议保留第一份的开头，把第二份的示例移到下一段。老用户能先判断这次更新和自己有没有关系，新用户也能顺着示例继续操作。",
      "发布说明和内部摘要面向不同读者。公开稿里只保留相对路径，内部清单里的目录名和复核备注不应照搬。",
      "核对示例时，先从一个空目录开始，再打开已有项目。前者验证首次使用，后者关注原有配置能否保留。",
      "第二次打开项目后，检查原先保存的设置。如果显示默认值，请先把复现步骤留在摘要里，不要直接覆盖原稿。",
      "公开稿的例子要能独立使用。读者从邮件里看到一段节选时，也应该知道这条操作适用于已有项目还是新项目。",
      "第一次运行只需验证能否正常打开，第二次再检查保存的内容。两次的结果请分别记录，避免把首次加载成功当成迁移成功。",
      "请把需要人工判断的地方放在示例旁边。比如保留已有文件时，应先看清本轮会影响哪些文件，再决定是否覆盖。",
      "内部摘要则要保留原始操作的上下文。有人接手时，可以从摘要返回这段说明，核对判断依据。",
      "最后核对编辑使用的是哪份版本。审阅开篇不代表同意写入文件，也不代表已经验收。"
    ]).join("\n\n")),
  ]);
  const [process] = useState(() => parentMessage("assistant", en ? "The editor returned the revised opening." : "编辑成员补充了开篇校对记录。"));
  const [base] = useState(() => delegationScenario("default").tasks);
  const [blocked] = useState(() => delegationScenario("decisions").tasks[1]!);
  const [state, change] = useState<DecisionProps["state"]>(scene === "loading" || scene === "error" || scene === "revoked" ? scene : "ready");
  const [readMode, chooseRead] = useState("current");
  const [event, update] = useState(0);
  const [inserted, insert] = useState(false);
  const [reverse, reorder] = useState(false);
  const [receipt, record] = useState("");
  const [done, finish] = useState<string[]>([]);
  const names = en ? ["Review", "Editing", "Documentation", "Accessibility", "Build", "Localization"] :
    ["审阅成员", "编辑成员", "文档成员", "无障碍核查", "构建核查", "本地化核查"];
  const input = { ...approval, id: "X", allowedDecisions: ["accept", "decline"] };
  const key = (id: string, attempt: string, request: string) => JSON.stringify([id, attempt, request]);
  const parent = threadsContract.snapshot["~orpc"].outputSchema!.parse({
    thread: { ...row, id: "export" }, throughSeq: event, bindings: [], runs: [], attempts: [], history: null,
    pendingRequests: !history && count && !done.includes(key("export","parent","X")) ? [{ ...input, attemptId: "parent",
      prompt: en ? "Read the internal release checklist?" : "允许读取内部发布清单吗？" }] : [],
  });
  const tasks = Array.from({ length: count }, (_,i) => {
    const waiting = !history && i === 0 || (["race","slow","mixed"].includes(scene) && i === 1);
    const result = history || !waiting && (i === 1 || i === 2);
    const task = waiting ? blocked : base[history ? 0 : result ? i - 1 : 2]!;
    const thread = history ? "child-review" : "child-" + i;
    const attempt = "attempt-" + i + ((i === 0 || scene === "mixed" && i === 1) && event >= 2 ? "-new" : "");
    const request = i === 0 && event === 3 ? "Y" : "X";
    const prompt = i ? en ? "Read the glossary?" : "允许读取术语表吗？" : event === 3 ? en ? "Write docs/guide.md instead?" : "改为写入 docs/guide.md 吗？" : event >= 2
      ? en ? "Write the new index in docs/?" : "允许在 docs/ 写入新版索引吗？"
      : en ? "Write two files in /workspace/docs?\nrelease.md and summary.md will be replaced." : "请求写入 2 个文件 · /workspace/docs\n将覆盖 release.md 和 summary.md。";
    const pendingRequests = waiting && !(i === 0 && event === 1) && !done.includes(key(thread,attempt,request))
      ? [{ ...input, prompt, attemptId: attempt, id: request }] : [];
    if (inserted && !i) pendingRequests.unshift({ ...input, id: "insert", attemptId: attempt,
      prompt: en ? "Read the appendix?" : "允许读取附录吗？" });
    return delegationSummarySchema.parse({ ...task, id: "task-" + i, childThreadId: thread, handle: "member-" + i,
      title: history ? "独立验真 #603" : scene === "long" && !i ? (en ? "International release notes and accessibility review " : "国际化发布说明与无障碍核查").repeat(5) : names[i] ?? (en ? "Reviewer " : "核查成员 ") + (i+1),
      taskSummary: history ? ["检查空白换行是否触发命令", "复验修复后的 20 组输入", "核对合入版本与验收版本"][i] : en ? "Check the public release notes against the internal draft." : "核对公开发布说明与内部原稿的差异。",
      createdAt: new Date(Date.parse(base[0]!.createdAt) + i).toISOString(),
      boundRunId: "run-" + i, boundAttemptId: attempt, runtimeMode: waiting ? "approval-required" : "read-only",
      status: i === 11 ? "cancelled" : waiting && !pendingRequests.length ? "running" : task.status,
      blockedReason: pendingRequests.length ? "awaiting_request" : null, pendingRequests: scene === "mixed" && i === 1 ?
        [{ ...input, id: "question", attemptId: attempt, kind: "user_input", questions: [{ id: "intro", prompt: event >= 2 ? en ? "Who is the appendix for?" : "附录面向哪些读者？" : en ? "Who is the opening for?" : "开篇面向哪些读者？" }] }] : pendingRequests,
      ...(history ? {} : result && { resultDisposition: {
        disposition: i === 1 ? "adopted" : "pending_review",
        note: i === 1 ? en ? "Release notes · opening" : "发布说明 · 开篇" : en ? "Alternative opening" : "备选开篇",
        recordedAt: task.updatedAt } }) });
  });
  if (count === 12) tasks.push(delegationSummarySchema.parse({ ...base[2], childThreadId: "child-2", boundRunId: "run-2", id: "follow", followUpInputId: "follow-input",
    title: en ? "Documentation · follow-up" : "文档成员 · 追问", createdAt: base[2]!.updatedAt,
    resultReady: false, status: "running", consumptionState: null, settledAt: null }));
  const results = Object.fromEntries(tasks.filter(task => task.resultReady).map(task => [task.id, delegationResultViewSchema.parse({
    delegationId: task.id, handle: task.handle, status: task.status, resultReady: true, refs: [],
    ...(history && task.id === "task-2" && { deliverables: [{
      kind: "file", ref: "composer-inline-triggers.md", source: "checkpoint", status: "added",
      delegationId: task.id, childThreadId: task.childThreadId, boundRunId: task.boundRunId, boundAttemptId: task.boundAttemptId,
    }] }),
    body: history ? task.id === "task-0" ? "首次检查发现空白换行会触发命令。" :
      task.id === "task-1" ? "修复后 20 组输入全部通过。" : "合入版本与验收版本一致。" :
      task.id === "task-1" ? en ? "Start with the changes readers can see.\n\n  git status\n  git diff" : "先介绍读者可以直接看到的变化。\n\n  git status\n  git diff" :
      en ? "Start with a short migration example.\n\nKeep the previous settings." : "先给出一个简短的迁移示例。\n\n保留原有设置。" })]));
  const visible = tasks.filter(task => task.childThreadId !== hidden);
  const members = [...new Set(visible.map(task => task.childThreadId))].map(thread => {
    const group = visible.filter(task => task.childThreadId === thread);
    const last = group.at(-1)!;
    return delegationMemberSummarySchema.parse({ ...last, displayName: group[0]!.title, latestHandle: last.handle,
      latestDelegationId: last.id, latestStatus: last.status, taskCount: group.length, latestTaskAt: last.createdAt,
      reuse: { canFollowUp: true },
      tasks: group.map(task => ({ ...task, delegationId: task.id, followUpInputId: task.followUpInputId ?? null })) });
  });
  const conversations = Object.fromEntries(visible.map(task => [task.childThreadId, { status: "ready" as const, live: null,
    snapshot: threadsContract.snapshot["~orpc"].outputSchema!.parse({ thread: { ...row, id: task.childThreadId,
      parentThreadId: parent.thread.id, title: task.title }, throughSeq: 1, bindings: [], runs: [], attempts: [],
      pendingRequests: task.pendingRequests ?? [], history: null }) }]));
  return <QueryClientProvider client={client}><TooltipProvider><div className="flex h-dvh flex-col bg-canvas text-primary">
    {["race","slow","mixed"].includes(scene) && state === "ready" && <div className="flex flex-wrap items-center gap-1 border-b border-hairline p-1 text-xs">
      {(en ? ["Reorder", "Expire", "New attempt", "Replace Y"] : ["换位", "甲失效", "同号新尝试", "换为 Y"]).map((label,i) =>
        <Button size="sm" key={label} onClick={() => i ? update(i) : reorder(value => !value)}>{label}</Button>)}
      <Button size="sm" onClick={() => insert(!inserted)}>{inserted ? en ? "Remove" : "移除" : en ? "Insert" : "插入"}</Button>
      <Button size="sm" onClick={() => change("revoked")}>{en ? "Revoke" : "撤权"}</Button>
      <Button size="sm" onClick={() => { withdraw("child-0"); record(""); }}>{en ? "Remove reviewer" : "撤回甲"}</Button>
      <Button size="sm" onClick={() => change("error")}>{en ? "Offline" : "断线"}</Button>
      {hidden && <Button size="sm" onClick={() => withdraw(undefined)}>{en ? "Restore access" : "恢复访问"}</Button>}
      {scene === "mixed" && <select className="bg-canvas" aria-label={en ? "Read scenario" : "核对情景"} value={readMode} onChange={event => chooseRead(event.target.value)}>
        <option value="current">{en ? "Still pending" : "仍待办理"}</option>
        <option value="error">{en ? "Read failed" : "读取失败"}</option>
        <option value="denied">{en ? "Access denied" : "拒绝读取"}</option>
        <option value="gone">{en ? "No longer pending" : "不再待办"}</option>
        <option value="slow">{en ? "Delayed read" : "延迟读取"}</option>
      </select>}
      <output className="max-w-full truncate" title={hidden ? "" : receipt}>{hidden ? "" : receipt}</output>
    </div>}
    <div className="min-h-0 flex-1"><MemberDecisions state={state} parentId={parent.thread.id} parentRequests={parent.pendingRequests}
      onDenied={thread => {
        if (thread === parent.thread.id) change("revoked");
        else withdraw(thread);
        record("");
      }}
      readCurrent={async thread => {
        if (readMode === "denied") throw new ApiClientError({ code: "Runtime:PolicyNotAllowed", message: "Denied" }, 403);
        const source = thread === parent.thread.id ? parent : conversations[thread]?.snapshot;
        if (!source || readMode === "error") throw new Error("Unavailable");
        if (readMode === "slow") await new Promise(resolve => window.setTimeout(resolve, 1600));
        return threadsContract.snapshot["~orpc"].outputSchema!.parse({ ...source,
          pendingRequests: readMode === "gone" ? [] : source.pendingRequests });
      }}
      showHeader members={members} conversations={conversations} providers={[provider]} project={project}
      renderParent={(dock,inspect) => <StoryDelegationParent project={project} providers={[provider]}
        model={{ instanceId: provider.instanceId, model: provider.models[0]!.slug, options: [] }} tasks={visible} events={inserted ? [...messages,process] : messages}
        results={results} cancellingIds={new Set()} requests={[]} agents={STORY_AGENTS} fileState={{ status: "unbound" }}
        dock={dock} onInspect={inspect} onCancel={scene === "read" ? undefined : () => {}} />}
      tasks={reverse ? [...visible].reverse() : visible} results={results} retry={() => change("ready")}
      title={history ? "输入框修复验收" : en ? "Release notes" : "核对发布说明"} {...(scene !== "read" && { respond: async (thread,id,body) => {
        const target = key(thread,body.attemptId,id);
        record(previous => previous + target + (body.kind === "approval" ? body.decision : ""));
        if (scene === "slow") await new Promise(resolve => window.setTimeout(resolve, 2400));
        if (scene === "mixed") throw new Error("Unconfirmed");
        if (scene === "race") throw new ApiClientError({ code: thread === "export" ? RUNTIME_ERROR_CODES.RequestNotFound : RUNTIME_ERROR_CODES.RequestExpired, message: "Expired" },409);
        if (scene !== "slow") finish(previous => [...previous,target]);
        return threadsContract.respondRequest["~orpc"].outputSchema!.parse({ status: "resolved" });
      } })} /></div>
  </div></TooltipProvider></QueryClientProvider>;
}
const meta = { title: "Design-Only/MemberDecisions", component: Example, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Six: Story = {};
export const One: Story = { args: { count: 1 } };
export const Twelve: Story = { args: { count: 12 } };
export const Race: Story = { args: { scene: "race" } };
export const RaceOne: Story = { args: { scene: "race", count: 1 } };
export const RaceTwelve: Story = { args: { scene: "race", count: 12 } };
export const ReadOnly: Story = { args: { scene: "read" } };
export const Long: Story = { args: { scene: "long" } };
export const Empty: Story = { args: { count: 0 } };
export const Loading: Story = { args: { scene: "loading" } };
export const Failure: Story = { args: { scene: "error" } };
export const Revoked: Story = { args: { scene: "revoked" } };

export const Slow: Story = { args: { scene: "slow" } };
export const Mixed: Story = { args: { scene: "mixed" } };

export const History: Story = { args: { scene: "history", count: 3 } };
