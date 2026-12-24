import { StreamReview, type Phase, type ReviewScope } from "./stream-review";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import {
  threadsContract,
  type ThreadToolCall,
  runDiffSummarySchema,
  diffPatchResponseSchema,
} from "@workloom/contracts";
import {
  at,
  row,
  binding,
  historyAttempts,
} from "@/stories/workbench/story-data";
import { DiffFileBody } from "@/features/inspector/diff-file-body";
import { ServerConversation } from "@/features/thread/conversation-stream";

export default {
  title: "Workbench/Stream Review",
  parameters: { layout: "fullscreen" },
};
const prompt = "整理本期计划，补齐索引和审阅说明。";
const first = "我先核对了四份计划。索引里缺少验收入口，我会把它补到对应章节。";
const last = "已补齐四份文档的交叉引用，可以从索引直接进入联合验收。";
const files = [
  "docs/PLAN.md",
  "docs/01-stream.md",
  "docs/02-diff.md",
  "docs/03-acceptance.md",
].map((path, i) => ({ path, status: "added", additions: [32, 10, 10, 10][i] }));
const summary = runDiffSummarySchema.parse({
  source: "checkpoint",
  runId: "run-2",
  files,
  total: { fileCount: 4, additions: 62, deletions: 0, truncated: false },
});
const patches = summary.files.map((file) =>
  diffPatchResponseSchema.parse({
    path: file.path,
    patch: [
      "@@ -0,0 +1," + file.additions + " @@",
      "+# " + file.path,
      "+",
      ...Array.from(
        { length: file.additions! - 2 },
        (_, i) =>
          "+即使执行过程仍在继续，也应保留已经阅读的文字和原始位置。第 " +
          (i + 1) +
          " 项：" +
          [
            "审阅文档时可随时返回原对话，继续编辑尚未发送的内容。",
            "打开本轮变更后，文件定位不改变审阅范围。",
            "失败时直接定位原始调用，查看输出。",
          ][i % 3],
      ),
    ].join("\n"),
  }),
);
const calls: ThreadToolCall[] = [
  "read",
  "read",
  "read",
  "bash",
  "bash",
  "read",
  "read",
  "write",
  "write",
  "edit",
  "edit",
].map((name, i): ThreadToolCall => ({
  providerTurnId: "turn-2",
  toolCallId: String(i + 1),
  name,
  status: i === 4 ? "failed" : "completed",
  target:
    name === "bash"
      ? i === 4
        ? "rg 验收 docs/PLAN.md"
        : "ls docs"
      : files[i === 10 ? 0 : i % 4]!.path,
  detail:
    name === "bash"
      ? {
          command: i === 4 ? "rg 验收 docs/PLAN.md" : "ls docs",
          exitCode: i === 4 ? 1 : 0,
          output:
            i === 4
              ? "未找到验收入口"
              : "PLAN.md  01-stream.md  02-diff.md  03-acceptance.md",
        }
      : {
          inputSummary: files[i === 10 ? 0 : i % 4]!.path,
          output: name === "read" ? "已读取文档" : "已保存",
          ...(name === "edit"
            ? { diff: "- 联合验收\n+ [联合验收](./03-acceptance.md)" }
            : {}),
        },
}));
function snapshot(step: number, tools = calls) {
  return threadsContract.snapshot["~orpc"].outputSchema!.parse({
    thread: row,
    throughSeq: 20,
    pendingRequests: [],
    bindings: [binding],
    attempts: historyAttempts.slice(1),
    runs: [
      {
        id: "run-2",
        threadId: row.id,
        inputId: "input-2",
        createdAt: at,
        startedAt: at,
        ...(step === 3
          ? { status: "succeeded", finishedAt: at, result: null }
          : { status: "running" }),
      },
    ],
    history: [
      {
        status: "available",
        binding,
        value: {
          threadId: row.id,
          providerThreadId: binding.providerThreadId,
          capturedAt: at,
          title: row.title,
          latestTurn: null,
          pendingRequests: [],
          toolCalls: step ? tools : [],
          messages: [prompt, first, last]
            .slice(0, step >= 2 ? 3 : 2)
            .map((text, i) => ({
              providerTurnId: "turn-2",
              messageId: String(i),
              role: i ? "assistant" : "user",
              text,
            })),
        },
      },
    ],
  });
}
const client = new QueryClient();
export function Baseline() {
  return (
    <QueryClientProvider client={client}>
      <Original />
    </QueryClientProvider>
  );
}
function Original() {
  const [step, set] = useState(0);
  return (
    <div className="flex h-screen bg-surface text-primary">
      <div className="min-w-0 flex-1 overflow-auto p-6">
        <button onClick={() => set((step + 1) % 4)}>
          {["加入工具", "追加回答", "结算", "重置"][step]}
        </button>
        <ServerConversation
          live={null}
          snapshot={snapshot(step)}
          notices={[]}
          providers={[]}
          isStopping={() => false}
          pendingMessage={undefined}
          error={null}
        />
      </div>
      <aside className="w-[400px] shrink-0 overflow-auto">
        {summary.files.map((file, i) => (
          <div key={file.path}>
            {file.path}
            <DiffFileBody
              file={file}
              payload={
                step
                  ? { status: "ready", patch: patches[i]?.patch }
                  : { status: "loading" }
              }
              viewMode="unified"
            />
          </div>
        ))}
      </aside>
    </div>
  );
}

const working = runDiffSummarySchema.parse({
  source: "git-working",
  files: [
    { path: "local.ts", status: "modified", additions: 1, deletions: 1 },
    { path: "old.txt", status: "deleted", additions: 0, deletions: 1 },
    {
      path: "guide.md",
      oldPath: "readme.md",
      status: "renamed",
      additions: 0,
      deletions: 0,
    },
  ],
  total: { fileCount: 3, truncated: false, additions: 1, deletions: 2 },
});
function Demo({
  initial = "运行中",
  opened = false,
  edge = false,
}: {
  initial?: Phase;
  opened?: boolean;
  edge?: boolean;
}) {
  const [phase, set] = useState(initial);
  const [extra, extend] = useState(false);
  const [answered, answer] = useState(false);
  const [scopes] = useState<ReviewScope[]>(() => {
    const failures = new Set(["失败.md"]);
    const exceptions = [
      "失败.md",
      "空.txt",
      "图片.png",
      "太大.json",
      "缺失.md",
      "截断.md",
    ];
    const limited = runDiffSummarySchema.parse({
      ...summary,
      files: Array.from({ length: 200 }, (_, i) => ({
        path: exceptions[i] ?? "docs/章节-" + i + ".md",
        status: "modified",
      })),
      total: { fileCount: 239, truncated: true },
    });
    return [
      {
        label: "本轮变更",
        summary: edge ? limited : summary,
        load: async (path) => {
          if (edge) {
            await new Promise((r) => setTimeout(r, 650));
            if (failures.delete(path)) {
              throw Error("读取失败");
            }
            const index = exceptions.indexOf(path);
            return diffPatchResponseSchema.parse({
              path,
              ...(index >= 2 && index <= 4
                ? {
                    skipReason: ["binary", "too_large", "not_found"][index - 2],
                  }
                : { patch: index === 1 ? "" : patches[0]!.patch }),
              truncated: index === 5,
            });
          }
          return patches.find((p) => p.path === path)!;
        },
      },
      {
        label: "上一轮",
        summary: runDiffSummarySchema.parse({
          ...summary,
          runId: "run-1",
          files: [{ ...files[0], additions: 1 }],
          total: { fileCount: 1, additions: 1, deletions: 0, truncated: false },
        }),
        load: async (path) =>
          diffPatchResponseSchema.parse({
            path,
            patch: "@@ -0,0 +1 @@\n+上一轮：草案",
          }),
      },
      {
        label: "工作区",
        summary: working,
        load: async (path) =>
          diffPatchResponseSchema.parse({
            path,
            patch:
              path === "old.txt"
                ? "@@ -1 +0,0 @@\n-已停用的说明"
                : path === "guide.md"
                  ? ""
                  : "@@ -9999,2 +99999,2 @@\n-const stage = 'draft';\n+const stage = 'review';\n " +
                    "longIdentifier".repeat(20),
          }),
      },
    ];
  });
  const steps = extra
    ? [
        ...calls,
        ...Array.from({ length: 20 }, (_, i) => ({
          ...calls[i % 3]!,
          toolCallId: String(12 + i),
        })),
      ]
    : calls;
  return (
    <div className="flex h-dvh flex-col-reverse">
      <StreamReview
        prompt={prompt}
        first={first}
        last={last}
        answered={answered || phase === "已完成"}
        elapsed={extra ? (phase === "已完成" ? "2:08" : "2:03") : "1:37"}
        phase={phase}
        open={opened}
        scopes={scopes}
        calls={
          snapshot(
            2,
            steps.map((c, i) =>
              phase === "运行中" && !answered && i === steps.length - 1
                ? { ...c, status: "running", detail: {} }
                : c,
            ),
          ).history?.flatMap((h) =>
            h.status === "available" ? h.value.toolCalls : [],
          ) ?? []
        }
        onAction={(a) =>
          set(["停止", "拒绝"].includes(a) ? "已停止" : "运行中")
        }
      />
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-hairline bg-subtle px-4 text-xs text-secondary">
        <span className="max-sm:hidden">情景回放</span>
        <select
          aria-label="回放阶段"
          className="bg-subtle"
          value={phase}
          onChange={(e) => set(e.target.value as Phase)}
        >
          {[
            "运行中",
            "等待审批",
            "等待输入",
            "并行委派",
            "已停止",
            "已完成",
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        {["追加 20 步", "追加正文", "结算"].map((label, i) => (
          <button
            key={label}
            className="disabled:text-muted disabled:opacity-50"
            disabled={
              phase !== "运行中" || i !== (answered ? 2 : extra ? 1 : 0)
            }
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (i === 0) extend(true);
              else if (i === 1) answer(true);
              else set("已完成");
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
export const Review = { render: () => <Demo /> };
export const Inspector = { render: () => <Demo opened initial="已完成" /> };
export const Exceptions = {
  render: () => <Demo opened edge initial="已完成" />,
};
