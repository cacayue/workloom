import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { threadLiveStreamEventSchema, type ThreadToolCall } from "@workloom/contracts";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { actionLabel } from "./review-actions";
import { CommandReading } from "./command-reading";

// Replay the local shell sample. The trace uses a portable workspace path.
const command = "/bin/bash -lc \"node --enable-source-maps \\\\\n  \\\"scripts/quarterly billing and settlements/华东工作区/账本核对.mjs\\\" \\\\\n  \\\"reports/April (华东)/北区门店复核资料/交易 预览.csv\\\" \\\\\n  '门店 \\\"A  07\\\"'\"";
const diagnostic = "Error: ENOENT: no such file or directory, open 'reports/April (华东)/北区门店复核资料/交易 复核.csv'\n    at async open (node:internal/fs/promises:1345:25)\n    at async readFile (node:internal/fs/promises:1996:14)\n    at async file:///workspace/scripts/quarterly%20billing%20and%20settlements/%E5%8D%8E%E4%B8%9C%E5%B7%A5%E4%BD%9C%E5%8C%BA/%E8%B4%A6%E6%9C%AC%E6%A0%B8%E5%AF%B9.mjs:12:18 {\n  errno: -2,\n  code: 'ENOENT',\n  syscall: 'open',\n  path: 'reports/April (华东)/北区门店复核资料/交易 复核.csv'\n}\n\nNode.js v24.21.0\n";
const rows = Array.from({ length: 1296 }, (_, index) => {
  const n = index + 315;
  return `核对原始交易 · April-North-${String(n).padStart(5, "0")},${(n * 0.03).toFixed(2)},CNY`;
});
const failure = { errorSummary: "no such file or directory", exitCode: 1 };
const scenes = ["多行命令", "失败与长输出", "短命令", "开头报错", "等待输出", "无输出", "历史摘要"] as const;
type Scene = typeof scenes[number];
type Detail = NonNullable<ThreadToolCall["detail"]>;

function readCall(scene: Scene) {
  const cases: Record<Scene, [ThreadToolCall["status"], Detail]> = {
    "多行命令": ["running", { command, output: '待核对： 门店 "A  07" reports/April (华东)/北区门店复核资料/交易 预览.csv\n' }],
    "失败与长输出": ["failed", { ...failure, outputTruncated: true, output: rows.join("\n") + "\n" + diagnostic }],
    "短命令": ["completed", { command: "git status --short", output: "?? reports/\n?? scripts/\n", exitCode: 0 }],
    "开头报错": ["failed", { ...failure, output: diagnostic + rows.slice(-32).join("\n") }],
    "等待输出": ["running", { command }],
    "无输出": ["completed", { command: "git diff --quiet", output: "", exitCode: 0 }],
    "历史摘要": ["failed", failure],
  };
  const [status, detail] = cases[scene];
  const event = threadLiveStreamEventSchema.parse({
    type: "live.tool_call", threadId: "ledger", runId: "april", attemptId: "preview",
    toolCall: { toolCallId: "read", providerTurnId: "ledger-read", name: "command", actionKind: "command",
      ...(!detail.command && { title: "node …" }), status, detail },
  });
  if (event.type !== "live.tool_call") throw new Error(event.type);
  return event.toolCall;
}

// Frozen CallDetailsRow body from the pre-V1 workbench.
function PreviousContent({ detail, status }: { detail: Detail; status: ThreadToolCall["status"] }) {
  const { t } = useTranslation("workbench");
  return <>
    {detail.command && <code data-i18n-preserve className="block break-all font-mono-code text-[11px] text-primary">$ {detail.command}</code>}
    {detail.errorSummary && <p className="text-danger">{t("processErrorSummary")}: {detail.errorSummary}</p>}
    {detail.outputTruncated && <p className="text-muted">{t("processOutputTail")}</p>}
    {detail.output === "" && status !== "running" && <p className="text-muted">{t("processNoOutput")}</p>}
    {detail.output && <pre data-i18n-preserve className={cn("max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono-code text-[11px]",
      status === "failed" ? "text-danger" : "text-primary")}>{detail.output}</pre>}
    {detail.exitCode !== undefined && <p className={cn("tabular-nums", detail.exitCode !== 0 ? "text-danger" : "text-muted")}>
      {t("exitCode", { code: detail.exitCode })}
    </p>}
  </>;
}

function Step({ call, next }: { call: ThreadToolCall; next: boolean }) {
  const { t } = useTranslation("workbench");
  const failed = call.status === "failed";
  const label = actionLabel(call, t);
  return <details open className="review-fold text-xs text-secondary">
    <summary className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 hover:bg-subtle focus-visible:outline-1 focus-visible:outline-offset-1">
      <span className="shrink-0 tabular-nums text-muted">{t("processStepNumber", { step: 1 })}</span>
      <span data-i18n-preserve className="min-w-0 truncate text-primary" title={label}>{label}</span>
      {failed && <span className="ml-auto shrink-0 text-danger">{t("processStatusFailed")}</span>}
      {call.status === "running" && <span className="ml-auto shrink-0 text-sage">{t("processStatusRunning")}</span>}
    </summary>
    <div className={cn("mt-1 space-y-1.5 rounded-md border px-3 py-2",
      failed ? "border-danger/30 bg-danger-soft/40" : "border-hairline bg-subtle")}>
      {next ? <CommandReading detail={call.detail!} status={call.status} />
        : <PreviousContent detail={call.detail!} status={call.status} />}
    </div>
  </details>;
}

const widths = { "窄窗": 243, "常规": 560, "最窄": 203 };
type Size = keyof typeof widths;

function Review() {
  const [scene, setScene] = useState<Scene>("多行命令");
  const [size, setSize] = useState<Size>("窄窗");
  const width = widths[size];
  const call = readCall(scene);
  return <main className="min-h-screen bg-canvas px-2 py-5 text-primary sm:px-4">
    <div className="mx-auto" style={{ maxWidth: width * 2 + 24 }}>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading">工具步骤</h1>
        <div className="w-40">
          <Select size="sm" aria-label="场景" value={scene} onValueChange={setScene} options={scenes.map(value => ({ value, label: value }))} />
        </div>
        <SegmentedControl size="sm" aria-label="内容宽度" value={size} onValueChange={setSize}
          options={(Object.keys(widths) as Size[]).map(value => ({ value, label: `${value} ${widths[value]}` }))} />
      </header>
      <div key={scene} className="flex flex-wrap justify-center gap-6">
        {["当前版", "候选版"].map((name, i) => <section key={name} aria-label={name} className="min-w-0 max-w-full" style={{ width }}>
          <h2 className="mb-2 text-ui text-secondary">{name}</h2>
          <Step call={call} next={i === 1} />
        </section>)}
      </div>
    </div>
  </main>;
}

export default { title: "Design-Only/Tool Call Reading", component: Review, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Review>;
export const BeforeAfter: StoryObj<typeof Review> = {};
