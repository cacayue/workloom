import type { Meta, StoryObj } from "@storybook/react-vite";
import { memberDetailResponseSchema, diffPatchResponseSchema, threadsContract, runDetailsPageSchema, runDiffSummarySchema } from "@workloom/contracts";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { STORY_AGENTS } from "@/stories/workbench/delegation-story-fixtures";
import { approval, binding, row } from "@/stories/workbench/story-data";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { ApprovalPreview, RuntimeRequestDock, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { InspectionReview, type ReviewProps } from "./inspection-review";
import { inspectionFixture, previousContext, type Scene } from "@/features/thread/run-inspection-fixtures";

const snapshot = threadsContract.snapshot["~orpc"].outputSchema!;

function sample(en: boolean, scene: Scene, reply: string) {
  const fixture = inspectionFixture(scene);
  const inspection: ReviewProps["inspection"] = {
    target: fixture.target,
    async read(query) {
      const page = await fixture.read(query);
      if (page === "unavailable" || page.mode !== "replace" || scene !== "members") return page;
      return runDetailsPageSchema.parse({ ...page, entries: [...page.entries,
        { key: "delegation:task-F", fact: { id: "task-F", parent_thread_id: "parent", parent_run_id: "run-A",
          child_thread_id: "member-C", bound_run_id: "run-F", bound_attempt_id: "attempt-F", status: "completed",
          history_version: 1, read_count: 0, consume_count: 0, disposition: null } }] });
    },
  };
  const files = ["summary.md", "release.md"].map(path => ({ path, status: "modified", additions: 1, deletions: 1 }));
  const patches = files.map(({ path }, index) => diffPatchResponseSchema.parse({ path,
    patch: `--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-Draft\n+${index ? "Local only" : "Reviewed"}` }));
  const state = snapshot.parse({
    thread: { ...row, id: "parent" }, throughSeq: 37, bindings: [binding], runs: [], attempts: [],
    pendingRequests: [{ ...approval,
      prompt: en ? "Allow reading the release log?" : "允许读取发布日志吗？" }], history: [{ binding, status: "available", value: {
      threadId: "parent", providerThreadId: binding.providerThreadId, capturedAt: row.updatedAt, title: null,
      latestTurn: null, messages: [{ messageId: "answer-A", role: "assistant", providerTurnId: "turn-A", text: reply }], pendingRequests: [],
      toolCalls: files.map(({ path }) => ({ toolCallId: path, providerTurnId: "turn-A",
        name: "apply_patch", target: path, status: "completed" })),
    } }],
  });
  const history = state.history?.[0];
  if (history?.status !== "available" || !state.pendingRequests[0] || !history.value.messages[0]) throw new Error("Missing review history");
  const tools = history.value.toolCalls;
  const request = state.pendingRequests[0];
  const createdAt = "2026-12-22T02:24:01.000Z";
  const finishedAt = "2026-12-22T02:24:03.700Z";
  const members = ["B", "C"].map(member => {
    const ids = member === "C" ? ["C", "F"] : ["B"];
    const latest = ids.at(-1);
    const common = { requestedTarget: STORY_AGENTS[0]!.selection, actualTarget: null, runtimeMode: "read-only" };
    const titles: Record<string, string> = {
      B: en ? "Reviewed the file list" : "核对了文件清单",
      C: en ? "Original · Keep the local release draft" : "原委派 · 保留本地发布原稿",
      F: en ? "Follow-up · Shorten the title" : "后续追问 · 缩短标题",
    };
    return memberDetailResponseSchema.parse({
      readable: true,
      member: { ...common, childThreadId: "member-" + member, parentThreadId: "parent", displayName: member,
        latestHandle: member, latestDelegationId: "task-" + latest, latestStatus: "completed",
        reuse: { canFollowUp: true }, taskCount: ids.length, latestTaskAt: finishedAt,
        tasks: ids.map(id => ({ ...common, delegationId: "task-" + id, title: titles[id], handle: member,
          parentRunId: "run-A", followUpInputId: id === "F" ? "input-F" : null, boundRunId: "run-" + id,
          boundAttemptId: "attempt-" + id, status: "completed", resultReady: true, consumptionState: null,
          createdAt, updatedAt: finishedAt, settledAt: finishedAt })) },
      runs: ids.map(id => ({ runId: "run-" + id, inputId: "input-" + id, status: "succeeded",
        createdAt, finishedAt, attempts: [{ id: "attempt-" + id,
          instanceId: binding.instanceId, dispatch: { kind: "possiblyDelivered", loss: null },
          native: { kind: "terminal", turnId: "turn-" + id, startedAt: createdAt,
            endedAt: finishedAt, observedAt: finishedAt, outcome: "completed" } }] })),
    });
  });
  return { inspection, threadId: state.thread.id, reply: history.value.messages[0].text, files, patches, tools, request, pending: [], members, previousContext };
}

function Conversation({ presentation = "fixed", mode = "checkpoint", scene = "members" }: {
  presentation?: ReviewProps["presentation"]; mode?: "checkpoint" | "tool-report" | "discussion"; scene?: Scene;
}) {
  const { i18n } = useTranslation("workbench");
  const en = i18n.language === "en";
  const reply = mode === "discussion"
    ? (en ? "Who will read these notes? I’d lead with the changes they will notice." : "这份说明是给谁看的？如果是给第一次使用的人，我建议先写他们会看到的变化。")
    : (en ? [
    "I separated the changes into three commits so you can review each independently.",
    "The first collects the documentation edits. The second updates the examples, and the last keeps the release notes separate.",
    "B checked the file list. C kept the original release draft and later proposed a shorter title.",
    "The release notes still need a decision on the audience. The internal version includes working notes that do not belong in a public release.",
    "I kept the command examples together with their expected output so a reader can compare them without switching pages.",
    "The draft keeps the old heading in the changelog. That makes it possible to find the original discussion by its title, even if the public heading changes.",
    "One example still uses a local path. Before publication, replace it with a relative path so the same steps work on another computer.",
    "The summary is useful for a quick read, but the release notes are the place to check the exact wording. They are different files and can be reviewed independently.",
    "For review, start with the original draft before considering the follow-up title.",
    "**Created 3 local commits touching 73 files. Not pushed.**",
  ] : [
    "我按用途拆成三笔提交，方便你分开审阅，也方便以后单独撤回其中一组。",
    "第一笔整理文档，把散在各处的操作说明放回对应章节。第二笔更新示例，最后一笔单独保留发布说明。",
    "B 核对了文件清单。C 先保留发布原稿，后来又按追问给出一个短标题。两份内容都在，审阅时可以分别打开。",
    "发布说明还需要你确认读者。内部版保留了排查过程，对外版只需要写清楚用户会看到的变化和升级步骤。",
    "示例里的命令和预期输出放在了一起。读者可以直接对照结果，不用来回翻页找解释。",
    "原稿里的旧标题仍然保留在变更记录中。即使发布时改了标题，也可以沿着原来的名字找到当时讨论的上下文。",
    "还有一处示例用了本机路径。对外发布之前需要把它换成相对路径，否则读者换一台电脑就无法直接复用。",
    "摘要和发布说明各自保留了一份。前者适合快速了解改动，后者用来逐句核对措辞。你可以分别打开两个文件，也可以一次查看本轮全部差异。",
    "建议先读 C 的原稿，再决定是否采用后来的短标题。核对提交范围时，请以每笔提交的实际记录为准。",
    "**完成 3 笔本地提交，涉及 73 个文件，尚未推送。**",
  ]).join("\n\n");
  const { files, ...data } = useMemo(() => sample(en, scene, reply), [en, scene, reply]);
  if (mode === "discussion") return <InspectionReview presentation={presentation} inspection={data.inspection}
    patches={[]} tools={[]} pending={[]} members={[]} previousContext={previousContext} threadId={data.threadId} reply={data.reply} />;
  const summary = runDiffSummarySchema.parse({ source: mode, runId: data.inspection.target.id, files,
    total: { fileCount: files.length, additions: 2, deletions: 2, truncated: false } });
  return <InspectionReview {...data} presentation={presentation} summary={summary} />;
}

const meta = { title: "Design-Only/InspectionReview", component: Conversation, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Conversation>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Fixed: Story = {};
export const Inspector: Story = { args: { presentation: "inspector" } };
export const Discussion: Story = { args: { mode: "discussion" } };
export const ToolReport: Story = { args: { mode: "tool-report" } };
export const InspectorTool: Story = { args: { mode: "tool-report", presentation: "inspector" } };
export const Loading: Story = { args: { scene: "loading" } };
export const Empty: Story = { args: { scene: "empty" } };
export const Retry: Story = { args: { scene: "offline" } };

function ApprovalLifecycle() {
  const [step, setStep] = useState(0);
  const [response, setResponse] = useState("");
  const original = { ...approval, id: "X", prompt: "X · 读取发布日志？" };
  const current = [original, { ...original, id: "Y", prompt: "Y · 读取摘要？" },
    { ...original, attemptId: "attempt-3", prompt: "X · 新尝试读取摘要？" }][step];
  const pending = snapshot.parse({ thread: row, throughSeq: step + 1, bindings: [binding], runs: [],
    attempts: [], pendingRequests: current ? [current] : [], history: null }).pendingRequests;
  return <section className="space-y-3 p-4">
    <p>隔离样例 · 提交模拟返回请求不可用</p>
    {["原请求", "换为 Y", "同号新尝试", "移除"].map((label, index) =>
      <Button key={label} onClick={() => { setStep(index); setResponse(""); }}>{label}</Button>)}
    <ApprovalPreview request={original} pending={pending} />
    <RuntimeRequestDock>{pending.map(request =>
      <RuntimeRequestView key={JSON.stringify([row.id, request.attemptId, request.id])} request={request}
        onRespond={async body => {
          setResponse(JSON.stringify([row.id, body.attemptId, request.id]));
          throw new ApiClientError({ code: "Runtime:RequestExpired", message: "Request expired" }, 409);
        }} />)}</RuntimeRequestDock>
    <output>{response}</output>
  </section>;
}
export const Requests: Story = { render: () => <ApprovalLifecycle /> };
