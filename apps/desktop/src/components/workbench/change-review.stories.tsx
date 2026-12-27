import { useState } from "react";
import { runDiffSummarySchema } from "@workloom/contracts";
import { ChangeReview, type Change } from "./change-review";
export default {
  title: "Workbench/Change Review",
  parameters: { layout: "fullscreen" },
};
const same = (...lines: string[]) => lines.map((t) => [t, t] as const);
const changes: Change[] = [
  {
    path: "src/review/navigation.ts",
    rows: [
      ...same(
        'import { clamp } from "./math";',
        "",
        "export function nextFile(",
        "  index: number,",
        "  count: number,",
        "  step: number,",
        ") {",
      ),
      ["  const target = index + 1;", "  const target = index + step;"],
      [
        "  return clamp(target, 0, count);",
        "  return clamp(target, 0, count - 1);",
      ],
      ...same(
        "}",
        "",
        "export function fileKey(scope: string, path: string) {",
      ),
      ["  return path;", '  return scope + ":" + path;'],
      ...same(
        "}",
        "",
        "export function clampIndex(index: number, count: number) {",
        "  if (!count) return 0;",
        "  return Math.max(0, Math.min(index, count - 1));",
        "}",
        "",
        "export function label(index: number, count: number) {",
      ),
      ["  return String(index);", '  return (index + 1) + " / " + count;'],
      ...same("}"),
      [null, ""],
      [null, "export const firstFile = 0;"],
    ],
  },
  {
    path: "docs/review.md",
    rows: [
      ...same("# 文件审阅", ""),
      ["从列表选择文件。", "使用 **上一文件** 和 **下一文件** 连续审阅。"],
      [null, ""],
      [null, "## 返回对话"],
      [null, "按 Esc 退出专注模式，保留草稿和阅读位置。"],
    ],
  },
  {
    path: "src/review/keyboard.ts",
    rows: [
      "export function direction(key: string) {",
      '  if (key === "ArrowLeft") return -1;',
      '  if (key === "ArrowRight") return 1;',
      "  return 0;",
      "}",
    ].map((t) => [null, t]),
  },
  { path: "assets/activity.svg", kind: "image", rows: [] },
];
const largeTurn: Change[] = [
  ...changes,
  { path: "docs/shortcuts.md", oldPath: "docs/keys.md", rows: [] },
  { path: "src/legacy.ts", rows: [["export const pageSize = 10;", null]] },
  ...["binary", "large", "empty", "error", "missing", "partial"].map(
    (kind, i): Change => ({
      path:
        "fixtures/" +
        [
          "bundle.dat",
          "archive.json",
          "empty.txt",
          "retry.ts",
          "missing.ts",
          "partial.ts",
        ][i],
      kind,
      rows:
        kind === "partial" || kind === "error"
          ? [[null, "export const pageSize = 20;"]]
          : [],
    }),
  ),
];
function scope(id: string, items: Change[]) {
  const files = items.map(({ path, rows, oldPath }) => ({
    path,
    ...(oldPath ? { oldPath } : {}),
    status: oldPath
      ? "renamed"
      : rows.length && rows.every(([a]) => a === null)
        ? "added"
        : rows.length && rows.every(([, b]) => b === null)
          ? "deleted"
          : "modified",
    additions: rows.filter(([a, b]) => a !== b && b !== null).length,
    deletions: rows.filter(([a, b]) => a !== b && a !== null).length,
  }));
  const summary = runDiffSummarySchema.parse({
    source: "checkpoint",
    runId: id,
    files,
    total: {
      fileCount: files.length,
      truncated: false,
      additions: files.reduce((n, f) => n + f.additions, 0),
      deletions: files.reduce((n, f) => n + f.deletions, 0),
    },
  });
  return { id, items, summary };
}
const current = scope("navigation", changes);
const draft = scope("draft", [
  {
    path: "docs/review.md",
    rows: [
      [null, "# 文件审阅"],
      [null, ""],
      [null, "从列表选择文件。"],
    ],
  },
]);
export const Workbench = { render: () => <ChangeReview turn={current} /> };
export const Focus = { render: () => <ChangeReview turn={current} focus /> };
export const History = {
  render: () => <ChangeReview turn={current} history={draft} />,
};
export const ManyFiles = {
  render: () => <ChangeReview turn={scope("bulk-edit", largeTurn)} />,
};
function LiveChanges() {
  const [count, set] = useState(1);
  return (
    <ChangeReview
      turn={scope("live", changes.slice(0, count))}
      progress={
        <div className="flex items-center gap-4 text-xs text-secondary">
          <span
            className={
              count < changes.length ? "motion-safe:animate-pulse" : ""
            }
          >
            {count < changes.length ? "正在更新变更" : "已完成"}
          </span>
          <button
            className="underline"
            disabled={count === changes.length}
            onClick={() => set(count + 1)}
          >
            {count < changes.length ? "回放下一项更新" : "全部已显示"}
          </button>
        </div>
      }
    />
  );
}
export const Running = { render: () => <LiveChanges /> };

import { ReviewDesk } from "./review-desk";
import { approval } from "@/stories/workbench/story-data";
function Desk({ initial = 0 }: { initial?: number }) {
  return (
    <ReviewDesk
      initial={initial}
      data={{
        turn: current,
        earlier: draft,
        bulk: scope("bulk-edit", largeTurn),
        approval: {
          ...approval,
          kind: "approval",
          prompt: "允许更新本项目的审阅权限配置吗？",
          allowedDecisions: ["accept", "decline"],
        },
        members: ["文档审阅", "键盘导航"].map((title, i) => ({
          title,
          childThreadId: "review-" + i,
          agent: "Codex",
          running: !!i,
          elapsed: i ? "01:01" : "00:36",
          assignment: i
            ? "核对左右方向键和首尾边界。"
            : "检查说明文档里的审阅步骤。",
          activity: i ? "正在检查快捷键" : "已核对审阅说明",
          body:
            "| 检查项 | 结果 |\n|---|---|\n| " +
            (i ? "首尾定位" : "审阅步骤") +
            " | 通过 |\n\n[查看验真报告](report.html)\n\n![验收截图](/api/attachments/stack.png/content)",
          report: {
            path: "report.html",
            source:
              "<h2>" +
              title +
              "</h2><p>" +
              (i ? "首尾定位没有越界。" : "说明中的审阅路径已核对。") +
              "</p>",
          },
        })),
        calls: changes.flatMap((file, i) =>
          ["read", i === 3 ? "write" : "edit"].map((name, n) => ({
            name,
            providerTurnId: "navigation",
            toolCallId: i + "-" + n,
            target: file.path,
            status: "completed" as const,
            detail: {
              inputSummary: file.path,
              output: n ? "已保存" : "已读取",
            },
          })),
        ),
      }}
    />
  );
}
export const Integrated = { render: () => <Desk /> };
export const PendingApproval = { render: () => <Desk initial={2} /> };
