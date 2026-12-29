import { delegationScenario } from "@/stories/workbench/delegation-story-fixtures";
import { STORY_PROVIDERS } from "./execution-presets-fixtures";
import { provider } from "@/stories/workbench/story-data";
import type { Meta } from "@storybook/react-vite";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";
import { historyAttempts } from "@/stories/workbench/story-data";

export default {
  title: "Workbench/Integrated Review",
  parameters: { layout: "fullscreen" },
  beforeEach: ({ id, parameters }) => storyTransport(id, parameters.scene as Scene ?? "conversation", {
    history: true, workspaceCatalog: true, projectInput: true, attempts: [historyAttempts],
    calls: parameters.members ? [] : Array.from({ length: 21 }, (_, i) => ({
      providerTurnId: "turn-2", toolCallId: "read-" + i, actionKind: "read", name: "read_file",
      target: "rules/refund-" + (i + 1) + ".md", status: i === 5 ? "failed" : i === 20 ? "running" : "completed",
      detail: { output: i === 5 ? "读取凭证失败：文件不存在" : "退款不得超过实付金额。" },
    })),
    ...(parameters.members && { teamReview: delegationScenario("default"), providers: [{ ...provider, supportsSteer: true }, ...STORY_PROVIDERS] }),
    ...parameters.fixture,
  }),
  render: () => <StoryWorkspace path="/?threadId=refund" />,
} satisfies Meta;

export const Integrated = { parameters: { fixture: {
  jointReview: true, teamReview: delegationScenario("default"),
  providers: [{ ...provider, supportsSteer: true }, ...STORY_PROVIDERS],
  exchange: { prompt: "记录退款规则", followUp: "复核退款上限，按门店日期导出凭证。", answer: "已按实付金额扣除成功退款。" },
  reviewFiles: { "report.html": "<h1>退款凭证</h1><p>实付 120 元，已退 25 元，可退 95 元。</p>" },
} } };
export const History = { parameters: { scene: "healthy", fixture: {
  pagedReview: true, providers: [{ ...provider, supportsFork: true }],
} } };
export const SharedApproval = { parameters: { scene: "approval", fixture: { teamReview: delegationScenario("decisions") } } };
export const ReadOnly = { parameters: { fixture: { teamReview: delegationScenario("issues") } } };
export const Approval = { parameters: { scene: "approval" } };
export const Members = { parameters: { members: true, fixture: { replyText: "先按门店时区计算日期，再为扩展名预留长度。", exchange: {
  prompt: "核对订单导出的文件名和门店日期", followUp: "请分别检查扩展名、日期和跨日样本。", answer: "文件名和日期已分别交给成员核对。",
} } } };
export const QueueRecovery = { parameters: { fixture: { rejectPromotion: true } } };
export const Changes = { parameters: { scene: "healthy", fixture: { settledReview: true, reviewFiles: {
  "docs/history.md": Array.from({ length: 900 }, (_, i) => "退款记录 " + (i + 1)).join("\n"),
  "rules/refund.md": "按剩余可退金额计算", "src/balance.ts": "export const remaining = paid - refunded;",
}, exchange: {
  prompt: "记录退款规则", followUp: "修正重复退款的计算，并整理历史记录。", answer: "已扣除成功退款金额，并将余额计算迁移到 balance.ts。",
} } } };


export const Reading = { parameters: { fixture: { replyText: [
  "## 退款依据", "> 以成功入账为准。", "|项目|金额|\n|---|---:|\n|实付|120|\n|已退|25|",
  "[退款规则](./rules/refund.md)", "![验收流程](/api/attachments/stack.png/content)",
].join("\n\n"), reviewFiles: { "rules/refund.md": "按剩余可退金额计算" } } } };
