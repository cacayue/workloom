import { useState } from "react";
import type { PendingRequest, RespondRuntimeRequestBody } from "@workloom/contracts";
import { getApiErrorMessage } from "@/api/error-message";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { threads } from "./api";

const labels = { accept: "允许本次", acceptForSession: "本会话允许", acceptAlways: "始终允许", decline: "拒绝", cancel: "取消" };

export function RuntimeRequestCard({ threadId, request, refresh }: { threadId: string; request: PendingRequest; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  async function submit(body: RespondRuntimeRequestBody) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await threads.respondRequest(threadId, request.id, body);
      refresh();
    } catch (cause) {
      setError(getApiErrorMessage(cause, "响应未确认"));
      setBusy(false);
    }
  }
  return <Banner>
    <fieldset disabled={busy} className="min-w-0 space-y-2">
      <legend className="font-medium">{request.kind === "approval" ? "操作审批" : "需要你回答"}</legend>
      <p>请先处理待确认请求，再发送消息或切换上下文。</p>
      {request.kind === "approval" ? <>
        <p className="whitespace-pre-wrap">{request.prompt}</p>
        <div className="flex flex-wrap gap-2">{request.allowedDecisions.map(decision =>
          <Button key={decision} variant="outline" onClick={() => void submit({ kind: "approval", decision })}>{labels[decision]}</Button>)}</div>
      </> : <>
        {request.questions.map(q => <label key={q.id} className="block">{q.prompt}
          <input className="mt-1 block w-full rounded-sm border border-hairline bg-subtle px-2 py-1"
            value={Object.hasOwn(answers, q.id) ? answers[q.id] : ""} onChange={event => setAnswers({ ...answers, [q.id]: event.target.value })} />
        </label>)}
        <Button variant="outline" disabled={!request.questions.every(q => Object.hasOwn(answers, q.id) && answers[q.id]?.trim())}
          onClick={() => void submit({ kind: "user_input", answers })}>提交回答</Button>
      </>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </fieldset>
  </Banner>;
}
