import {
  diffPatchResponseSchema,
  runDiffSummarySchema,
  workspaceFileReadResponseSchema,
  type DiffPatchResponse,
  type RunDiffSummary,
  type WorkspaceFileReadResponse,
} from "@workloom/contracts";

export interface Batch3TurnDiff {
  readonly runId: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly timestamp: string;
  readonly baseRef: string;
  readonly headRef: string;
  readonly anchorSentence: string;
  readonly summary: RunDiffSummary;
  readonly truncatedSummary: RunDiffSummary;
  readonly patches: Readonly<Record<string, DiffPatchResponse>>;
  readonly imagePreview?: {
    readonly path: string;
    readonly beforeLabel: string;
    readonly afterLabel: string;
    readonly caption: string;
  };
  readonly reportFile?: WorkspaceFileReadResponse;
}

function buildTruncatedFiles(
  baseFiles: RunDiffSummary["files"],
): RunDiffSummary["files"] {
  const extra = Array.from({ length: 200 - baseFiles.length }, (_, idx) => ({
    path: `docs/archive/refund-batch-${String(idx + 1).padStart(3, "0")}.md`,
    status: "modified" as const,
    additions: 2,
    deletions: 1,
  }));
  return [...baseFiles, ...extra];
}

const HISTORY_FILES: RunDiffSummary["files"] = [
  {
    path: "docs/guides/refund-export.md",
    oldPath: "docs/guides/refund-csv-legacy.md",
    status: "renamed",
    additions: 6,
    deletions: 3,
  },
  {
    path: "docs/assets/export-summary.png",
    status: "modified",
    isBinary: true,
  },
  {
    path: "report.html",
    status: "modified",
    additions: 4,
    deletions: 2,
  },
  {
    path: "docs/notes.md",
    status: "modified",
    additions: 3,
    deletions: 1,
  },
];

const CURRENT_FILES: RunDiffSummary["files"] = [
  {
    path: "docs/notes.md",
    status: "modified",
    additions: 4,
    deletions: 2,
  },
  {
    path: "docs/refund-export-checklist.md",
    status: "added",
    additions: 9,
    deletions: 0,
  },
];

const HISTORY_SUMMARY = runDiffSummarySchema.parse({
  source: "checkpoint",
  runId: "run-turn-1",
  baseRef: "a10c2e4",
  headRef: "b42f891",
  files: HISTORY_FILES,
  total: { fileCount: 4, additions: 13, deletions: 6, truncated: false },
});

const CURRENT_SUMMARY = runDiffSummarySchema.parse({
  source: "checkpoint",
  runId: "run-turn-2",
  baseRef: "b42f891",
  headRef: "c88d310",
  files: CURRENT_FILES,
  total: { fileCount: 2, additions: 13, deletions: 2, truncated: false },
});

export const HISTORY_TURN_DIFF: Batch3TurnDiff = {
  runId: "run-turn-1",
  label: "历史轮",
  shortLabel: "历史轮",
  timestamp: "12 月 25 日 · 14:12",
  baseRef: "a10c2e4",
  headRef: "b42f891",
  anchorSentence: "分页游标按 created_at 与 id 联合排序",
  summary: HISTORY_SUMMARY,
  truncatedSummary: runDiffSummarySchema.parse({
    ...HISTORY_SUMMARY,
    files: buildTruncatedFiles(HISTORY_FILES),
    total: { fileCount: 239, additions: 413, deletions: 206, truncated: true },
  }),
  imagePreview: {
    path: "docs/assets/export-summary.png",
    beforeLabel: "改前 · 单表拉取",
    afterLabel: "改后 · 分批汇总",
    caption: "二进制图片暂不支持行级对比。",
  },
  reportFile: workspaceFileReadResponseSchema.parse({
    path: "report.html",
    mimeType: "text/html",
    sizeBytes: 540,
    content: [
      "<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'></head>",
      "<body style='font-family:system-ui,sans-serif;padding:16px;line-height:1.6'>",
      "<h2 style='margin:0 0 8px'>退款导出 · 历史轮报告</h2>",
      "<p><strong>提交：</strong><code>b42f891</code></p>",
      "<p>说明文档已从 <code>refund-csv-legacy.md</code> 迁移至 <code>refund-export.md</code>，分页游标按 <code>created_at</code> 与 <code>id</code> 联合排序。</p>",
      "</body></html>",
    ].join(""),
  }),
  patches: {
    "docs/guides/refund-export.md": diffPatchResponseSchema.parse({
      path: "docs/guides/refund-export.md",
      status: "renamed",
      patch: [
        "similarity index 82%",
        "rename from docs/guides/refund-csv-legacy.md",
        "rename to docs/guides/refund-export.md",
        "@@ -1,6 +1,9 @@",
        " # 退款导出指南",
        " ",
        "-使用 OFFSET 循环拉取全量退款记录。",
        "-查询超时后直接重试整张报表。",
        "-单批最大行数未设硬上限。",
        "+分页游标按 created_at 与 id 联合排序。",
        "+每批固定读取 5000 行，避免深翻页扫描。",
        "+单批失败后最多重试 3 次，不影响已完成批次。",
        "+超过 30 秒自动中止单批查询并释放连接。",
        "+汇总文件按 refund_id 去重写入 CSV。",
        "+导出完成后生成对账摘要供财务核对。",
      ].join("\n"),
    }),
    "docs/assets/export-summary.png": diffPatchResponseSchema.parse({
      path: "docs/assets/export-summary.png",
      status: "modified",
      skipReason: "binary",
    }),
    "report.html": diffPatchResponseSchema.parse({
      path: "report.html",
      status: "modified",
      patch: [
        "@@ -1,4 +1,6 @@",
        " <h2>退款导出 · 历史轮报告</h2>",
        "-<p>分页方式：OFFSET</p>",
        "+<p>分页方式：created_at 与 id 联合游标</p>",
        "+<p>说明文档：docs/guides/refund-export.md</p>",
        " <p>数据范围：近 30 天退款单</p>",
        "-<small>初版</small>",
        "+<small>已整理</small>",
      ].join("\n"),
    }),
    "docs/notes.md": diffPatchResponseSchema.parse({
      path: "docs/notes.md",
      status: "modified",
      truncated: true,
      patch: [
        "@@ -1,4 +1,6 @@",
        " # 排查备忘",
        "-阶段：初始化",
        "+阶段：文档整理完成",
        "+规则：分页游标按 created_at 与 id 联合排序",
        "+备注：待下一轮补齐 statement_timeout 与失败重试配置。",
      ].join("\n"),
    }),
  },
};

export const CURRENT_TURN_DIFF: Batch3TurnDiff = {
  runId: "run-turn-2",
  label: "当前轮",
  shortLabel: "当前轮",
  timestamp: "12 月 25 日 · 15:48",
  baseRef: "b42f891",
  headRef: "c88d310",
  anchorSentence: "已补充 statement_timeout=30s 保护",
  summary: CURRENT_SUMMARY,
  truncatedSummary: runDiffSummarySchema.parse({
    ...CURRENT_SUMMARY,
    files: buildTruncatedFiles(CURRENT_FILES),
    total: { fileCount: 239, additions: 413, deletions: 206, truncated: true },
  }),
  patches: {
    "docs/notes.md": diffPatchResponseSchema.parse({
      path: "docs/notes.md",
      status: "modified",
      patch: [
        "@@ -1,4 +1,6 @@",
        " # 排查备忘",
        "-阶段：文档整理完成",
        "-备注：待下一轮补齐 statement_timeout 与失败重试配置。",
        "+阶段：超时与重试已落地",
        "+已补充 statement_timeout=30s 保护，并限制批次重试最多 3 次。",
        "+下一步：等待移动端导出与历史补丁复核报告。",
      ].join("\n"),
    }),
    "docs/refund-export-checklist.md": diffPatchResponseSchema.parse({
      path: "docs/refund-export-checklist.md",
      status: "added",
      patch: [
        "@@ -0,0 +1,9 @@",
        "+# 退款导出发布核对",
        "+",
        "+- 批量查询已改用 (created_at, id) 游标分页",
        "+- 单批超时上限设置为 30 秒",
        "+- 失败批次独立重试，最多 3 次",
        "+- 汇总金额按 refund_id 去重",
        "+- 10 万行导出压测耗时控制在 10 秒内",
        "+- 保留旧版导出开关用于应急回滚",
        "+- 通知账务值班群完成首轮抽样核对",
      ].join("\n"),
    }),
  },
};
