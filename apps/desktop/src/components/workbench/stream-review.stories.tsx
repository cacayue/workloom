import { QueueReview, ReviewComposer } from "./review-composer";
import { ReviewText, ReviewTranscript } from "./review-transcript";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { StreamReview, type Phase, type ReviewScope } from "./stream-review";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import {
  threadLiveStreamEventSchema,
  livePlanSchema,
  threadsContract,
  type ThreadToolCall,
  runDiffSummarySchema,
  diffPatchResponseSchema,
} from "@workloom/contracts";
import {
  context,
  approval,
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

function PreviousTurn() {
  return (
    <section className="space-y-5 border-b border-hairline pb-6">
      <div className="text-center text-xs text-secondary">
        12 月 24 日 · 14:30
      </div>
      <details className="ml-auto max-w-full rounded-xl bg-subtle px-4 py-3 sm:max-w-[80%]">
        <summary className="cursor-pointer">
          检查计划文档，列出验收缺口。
        </summary>
        <p className="mt-2">
          以 milestone/m1.10
          为基线，只读检查索引、执行流、差异和验收文档。保留原有性能预算，列出需要人工确认的内容，不提交变更。
        </p>
      </details>
      <ReviewText
        text={[
          "索引缺少**联合验收入口**。其余三份文档已有相互引用。",
          "> 本轮仅检查文档，不修改工作区。",
          "| 文件 | 结果 |\n| --- | --- |\n| `PLAN.md` | 缺少链接 |\n| `03-acceptance.md` | 可访问 |",
          "建议在索引追加以下链接：",
          "```md\n[联合验收](./03-acceptance.md)\n```",
          "```mermaid\nflowchart LR\n A[计划索引] --> B[联合验收]\n```",
          "![验收流程示意](/api/attachments/stack.png/content)",
        ].join("\n\n")}
      />

      <p className="text-xs text-secondary">
        Codex · GPT-6.3-Astra · 低　 36 秒
      </p>
    </section>
  );
}
function Demo({
  concise = false,
  journal = false,
  delayed = false,
  initial = "运行中",
  opened = false,
  edge = false,
}: {
  concise?: boolean;
  journal?: boolean;
  delayed?: boolean;
  initial?: Phase;
  opened?: boolean;
  edge?: boolean;
}) {
  const [progress, progressTo] = useState(1);
  const [loading, load] = useState(false);
  const [late, arrive] = useState(false);
  const [phase, set] = useState(initial);
  const [extra, extend] = useState(false);
  const [answered, answer] = useState(false);
  const [turn] = useState<ReviewScope>(() => {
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
    return {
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
    };
  });
  const steps = delayed
    ? Array.from({ length: 21 }, (_, i): ThreadToolCall => {
        const call = calls[i % calls.length]!;
        if (i === 4)
          return late
            ? call
            : {
                ...call,
                status: "running",
                detail: { command: "rg 验收 docs/PLAN.md" },
              };
        return {
          ...call,
          toolCallId: String(i + 1),
          status: "completed",
          name: "bash",
          target: "git status -sb",
          detail: {
            command:
              "/bin/bash -lc 'export PATH=$HOME/bin:$PATH; git status -sb'",
          },
        };
      })
    : extra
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
        concise={concise}
        plan={livePlanSchema.parse(
          !concise || loading || progress < 0
            ? []
            : [
                {
                  step: "核对计划文档",
                  status: progress ? "completed" : "inProgress",
                },
                {
                  step: "补齐索引和验收说明",
                  status: progress ? "inProgress" : "pending",
                },
              ],
        )}
        history={journal ? <PreviousTurn /> : undefined}
        approval={{
          ...approval,
          kind: "approval",
          prompt: "允许更新 docs/PLAN.md 中的验收索引吗？",
          allowedDecisions: ["accept", "decline"],
        }}
        members={(phase === "并行委派" || initial === "并行委派" || journal
          ? ["文档审阅", "链接核对"]
          : []
        ).map((title, i) => ({
          title,
          childThreadId: "member-" + i,
          agent: "Codex",
          running: i === 1 && ["并行委派", "运行中"].includes(phase),
          elapsed: i ? "01:01" : "00:36",
          assignment: i
            ? "核对四份文档中的相对链接，列出需要复验的目标。"
            : "检查计划索引与四份文档的验收说明。",
          activity: i
            ? ["并行委派", "运行中"].includes(phase)
              ? "正在检查相对链接"
              : "已标出待复验链接"
            : "已核对 4 份文档",
          body:
            "| 验收项 | 结果 |\n|---|---|\n| " +
            title +
            " | " +
            (i ? "待复验" : "通过") +
            " |\n\n[查看验真报告](report.html)\n\n![验收截图](/api/attachments/stack.png/content)",
          report: {
            path: "report.html",
            source:
              "<h2>" +
              title +
              "</h2><p>" +
              (i ? "仍有链接待复验" : "四份文档均已核对") +
              "</p>",
          },
        }))}
        prompt={
          concise
            ? "核对本期计划，补齐文档索引和验收说明。请保留已有章节顺序，并检查每个入口是否指向对应的验收标准。"
            : prompt
        }
        first={
          concise ? "我会核对计划文档，把缺少的验收入口补到索引里。" : first
        }
        last={last}
        answered={(!concise && answered) || phase === "已完成"}
        elapsed={extra ? (phase === "已完成" ? "2:08" : "2:03") : "1:37"}
        phase={phase}
        open={opened}
        turn={turn}
        calls={
          snapshot(
            2,
            concise
              ? loading
                ? []
                : phase === "已完成"
                  ? calls
                  : [
                      ...(progress !== 0 ? calls.slice(0, 3) : []),
                      ...(phase === "运行中"
                        ? [
                            {
                              ...calls[progress === 0 ? 0 : 7]!,
                              status: "running" as const,
                              detail: {},
                            },
                          ]
                        : []),
                    ]
              : steps.map((c, i) =>
                  phase === "运行中" && !answered && i === steps.length - 1
                    ? {
                        ...c,
                        status: "running",
                        detail: delayed ? (c.detail ?? {}) : {},
                      }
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
      <div className="flex h-9 shrink-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-hairline bg-subtle px-4 text-xs text-secondary">
        <span className="max-sm:hidden">情景回放</span>
        <SettingsSelect<Phase>
          aria-label="回放阶段"
          className="h-7 w-28 shrink-0 text-xs"
          value={phase}
          onValueChange={(value) => {
            load(false);
            set(value);
          }}
          options={(
            [
              "连接中断",
              "执行失败",
              "运行中",
              "等待审批",
              "等待输入",
              "并行委派",
              "已停止",
              "已完成",
            ] as const
          ).map((value) => ({ label: value, value }))}
        />
        {concise ? (
          <>
            {[0, 1, -1].map((n) => (
              <button
                key={n}
                onClick={() => {
                  progressTo(n);
                  load(false);
                  set("运行中");
                }}
              >
                {n < 0 ? "无计划" : n + "/2"}
              </button>
            ))}
            <button
              onClick={() => {
                load(false);
                set("已完成");
              }}
            >
              完成
            </button>
            <button
              onClick={() => {
                load(false);
                set("执行失败");
              }}
            >
              失败
            </button>
            <button
              onClick={() => {
                load(false);
                set("等待审批");
              }}
            >
              审批
            </button>
            <button
              onClick={() => {
                load(!loading);
                set("运行中");
              }}
            >
              {loading ? "收到进度" : "暂无进度"}
            </button>
          </>
        ) : delayed ? (
          <button disabled={late} onClick={() => arrive(true)}>
            第 5 步失败回传
          </button>
        ) : (
          ["追加 20 步", "追加正文", "结算"].map((label, i) => (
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
          ))
        )}
      </div>
    </div>
  );
}
export const Latest = { render: () => <Demo delayed /> };
export const Members = { render: () => <Demo initial="并行委派" /> };
export const Review = { render: () => <Demo /> };
export const Inspector = { render: () => <Demo opened initial="已完成" /> };
export const Exceptions = {
  render: () => <Demo opened edge initial="已完成" />,
};

export const Journey = { render: () => <Demo journal initial="已完成" /> };
export const Approval = { render: () => <Demo initial="等待审批" /> };
export const Question = { render: () => <Demo initial="等待输入" /> };
export const Queued = { render: () => <QueueReview /> };
export const Offline = { render: () => <Demo initial="连接中断" /> };
export const Failed = { render: () => <Demo initial="执行失败" /> };
export const Stopped = { render: () => <Demo initial="已停止" /> };

export const Answer = {
  render: () => (
    <main className="flex h-dvh flex-col bg-surface text-sm text-primary">
      <ReviewTranscript revision="answer">
        <p className="ml-auto w-fit rounded-xl bg-subtle px-4 py-3">
          怎么只看本轮修改？
        </p>
        <ReviewText text="点击回复下方的**本轮变更 → 打开差异**。右侧只显示这条回复对应的变更。要查看历史修改，请从对应消息进入。" />
      </ReviewTranscript>
      <ReviewComposer />
    </main>
  ),
};

export const UserFirst = { render: () => <Demo concise /> };

function BranchReview({ running = false, gap = false }) {
  const { policy, selection } = context("gpt-5.4");
  const base = snapshot(running ? 1 : 3, calls.slice(0, 2));
  const [startedAt] = useState(() => running ? new Date(Date.now() - 136_000).toISOString() : at);
  const view = threadsContract.snapshot["~orpc"].outputSchema!.parse({
    ...base,
    runs: base.runs.map(run => ({
      ...run, createdAt: startedAt, startedAt,
      ...(!running && { finishedAt: "2026-11-30T08:31:33Z" }),
    })),
    history: base.history?.map(entry => entry.status !== "available" ? entry : {
      ...entry, value: {
        ...entry.value,
        messages: entry.value.messages.map(message => message.role === "user" ? message : {
          ...message, stage: message.text === first ? "process" : "answer",
        }),
      },
    }) ?? null,
    systemMarkers: [{ seq: 1, marker: {
      markerKind: "branchOrigin", title: "架构评审", threadId: "source",
      runId: "run-1", turnNumber: 2, policy, selection,
    } }],
    branchHistory: {
      incomplete: gap,
      messages: [
        { role: "user", text: "先检查本期文档。" },
        { role: "assistant", text: "四份计划缺少交叉引用。" },
      ],
    },
  });
  const notices = [
    { noticeId: "context", level: "info", title: "上下文", message: "0 / 1048576" },
    { noticeId: "model", level: "info", title: "Antigravity", message: "实际模型：gemini-4-neon-high" },
    ...(gap ? [{ noticeId: "failed", level: "warning", title: "上下文压缩失败", message: "连接中断" }] : []),
  ].map(notice => {
    const event = threadLiveStreamEventSchema.parse({
      type: "live.notice", threadId: row.id, notice: { source: "provider", ...notice },
    });
    if (event.type !== "live.notice") throw new Error(event.type);
    return event.notice;
  });
  return <QueryClientProvider client={client}>
    <div className="min-h-screen bg-surface text-primary">
      <div className="mx-auto max-w-3xl space-y-5 p-5">
        <ServerConversation snapshot={view} providers={[]} live={null} notices={notices}
          isStopping={() => false} pendingMessage={undefined} error={null} />
      </div>
    </div>
  </QueryClientProvider>;
}

export const BranchFinished = { render: () => <BranchReview /> };
export const BranchRunning = { render: () => <BranchReview running /> };
export const BranchWarning = { render: () => <BranchReview gap /> };
