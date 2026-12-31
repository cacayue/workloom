import { useTranslation } from "react-i18next";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { type BoardBlock, boardWriteSchema, proposalResponseRecordSchema } from "@workloom/contracts";
import { ProposalCard, type RespondProposalFn } from "./proposal-card";

const decidedAt = "2026-12-31T18:32:00+08:00";
const outline = "artifacts/car-logic/outline/outline.md：离线 Android、复杂图案、万关验解、Lean。";
function proposal(revision: number, markdown: string): BoardBlock {
  const input = boardWriteSchema.parse({
    requestKey: "outline", markdown, title: "Car 开发文档大纲", kind: "proposal",
  });
  return {
    blockId: "outline", revision, markdown: input.markdown, title: input.title, kind: input.kind,
    authorRunId: "draft", ownerThreadId: "car", authorThreadId: "car", updatedAt: decidedAt,
    visibility: "parent", sources: [], superseded: false,
  };
}

const review = proposal(1, outline + "当前仅评审大纲，规则与证明范围待定。");
const draft = proposal(1, outline);
const revised = proposal(2, outline + "补充验解规则，证明范围待定。");
const write = { label: "撰写正文", scope: "仅撰写开发文档正文，不开发应用。" };
const receipt = proposalResponseRecordSchema.parse({
  requestKey: "confirmed", blockId: "outline", revision: 1, action: "confirmed", decidedAt,
});
const respond: RespondProposalFn = async (blockId, body) => proposalResponseRecordSchema.parse({
  blockId, ...body, decidedAt,
  ...(body.action === "confirmed" ? {} : {
    delivery: { status: "queued", commandId: body.requestKey, inputId: "write", runId: null, queuedAt: decidedAt },
  }),
});

const meta = { title: "Thread/Proposal decision", parameters: { layout: "fullscreen" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Decisions: Story = {
  render: function DecisionsView() {
    const { i18n } = useTranslation();
    const action = i18n.language === "en"
      ? { label: "write the document", scope: "Documentation only. No app development." }
      : write;
    return (
      <div className="mx-auto max-w-3xl space-y-5 p-4">
        <ProposalCard threadId="car" block={review} onRespond={respond} />
        <ProposalCard threadId="car" block={{ ...draft, nextAction: action }} onRespond={respond} />
        <ProposalCard threadId="car" block={review} responses={[receipt]} onRespond={respond} />
        <ProposalCard threadId="car" block={{ ...draft, nextAction: action }} responses={[receipt]} onRespond={respond} />
      </div>
    );
  },
};

export const RevisionAndAccess: Story = {
  render: () => (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <ProposalCard threadId="car" block={revised} history={[{ ...draft, nextAction: write }, revised]} onRespond={respond} />
      <ProposalCard threadId="car" block={review} offline onRespond={respond} />
      <ProposalCard threadId="car" block={{ ...draft, nextAction: write }} readOnly />
    </div>
  ),
};
