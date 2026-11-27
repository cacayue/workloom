import { getApiErrorMessage } from "@/api/error-message.ts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import type { ThreadSummary } from "@workloom/contracts";
import { threads } from "./api.ts";

const drafts = new Map<string,{prompt:string; commandId:string}>();
function Conversation({id}:{id:string}) {
  const [snapshot,setSnapshot] = useState<Awaited<ReturnType<typeof threads.snapshot>>>();
  const [draft,setDraft] = useState(() => drafts.get(id) ?? {prompt:"",commandId:crypto.randomUUID()});
  const [message,setMessage] = useState("");
  const [readError,setReadError] = useState("");
  const [busy,setBusy] = useState(false);
  const [revision,refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const task:{timer?:ReturnType<typeof setTimeout>} = {};
    async function poll(cursor?:number) {
      let next = cursor;
      try {
        const signal = controller.signal;
        const page = cursor === undefined ? undefined : await threads.changes(id,cursor,signal);
        if (!page || page.resyncRequired || page.events.length) {
          // Events invalidate the projection: block and native history are derived, not event payloads.
          const value = await threads.snapshot(id,signal);
          if (!signal.aborted) setSnapshot(value);
          next = value.throughSeq;
        } else next = page.nextAfterSeq;
        if (!signal.aborted) setReadError("");
      } catch (e) { if (!controller.signal.aborted) setReadError(getApiErrorMessage(e, "请求失败")); }
      if (!controller.signal.aborted) task.timer = setTimeout(()=>void poll(next),2000);
    }
    void poll();
    return () => {controller.abort();clearTimeout(task.timer);};
  },[id,revision]);
  function update(prompt:string,commandId:string) {
    const next = {prompt,commandId};
    drafts.set(id,next); setDraft(next);
  }
  async function send() {
    setBusy(true);
    try {
      const result = await threads.send(id,draft.commandId,draft.prompt);
      if (result.kind === "accepted") {update("",crypto.randomUUID());setMessage("已受理");}
      else {
        if (result.kind === "commandConflict") update(draft.prompt,crypto.randomUUID());
        setMessage({threadBusy:"当前运行未结束，草稿已保留。",needsReconciliation:"请先核对派发记录，再重试。",commandConflict:"命令 ID 与已受理内容冲突，已保留草稿并分配新命令 ID，请核对后重发。"}[result.kind]);
      }
      refresh(n => n+1);
    } catch(e) {setMessage("发送未确认，可重试："+getApiErrorMessage(e, "请求失败"));} finally {setBusy(false);}
  }
  const block = snapshot?.thread.block;
  return <article className="space-y-3 [overflow-wrap:anywhere] [&_pre]:whitespace-pre-wrap [&_section_p]:whitespace-pre-wrap">
    <h3>{snapshot?.thread.title ?? "本地对话"}</h3><code>{id}</code>
    {readError && <p role="alert">{readError}</p>}
    <h4>原生历史</h4>
    {!snapshot ? <p>正在读取…</p> : !snapshot.history?.length ? <p>暂无线程绑定。</p> : snapshot.history.map(h => <section key={h.binding.instanceId}><strong>{h.binding.instanceId}</strong>
      {h.status === "unavailable" ? <p>历史不可用：{h.message}</p> : h.value.messages.length ? h.value.messages.map(m => <p key={m.messageId}><b>{m.role === "user" ? "你" : "助手"}</b>　{m.text}</p>) : <p>尚无原生消息。</p>}</section>)}
    {block?.kind === "needsReconciliation" && <aside><h4>派发待核对</h4><p>Run {block.runId} · Attempt {block.attemptId} · {block.loss.reason}</p>
      <Button variant="outline" disabled={busy} onClick={async () => {if (!window.confirm("解除后可再次发送，但不会取消原生回合。确认解除？")) return;
        setBusy(true);try {await threads.release(id,block.attemptId);refresh(n=>n+1);}catch(e){setMessage(getApiErrorMessage(e, "请求失败"));}finally{setBusy(false);}
      }}>确认人工解除</Button></aside>}
    <label>消息<textarea className="block min-h-20 w-full rounded-sm border border-hairline bg-canvas p-2" value={draft.prompt} disabled={busy} onChange={e=>update(e.target.value,draft.commandId)}/></label>
    <Button variant="outline" disabled={!snapshot || busy || !draft.prompt.trim()} onClick={()=>void send()}>{busy ? "处理中…" : message && draft.prompt ? "重试发送" : "发送"}</Button>
    <p role="status">{message}</p>
    <h4>运行记录</h4>{snapshot?.runs.map(r=><details key={r.id}><summary>{r.status} · {r.createdAt} · {r.id}</summary><pre>{JSON.stringify(r,null,2)}</pre>
      {snapshot.attempts.filter(a=>a.runId===r.id).map(a=><section key={a.id}><b>派发 {a.dispatchedAt} · {a.instanceId}</b><pre>{JSON.stringify(a,null,2)}</pre></section>)}</details>)}
  </article>;
}
export function Threads() {
  const id = useSearch({ from: "/threads", select: search => search.threadId });
  const navigate = useNavigate({ from: "/threads" });
  const [list,setList]=useState<readonly ThreadSummary[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{void threads.list().then(setList).catch(e=>setError(getApiErrorMessage(e, "请求失败")));},[]);
  function select(value:string){void navigate({ search: { threadId: value }, replace: true });}
  return <main className="mx-auto max-w-4xl space-y-4 p-4"><header className="flex items-center justify-between gap-2"><h2>线程对话</h2><Button variant="outline" onClick={async()=>{try{const t=await threads.create();setList(rows=>[t,...rows]);select(t.id);}catch(e){setError(getApiErrorMessage(e, "请求失败"));}}}>新建线程</Button></header>
    {error && <p role="alert">{error}</p>}<label>当前线程　<select className="max-w-full rounded-sm border border-hairline bg-canvas p-1" value={id ?? ""} onChange={e=>select(e.target.value)}><option disabled value="">选择线程</option>
    {id && !list.some(t=>t.id===id) && <option value={id}>{id}</option>}{list.map(t=><option key={t.id} value={t.id}>{t.title ?? t.id}</option>)}</select></label>
    {id && <Conversation key={id} id={id}/>}</main>;
}
