import type { Meta, StoryObj } from "@storybook/react-vite";
import { MessageMarkdown, renderMessage } from "./message-markdown";
import { ReadingFence } from "./reply-reading";

const intro = "## 直接复制给新 Agent\n\n这份说明包含**开发范围和验收条件**。新成员不需要读取之前的聊天记录。";
const handoff = `接手《花路》Android Kotlin 游戏项目，完成 0.6 版本开发。

请先阅读：
1. AGENTS.md
2. docs/save-format.md

本轮范围：
- 旧版存档升级
- 中断后的路线恢复

验收条件：
关闭应用再打开，角色仍停在原路口。
交付时附上升级前后的存档对照。`;
const headers = ["场景", "操作", "预期结果", "设备", "系统版本", "存档版本", "复核人", "结论"];
const rows = [
  ["新路线", "新建存档", "从起点出发", "手机", "Android 14", "0.6", "林夏", "通过"],
  ["恢复", "关闭重开", "停在原路口", "平板", "Android 15", "0.6", "陈晨", "待复核"],
  ["升级", "导入旧档", "保留已解锁路线", "手机", "Android 13", "0.5", "林夏", "通过"],
];
const table = [headers, headers.map(() => "---"), ...rows].map(row => "| " + row.join(" | ") + " |").join("\n");
const code = JSON.stringify(Object.fromEntries(Array.from({ length: 26 }, (_, i) =>
  [`route_${i + 1}`, `checkpoint_${i + 1}_saved_after_restart`])), null, 2);
const review = "## 核对存档兼容性\n\n> 先备份旧存档，再执行升级。\n\n查看最右侧的结论，优先复核平板上的恢复路径。";
const details = "### 存档样例\n\n核对 `route_26` 的最后一次保存位置。";
const visuals = "### 恢复流程\n\n1. 读取存档并检查版本。\n2. 升级后再恢复路线。\n\n~~~mermaid\nflowchart LR\n A[读取存档] --> B[检查版本] --> C[恢复路线]\n~~~\n\n~~~html\n<!doctype html><html lang='zh'><body><p>已恢复路线 26</p></body></html>\n~~~";
function prose(text: string) {
  return <div className="reply-prose reading-v1"><MessageMarkdown text={text} files={[]} threadId="reading-review" /></div>;
}
function Review({ width, baseline, partial }: { width: number; baseline: boolean; partial: boolean }) {
  const text = partial ? intro + "\n\n~~~text\n" + handoff.slice(0, 68)
    : [intro, "~~~text\n" + handoff + "\n~~~", review, table, details, "~~~json\n" + code + "\n~~~", visuals].join("\n\n");
  return <article className="mx-auto max-w-full space-y-5 px-3 py-5 text-primary" style={{ width }}>
    {baseline ? prose(text) : renderMessage({
      instance: "reading", messageId: "handoff", threadId: "reading-review", role: "assistant",
      text, streaming: partial, complete: !partial, stage: "answer", revision: 1,
    })}
  </article>;
}
export default {
  title: "Workbench/Reply reading", component: Review, parameters: { layout: "fullscreen" },
  args: { width: 760, baseline: false, partial: false },
} satisfies Meta<typeof Review>;
type Story = StoryObj<typeof Review>;
export const Main: Story = {};
export const Member360: Story = { args: { width: 360 } };
export const Member400: Story = { args: { width: 400 } };
export const Current: Story = { args: { baseline: true } };
export const Incomplete: Story = { args: { partial: true, width: 360 } };

export const FoldBoundary: Story = {
  render: () => <article className="mx-auto max-w-full space-y-5 p-3 text-primary">
    {[24, 25].map(count => <ReadingFence key={count} language="log"
      source={Array.from({ length: count }, (_, i) => `route_${i + 1}: saved`).join("\n")} />)}
  </article>,
};

export const ImageFallback: Story = {
  render: () => <article className="mx-auto max-w-full space-y-5 p-3 text-primary">
    {prose("### 附件预览\n\n![工作区截图](/api/attachments/stack.png/content)\n\n### 不可用的附件\n\n![缺失的存档截图](/api/attachments/missing-save/content)")}
  </article>,
};
