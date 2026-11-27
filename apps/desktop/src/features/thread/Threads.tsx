import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { create } from "zustand";
import type { ThreadSnapshotWithHistory } from "@workloom/contracts";
import { getApiErrorMessage } from "@/api/error-message";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { threads } from "./api";

interface Draft {
  readonly prompt: string;
  readonly commandId: string;
  readonly sending: boolean;
  readonly status: string;
}

const emptyDraft: Draft = { prompt: "", commandId: "", sending: false, status: "" };
const useDrafts = create<Record<string, Draft>>(() => ({}));

function updateDraft(id: string, patch: Partial<Draft>) {
  useDrafts.setState(state => ({ [id]: { ...(state[id] ?? emptyDraft), ...patch } }));
}

async function send(id: string, draft: Draft, refresh: () => void) {
  updateDraft(id, { sending: true, status: "" });
  try {
    const result = await threads.send(id, draft.commandId, draft.prompt);
    switch (result.kind) {
      case "accepted":
        updateDraft(id, { prompt: "", commandId: "", status: "已受理" });
        break;
      case "commandConflict":
        updateDraft(id, { commandId: crypto.randomUUID(), status: "命令 ID 与已受理内容冲突。草稿已保留，请核对后重试。" });
        break;
      case "threadBusy":
        updateDraft(id, { status: "当前运行未结束，草稿已保留。" });
        break;
      case "needsReconciliation":
        updateDraft(id, { status: "请先核对派发记录，再重试。" });
        break;
    }
    refresh();
  } catch (error) {
    updateDraft(id, { status: `发送未确认，可重试：${getApiErrorMessage(error, "请求失败")}` });
  } finally {
    updateDraft(id, { sending: false });
  }
}

function useConversationRead(id: string, active: boolean, onSnapshot: (snapshot: ThreadSnapshotWithHistory) => void) {
  const [snapshot, setSnapshot] = useState<ThreadSnapshotWithHistory>();
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;
    const task: { timer?: ReturnType<typeof setTimeout> } = {};
    async function poll(cursor?: number) {
      let next = cursor;
      try {
        const page = cursor === undefined ? undefined : await threads.changes(id, cursor, signal);
        if (!page || page.resyncRequired || page.events.length) {
          // Events invalidate the projection: native history is derived, not an event payload.
          const value = await threads.snapshot(id, signal);
          if (signal.aborted) return;
          onSnapshot(value);
          setSnapshot(value);
          next = value.throughSeq;
        } else next = page.nextAfterSeq;
        if (!signal.aborted) setError("");
      } catch (error) {
        if (!signal.aborted) setError(getApiErrorMessage(error, "读取对话失败"));
      }
      if (!signal.aborted) task.timer = setTimeout(() => void poll(next), 2000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(task.timer);
    };
  }, [id, active, onSnapshot, revision]);

  return { snapshot, error, refresh: () => refresh(n => n + 1) };
}

function NativeHistory({ history }: { history: ThreadSnapshotWithHistory["history"] }) {
  if (!history?.length) return <p className="text-secondary">暂无消息</p>;

  return history.map(entry => (
    <section key={entry.binding.instanceId} className="space-y-3">
      <h2 className="font-mono-code text-[11px] font-medium text-secondary">{entry.binding.instanceId}</h2>
      {entry.status === "unavailable"
        ? <Banner role="alert" tone="amber">历史不可用：{entry.message}</Banner>
        : entry.value.messages.length
          ? entry.value.messages.map(message => (
            <div key={message.messageId} className="space-y-1">
              <h3 className="text-[12px] font-semibold">{message.role === "user" ? "你" : "助手"}</h3>
              <p className="whitespace-pre-wrap">{message.text}</p>
            </div>
          ))
          : <p className="text-secondary">暂无消息</p>}
    </section>
  ));
}

function RunHistory({ snapshot }: { snapshot: ThreadSnapshotWithHistory }) {
  if (!snapshot.runs.length) return null;

  return (
    <section className="space-y-2 border-t border-hairline pt-3 text-[12px]" aria-label="运行记录">
      <h2 className="font-semibold text-secondary">运行记录</h2>
      {snapshot.runs.map(run => (
        <details className="font-mono-code" key={run.id}>
          <summary className="cursor-pointer rounded-sm">{run.status} · {run.createdAt} · {run.id}</summary>
          <pre className="whitespace-pre-wrap">{JSON.stringify(run, null, 2)}</pre>
          {snapshot.attempts.filter(attempt => attempt.runId === run.id).map(attempt => (
            <section key={attempt.id}>
              <b>派发 {attempt.dispatchedAt} · {attempt.instanceId}</b>
              <pre className="whitespace-pre-wrap">{JSON.stringify(attempt, null, 2)}</pre>
            </section>
          ))}
        </details>
      ))}
    </section>
  );
}

function Reconciliation({ id, block, busy, onReleased }: {
  id: string;
  block: Extract<NonNullable<ThreadSnapshotWithHistory["thread"]["block"]>, { kind: "needsReconciliation" }>;
  busy: boolean;
  onReleased: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function release() {
    setPending(true);
    setError("");
    try {
      await threads.release(id, block.attemptId);
      setOpen(false);
      onReleased();
    } catch (error) {
      setError(getApiErrorMessage(error, "解除失败"));
    } finally {
      setPending(false);
    }
  }

  return (
    <aside className="space-y-2 border-t border-hairline pt-3">
      <h2 className="text-[13px] font-semibold">派发待核对</h2>
      <p className="font-mono-code text-[12px] text-secondary">Run {block.runId} · Attempt {block.attemptId} · {block.loss.reason}</p>
      <Button variant="outline" aria-haspopup="dialog" disabled={busy || pending} onClick={() => setOpen(true)}>人工解除…</Button>
      <Dialog title="确认人工解除" description="解除后可再次发送，但不会取消原生回合。" open={open} onOpenChange={setOpen}>
        {error && <Banner role="alert" tone="danger">{error}</Banner>}
        <Button variant="outline" disabled={pending} onClick={() => void release()}>{pending ? "正在解除…" : "确认解除"}</Button>
      </Dialog>
    </aside>
  );
}

export function Conversation({ id, active, onSnapshot }: {
  id: string;
  active: boolean;
  onSnapshot: (snapshot: ThreadSnapshotWithHistory) => void;
}) {
  const { snapshot, error, refresh } = useConversationRead(id, active, onSnapshot);
  const draft = useDrafts(state => state[id] ?? emptyDraft);
  const block = snapshot?.thread.block;
  return (
    <article className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-6 px-5 py-6 text-[13.5px]/[22px] [overflow-wrap:anywhere]">
      <div className="space-y-3">
        <h1 className="text-[15px]/[22px] font-semibold">{snapshot?.thread.title ?? "新对话"}</h1>
        {error && <Banner role="alert" tone="danger">{error}</Banner>}
        {snapshot ? <NativeHistory history={snapshot.history} /> : !error && <p role="status" className="text-secondary">正在读取对话…</p>}
      </div>
      {block?.kind === "needsReconciliation" && <Reconciliation id={id} block={block} busy={draft.sending} onReleased={refresh} />}
      {snapshot && <RunHistory snapshot={snapshot} />}
      <form className="mt-auto rounded-composer border border-strong bg-surface p-2.5"
        onSubmit={event => {
          event.preventDefault();
          if (snapshot && !draft.sending && draft.prompt.trim()) void send(id, draft, refresh);
        }}>
        <textarea aria-label="消息" placeholder="输入消息…" value={draft.prompt} disabled={draft.sending}
          onChange={event => updateDraft(id, {
            prompt: event.target.value,
            commandId: draft.commandId || crypto.randomUUID(),
            status: draft.commandId ? draft.status : "",
          })}
          className="block min-h-20 w-full resize-y rounded-sm px-2 py-1.5 placeholder:text-secondary"
        />
        <div className="mt-2 flex items-center justify-end gap-2">
          <p role="status" className="mr-auto text-[12px] text-secondary">{draft.status}</p>
          <Button type="submit" variant="ink" size="icon" aria-label={draft.status && draft.prompt ? "重试发送" : "发送"}
            disabled={!snapshot || draft.sending || !draft.prompt.trim()}>
            <ArrowUp aria-hidden="true" />
          </Button>
        </div>
      </form>
    </article>
  );
}
