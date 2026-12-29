import type { Meta, StoryObj } from "@storybook/react-vite";
import { Layers3, CircleUserRound } from "lucide-react";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";
import { ProjectBadge } from "./project-badge";
import previous from "../../../electron/workloom.svg";
import { Weave } from "../ui/weave";

const replyText = [
  "# 本次最多可退 68 元",
  "实付 128 元，已退 40 元，另有 20 元正在处理中。先预留这笔钱，避免两次退款同时占用余额。",
  "## 核对入账凭证",
  "按订单号汇总已成功和处理中的退款。金额统一用分计算，失败的记录不计入，重复通知只记一次。",
  "```ts\nconst balance = paid - refunded;\nconst due = balance - reserved;\n```",
  "> 限制：这份计算只依据当前凭证。若在途退款失败，需重新核对余额，不能直接按 88 元办理。",
  "## 提交前",
  "逐笔对照交易流水，检查收款渠道返回的银行参考号。平台已受理并不代表款项已到账。",
  "再次读取最新凭证，核对订单、币种和退款状态。若余额变化，先停止提交，保留原申请供复核。",
  "[退款规则文件](./refund.md) · 第 4 条　部分退款与在途金额",
].join("\n\n");
const meta = {
  title: "Design-Only/PaperScale", component: StoryWorkspace,
  args: { path: "/?threadId=refund" },
  parameters: { layout: "fullscreen" },
  beforeEach: ({ parameters, id }) => storyTransport(id, parameters.scene as Scene ?? "sidebar", parameters.fixture),
  render: args => <StoryWorkspace {...args} />,
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
const fixture = { replyText, inspectorFile: true, workspaceCatalog: true, projectInput: true };
export const Incoming: Story = { parameters: { scene: "conversation", fixture } };
export const Delivery: Story = { parameters: { fixture } };
export const Discussion: Story = { parameters: { fixture: { workspaceCatalog: true, projectInput: true } } };
export const Recovery: Story = { parameters: { scene: "failure", fixture: { workspaceCatalog: true, projectInput: true } } };
function FirstWeave({ size, mono = false }: { size: number; mono?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">
    <path d="M0 6h5l7 17-2 5H8zM10 5h5l1 2-3 6zM16 20l3-6 5 11-1 3h-4z" />
    <path fill={mono ? "currentColor" : "var(--accent-signal)"} d="M8 28h5L23 5h-5zM20 28h4l8-22h-5l-7 18z" />
  </svg>;
}

export const Marks: Story = {
  render: () => <div className="h-screen overflow-auto bg-canvas p-6 text-primary">
    {[16, 24, 32, 64, 128, 512].map(size => <div key={size} className="flex items-center gap-6 border-b border-hairline py-4">
      <span className="w-9 shrink-0 font-mono-code text-xs">{size}</span>
      <div className="flex flex-wrap items-center gap-5">
        <img width={size} height={size} src={previous} alt="Workloom" />
        {size <= 32 && <ProjectBadge projectId="cafe" name="66Cafe" compact />}
        <FirstWeave size={size} /><Weave size={size} /><Layers3 size={size} /><Weave size={size} mono />{size <= 32 && <CircleUserRound size={size} />}
      </div>
    </div>)}
  </div>,
};

const commits = {
  workspaceCatalog: true, projectInput: true,
  exchange: {
    prompt: "整理并提交代码",
    followUp: "这轮到底改了几个文件？",
    answer: "本轮差异只有 2 个文件。73 是三次本地提交涉及的文件数，不能用它代替本轮快照。没有推送。",
  },
  replyText: [
    "# 已整理为 3 次本地提交，未推送",
    "三个提交涉及 73 个文件。我按依赖顺序拆分了数据契约、工作台交互和使用说明，便于逐项复核。",
    "| 顺序 | 本地提交 | 核对重点 |\n| --- | --- | --- |\n| 01 | 统一消息结构 | 旧记录可读取 |\n| 02 | 调整工作台 | 文件返回原位置 |\n| 03 | 更新说明 | 明确恢复条件 |",
    "## 本轮差异",
    "本轮快照只列出 2 个文件。先看恢复入口，再核对长路径下的工作树提示。",
    "`apps/desktop/src/components/workbench/conversation/recovery/restore-original-command.tsx`",
    "```ts\n// 分开记录两个范围\nconst scope = 'local';\nconst changed = 2;\nif (scope === 'local') {\n  console.log(changed);\n}\n```",
    "> 尚未推送。请先检查提交顺序和目标分支，再决定是否发布。",
  ].join("\n\n"),
};
export const Commits: Story = { parameters: { fixture: commits } };

const prefix = "apps/desktop/src/components/workbench/conversation/recovery/";
const reviewFiles = {
  [prefix + "restore-original-command.tsx"]: "export const action = 'restore';",
  [prefix + "review-original-command.tsx"]: "export const action = 'review';",
  "src/ui.ts": "export const action = 'ui';",
};
export const Paths: Story = { parameters: { fixture: {
  ...commits, reviewFiles, replyText: ["# 核对恢复入口", ...Object.keys(reviewFiles).map(file => "`" + file + "`")].join("\n\n"),
} } };
