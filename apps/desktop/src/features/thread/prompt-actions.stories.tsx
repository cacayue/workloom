import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PromptActions } from "./prompt-actions";
import { RewindAction } from "./rewind-action";

function Review({ long = false, occupied = false }) {
  const { t } = useTranslation("workbench");
  const prompt = "如何改进 Workloom 发布，避免旧版本每次累积？" +
    (long ? Array.from({ length: 28 }, (_, i) => "\n检查发布目录 " + (i + 1)).join("") : "");
  const [draft, setDraft] = useState(occupied ? "这是我正在编辑的下一条消息" : "");
  const [edited, setEdited] = useState<"replaced" | "saved">();
  const link = new URL(location.href);
  link.hash = "release-question";
  return <main className="mx-auto max-w-3xl p-6 text-sm text-primary">
    {!edited ? <section id="release-question" tabIndex={-1}>
      <PromptActions sentAt="2026-12-30T18:39:00+08:00" source={prompt} copyText={prompt}
        messageUrl={link.href} editAction={
          <RewindAction editLabel={t("promptEdit")}
            target={{ kind: "executed", count: 1, files: [] }}
            prompt={prompt} pending={false} hasDraft={!!draft.trim()}
            onConfirm={() => {
              if (!draft.trim()) setDraft(prompt);
              setEdited(draft.trim() ? "saved" : "replaced");
            }} />
        }>
        <p className="whitespace-pre-wrap">{prompt}</p>
      </PromptActions>
      <details className="text-secondary"><summary className="cursor-pointer">工作了 49 秒</summary>检查了发布目录和回滚记录。</details>
      <p className="mt-3">建议保留当前版本和上一个可回滚版本。新版本通过启动检查后，再清理更早的构建。</p>
    </section> : edited === "saved" && <details><summary>查看撤回的消息</summary>{prompt}</details>}
    <textarea aria-label="消息" placeholder="输入下一条消息" className="mt-10 w-full rounded-xl border border-hairline p-3" value={draft} onChange={e => setDraft(e.target.value)} />
  </main>;
}

export default { title: "Thread/Prompt Actions", component: Review } satisfies Meta<typeof Review>;
export const Default: StoryObj<typeof Review> = {};
export const LongDraft: StoryObj<typeof Review> = { args: { long: true, occupied: true } };
