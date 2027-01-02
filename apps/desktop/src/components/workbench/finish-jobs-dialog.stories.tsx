import type { Meta, StoryObj } from "@storybook/react-vite";
import { jobListSchema } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { FinishJobsDialog } from "./finish-jobs-dialog";

function Preview({ archive = false, count = 1, fail = false }) {
  const { t } = useTranslation("workbench");
  const [open, show] = useState(true);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const jobs = jobListSchema.parse(Array.from({ length: count }, (_, index) => ({
    id: String(index), threadId: "thread-b", tree: "demo", runId: "run", log: "", preview: null,
    name: index === 0 ? "图片展示审查" : "Web Preview · " + index,
    status: failed && index === 0 ? "stopped" : index === 0 ? "ready" : index === 2 ? "unknown" : "running",
  })));
  function confirm() {
    setPending(true);
    window.setTimeout(() => {
      setPending(false);
      if (fail && !failed) setFailed(true);
      else show(false);
    }, 1200);
  }
  return <main className="p-6">
    <Button onClick={() => { setFailed(false); show(true); }}>{t(archive ? "finishArchive" : "finishSettle")}</Button>
    <FinishJobsDialog open={open} title="图片名称来源与对话流无边框展示" action={archive ? "archive" : "settle"}
      jobs={jobs} pending={pending} failures={new Set(failed && !pending ? ["1"] : [])}
      onCancel={() => show(false)} onConfirm={confirm} />
  </main>;
}

export default { title: "Design-Only/Finish Jobs", parameters: { layout: "fullscreen" } } satisfies Meta;
export const Settle: StoryObj = { render: () => <Preview /> };
export const Archive: StoryObj = { render: () => <Preview archive count={2} /> };
export const LongList: StoryObj = { render: () => <Preview count={16} /> };
export const Retry: StoryObj = { render: () => <Preview count={2} fail /> };
