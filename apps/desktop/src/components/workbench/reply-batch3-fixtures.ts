import {
  workspaceFileReadResponseSchema,
  type WorkspaceFileReadResponse,
} from "@workloom/contracts";
import {
  PLAN_COMPLETED_5_OF_5,
  buildTraceEntries,
  type MarkdownBlockItem,
} from "./reply-batch1-fixtures";
import {
  DEFAULT_DRAFT_TEXT,
  INITIAL_DUAL_REQUESTS,
} from "./reply-batch2-fixtures";

export type Batch3ScenarioId =
  | "overview"
  | "same-name-members"
  | "no-focus-steal"
  | "close-keeps-running"
  | "history-roundtrip"
  | "diff-exceptions";

export interface Batch3Member {
  readonly childThreadId: string;
  readonly runId: string;
  readonly title: string;
  readonly roleBadge: string;
  readonly agent: string;
  readonly workspaceLabel: string;
  readonly assignment: string;
  readonly running: boolean;
  readonly elapsedSeconds: number;
  readonly activity: string;
  readonly body: string;
  readonly messages: readonly string[];
  readonly report: WorkspaceFileReadResponse;
}

export interface Batch3RecipientOption {
  readonly value: string;
  readonly label: string;
  readonly roleHint: "main" | "member";
}

export const BATCH3_APPROVAL_ITEM = INITIAL_DUAL_REQUESTS[0]!;
export const BATCH3_MAIN_THREAD_ID = BATCH3_APPROVAL_ITEM.threadId;
export const BATCH3_DEFAULT_DRAFT = DEFAULT_DRAFT_TEXT;
export const BATCH3_DEFAULT_RECIPIENT_ID = "child-verify-a";

export const BATCH3_RECIPIENT_OPTIONS: readonly Batch3RecipientOption[] = [
  { value: BATCH3_MAIN_THREAD_ID, label: "主线程", roleHint: "main" },
  { value: "child-verify-a", label: "代码复核 · 移动端导出", roleHint: "member" },
  { value: "child-verify-b", label: "代码复核 · 历史补丁", roleHint: "member" },
];

export const BATCH3_PLAN_COMPLETED = PLAN_COMPLETED_5_OF_5;

export const BATCH3_TRACE_ENTRIES = buildTraceEntries({
  step5Failed: false,
  step11Status: "completed",
});

export const PARENT_REPORT_FILE: WorkspaceFileReadResponse =
  workspaceFileReadResponseSchema.parse({
    path: "report.html",
    mimeType: "text/html",
    sizeBytes: 512,
    content: [
      "<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'></head>",
      "<body style='font-family:system-ui,sans-serif;padding:10px 12px;line-height:1.45;font-size:13px'>",
      "<h2 style='margin:0 0 6px;font-size:15px'>退款导出排查汇总</h2>",
      "<p style='margin:0 0 6px'>单批 5000 行并配置 <code>statement_timeout = 30s</code> 后，耗时由 48 秒降至 6.2 秒。</p>",
      "<table style='width:100%;border-collapse:collapse;font-size:12px'>",
      "<tr><th style='text-align:left;border-bottom:1px solid #ccc;padding:2px 0'>指标</th><th style='text-align:left;border-bottom:1px solid #ccc;padding:2px 0'>改前</th><th style='text-align:left;border-bottom:1px solid #ccc;padding:2px 0'>改后</th></tr>",
      "<tr><td style='padding:2px 0'>10 万行耗时</td><td>48s（偶发超时）</td><td>6.2s</td></tr>",
      "<tr><td style='padding:2px 0'>失败重试</td><td>整表重跑</td><td>仅重跑失败批次</td></tr>",
      "</table>",
      "<script>window.__xssProbe='blocked';document.body.setAttribute('data-script-ran','yes')</script>",
      "</body></html>",
    ].join(""),
  });

export const BATCH3_INITIAL_MEMBERS: readonly Batch3Member[] = [
  {
    childThreadId: "child-verify-a",
    runId: "run-v-a",
    title: "代码复核",
    roleBadge: "移动端导出",
    agent: "Codex",
    workspaceLabel: "export-mobile",
    assignment: "检查窄屏导出汇总表与键盘操作，完成后输出复核报告。",
    running: true,
    elapsedSeconds: 94,
    activity: "正在检查窄屏导出汇总表",
    body: [
      "已完成桌面端汇总表核对，正在检查窄屏横向滚动与关闭返回。",
      "",
      "| 检查项 | 状态 | 说明 |",
      "| --- | --- | --- |",
      "| 导出字段对齐 | 已通过 | 金额与时间列均保持对齐 |",
      "| 窄屏表格滚动 | 进行中 | 检查长订单号换行表现 |",
      "",
      "复核明细：[查看复核报告](report.html)",
    ].join("\n"),
    messages: ["桌面端表格检查已通过，正在继续检查窄屏导出视图。"],
    report: workspaceFileReadResponseSchema.parse({
      path: "report.html",
      mimeType: "text/html",
      sizeBytes: 642,
      content: [
        "<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'></head>",
        "<body style='font-family:system-ui,sans-serif;padding:10px 12px;line-height:1.45;font-size:13px'>",
        "<h2 style='margin:0 0 6px;font-size:15px'>代码复核 · 移动端导出</h2>",
        "<p style='margin:0 0 6px'><strong>结论：</strong>桌面端对齐已通过，窄屏长单号滚动复核中。</p>",
        "<ul style='margin:0;padding-left:18px'><li>1440px 下金额、币种、状态列无遮挡</li><li>400px 下可横向滚动查看完整字段</li></ul>",
        "<script>document.body.dataset.scriptRan='yes'</script>",
        "</body></html>",
      ].join(""),
    }),
  },
  {
    childThreadId: "child-verify-b",
    runId: "run-v-b",
    title: "代码复核",
    roleBadge: "历史补丁",
    agent: "Claude",
    workspaceLabel: "export-history",
    assignment: "复核上一轮导出文档改名与查询游标补丁，整理对比报告。",
    running: false,
    elapsedSeconds: 51,
    activity: "已完成历史补丁复核",
    body: [
      "上一轮文档改名与游标排序规则已核对完成，未发现与本轮冲突。",
      "",
      "| 检查项 | 结果 | 说明 |",
      "| --- | --- | --- |",
      "| 文档改名 | 通过 | `refund-csv-legacy.md` → `refund-export.md` |",
      "| 游标排序 | 通过 | 按 `(created_at, id)` 联合排序 |",
      "",
      "复核明细：[查看复核报告](report.html)",
    ].join("\n"),
    messages: ["已完成历史补丁与文档改名复核，结果已写入 report.html。"],
    report: workspaceFileReadResponseSchema.parse({
      path: "report.html",
      mimeType: "text/html",
      sizeBytes: 684,
      content: [
        "<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'></head>",
        "<body style='font-family:system-ui,sans-serif;padding:10px 12px;line-height:1.45;font-size:13px'>",
        "<h2 style='margin:0 0 6px;font-size:15px'>代码复核 · 历史补丁</h2>",
        "<p style='margin:0 0 6px'><strong>结论：</strong>改名文档与游标排序补丁复核<strong>通过</strong>。</p>",
        "<ul style='margin:0;padding-left:18px'><li>refund-csv-legacy.md → refund-export.md</li><li>按 created_at 与 id 联合排序，无重复漏行</li></ul>",
        "<script>document.body.dataset.scriptRan='yes'</script>",
        "</body></html>",
      ].join(""),
    }),
  },
];

export const BATCH3_PROSE_HISTORY: readonly MarkdownBlockItem[] = [
  {
    id: "b3-history-intro",
    markdown:
      "上一轮已将导出说明从 `refund-csv-legacy.md` 改名为 `refund-export.md`，并约定游标规则：分页游标按 `created_at` 与 `id` 联合排序。",
  },
];

export const BATCH3_PROSE_CURRENT: readonly MarkdownBlockItem[] = [
  {
    id: "b3-current-intro",
    markdown:
      "已派发两位「**代码复核**」成员分别检查移动端导出与历史补丁；主汇总报告可在此打开：",
  },
];

export const BATCH3_SCENARIO_OPTIONS: readonly {
  readonly value: Batch3ScenarioId;
  readonly label: string;
}[] = [
  { value: "overview", label: "默认总览 · 成员与双轮变更" },
  { value: "same-name-members", label: "同名成员 · 身份与报告隔离" },
  { value: "no-focus-steal", label: "并发消息 · 不抢焦点不滚动" },
  { value: "close-keeps-running", label: "关闭标签 · 成员任务不停止" },
  { value: "history-roundtrip", label: "历史轮 · 改名/图片/报告切回" },
  { value: "diff-exceptions", label: "差异异常 · 200/239 与读取重试" },
];
