import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { AssistantTurnFooter } from "./assistant-turn-footer";
import { MessageMore } from "./message-more";

function Conversation({ scene = "done" }: { scene?: "done" | "running" | "failed" | "empty" | "partial" }) {
  const { t, i18n } = useTranslation("workbench");
  const en = i18n.language === "en";
  const [expanded, setExpanded] = useState(true);
  const [selection, select] = useState("");
  const running = scene === "running";
  const failed = scene === "failed";
  const prompt = en ? "Compare the two versions of the report." : "帮我核对两版报告的差异。";
  const reply = scene === "done" || scene === "empty"
    ? en ? "Both versions report the same totals." : "两版报告的合计金额一致。"
    : en ? "The first report has been checked." : "第一版报告已核对。";
  const detail = en ? "The first report lists 12 entries." : "第一版共列出 12 笔记录，已逐笔核对日期和金额。";
  return <main className="min-h-dvh bg-canvas px-4 py-12 text-body text-primary">
    <div className="mx-auto max-w-[680px] space-y-4">
      <p className="ml-auto w-fit rounded-xl bg-subtle px-3 py-2">{prompt}</p>
      <p>{reply}{expanded && detail}</p>
      <MessageMore running={running}
        {...!running && { finishedAt: "2026-12-26T03:16:00Z", review: <Button size="xs" title={t("runDetails")}
          onClick={() => select(t("runDetails"))}>16 s ›</Button> }}
        {...failed && { failure: en ? "The second report could not be opened." : "无法打开第二版报告，请检查文件权限。" }}
        plan={scene === "empty" ? [] : [
          { step: en ? "Check the first report" : "核对第一版报告", status: "completed" },
          { step: en ? "Compare the totals" : "比对两版报告的合计金额", status: scene === "done" ? "completed" : running ? "inProgress" : "pending" },
        ]}
        bodyAction={<Button size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {t(expanded ? "replyCollapseBody" : "streamMore")}</Button>}
        actions={!running && <AssistantTurnFooter compact details={false} markdown={reply + detail}
          onRetry={() => select(t("retryTurn"))} onFork={() => select(t("forkTurn"))} />} />
      <output className="text-xs text-secondary">{selection}</output>
    </div>
  </main>;
}

const meta = { title: "Design-Only/MessageMore", component: Conversation, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Conversation>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Completed: Story = {};
export const Running: Story = { args: { scene: "running" } };
export const Failed: Story = { args: { scene: "failed" } };
export const Empty: Story = { args: { scene: "empty" } };
export const Partial: Story = { args: { scene: "partial" } };
